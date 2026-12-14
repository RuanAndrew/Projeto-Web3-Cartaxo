from datetime import datetime, timezone
import uuid
import httpx
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from src.api.routers import auth as auth_router
from src.core.security import criar_token_acesso, hash_senha
from src.domain.models import PerfilUsuario, StatusUsuario, Usuario
from src.infrastructure.database import get_db
from src.main import app


class _ScalarResult:
    def __init__(self, items):
        self._items = items

    def scalar_one_or_none(self):
        return self._items[0] if self._items else None

    def scalars(self):
        return self

    def all(self):
        return list(self._items)

    def first(self):
        return self._items[0] if self._items else None


class FakeAsyncDB:
    def __init__(self):
        self.usuarios: list[Usuario] = []
        self.eventos: list = []
        self.pendentes_add: list[Usuario] = []
        self.pendentes_del: list[Usuario] = []

    def add(self, obj):
        from src.domain.models import AuditoriaEvento

        if getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()
        if isinstance(obj, AuditoriaEvento):
            now = datetime.now(timezone.utc)
            if getattr(obj, "criado_em", None) is None:
                obj.criado_em = now
            self.pendentes_add.append(obj)
            return
        now = datetime.now(timezone.utc)
        if getattr(obj, "criado_em", None) is None:
            obj.criado_em = now
        if getattr(obj, "atualizado_em", None) is None:
            obj.atualizado_em = now
        if getattr(obj, "status", None) is None:
            obj.status = StatusUsuario.ATIVO
        self.pendentes_add.append(obj)

    async def delete(self, obj):
        self.pendentes_del.append(obj)

    async def commit(self):
        from sqlalchemy.exc import IntegrityError

        from src.domain.models import AuditoriaEvento

        # Emula as constraints de unicidade de e-mail/CPF do PostgreSQL.
        emails = [u.email for u in self.usuarios]
        cpfs = [u.cpf for u in self.usuarios if u.cpf]
        if len(emails) != len(set(emails)) or len(cpfs) != len(set(cpfs)):
            raise IntegrityError("COMMIT", {}, Exception("valor duplicado"))
        for obj in self.pendentes_add:
            if isinstance(obj, AuditoriaEvento):
                continue
            email_duplicado = any(
                u.email == obj.email and u.id != obj.id for u in self.usuarios
            )
            cpf_duplicado = bool(obj.cpf) and any(
                u.cpf == obj.cpf and u.id != obj.id for u in self.usuarios
            )
            if email_duplicado or cpf_duplicado:
                raise IntegrityError("INSERT", {}, Exception("valor duplicado"))

        for obj in self.pendentes_del:
            if obj in self.usuarios:
                self.usuarios.remove(obj)
        for obj in self.pendentes_add:
            if isinstance(obj, AuditoriaEvento):
                self.eventos.append(obj)
            elif obj not in self.usuarios:
                self.usuarios.append(obj)
        self.pendentes_add.clear()
        self.pendentes_del.clear()

    async def rollback(self):
        self.pendentes_add.clear()
        self.pendentes_del.clear()

    async def refresh(self, obj):
        pass

    async def execute(self, stmt):
        # Filtra em memoria pelos criterios simples de email/cpf/id
        texto = str(stmt)
        if "auditoria_eventos" in texto:
            return _ScalarResult(self.eventos)
        params = stmt.compile().params
        encontrados = list(self.usuarios)
        for key, val in params.items():
            if val is None:
                continue
            if "email" in key and "cpf" not in key:
                encontrados = [u for u in encontrados if u.email == val or u.cpf == val]
            elif "cpf" in key:
                encontrados = [u for u in encontrados if u.cpf == val]
            elif "id" in key:
                encontrados = [u for u in encontrados if str(u.id) == str(val)]
        return _ScalarResult(encontrados)


class FakeResponse:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


@pytest.fixture
def fake_db():
    return FakeAsyncDB()


@pytest.fixture
def sessoes_mock(monkeypatch):
    estado = {"salvos": [], "revogados_usuario": [], "tokens_revogados": []}

    async def _salvar_refresh(refresh_token, user_id, **kwargs):
        estado["salvos"].append((refresh_token, str(user_id)))

    async def _revogar_todos(user_id):
        estado["revogados_usuario"].append(str(user_id))

    async def _revogar_acesso(token, exp):
        estado["tokens_revogados"].append(token)

    async def _revogar_refresh(refresh_token):
        pass

    monkeypatch.setattr(auth_router, "salvar_refresh", _salvar_refresh)
    monkeypatch.setattr(auth_router, "revogar_todos_refresh_usuario", _revogar_todos)
    monkeypatch.setattr(auth_router, "revogar_token_acesso", _revogar_acesso)
    monkeypatch.setattr(auth_router, "revogar_refresh", _revogar_refresh)
    return estado


@pytest_asyncio.fixture
async def client(fake_db, sessoes_mock, monkeypatch):
    async def _sem_limite(*args, **kwargs):
        return None

    monkeypatch.setattr(auth_router, "verificar_limite", _sem_limite)

    eventos_publicados = []

    async def _publicar(routing_key, dados):
        eventos_publicados.append((routing_key, dados))

    monkeypatch.setattr(auth_router, "publicar_evento", _publicar)
    fake_db.eventos_publicados = eventos_publicados

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            yield ac
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_login_sucesso_e_senha_invalida(client: AsyncClient, fake_db: FakeAsyncDB):
    usuario = Usuario(
        id=uuid.uuid4(),
        nome="Marcela Teste",
        email="marcela@clinica.dev",
        cpf="12345678901",
        senha_hash=hash_senha("SenhaForte123"),
        perfil=PerfilUsuario.PACIENTE,
        status=StatusUsuario.ATIVO,
        criado_em=datetime.now(timezone.utc),
        atualizado_em=datetime.now(timezone.utc),
    )
    fake_db.usuarios.append(usuario)

    resp_ok = await client.post(
        "/auth/login",
        json={"email": "marcela@clinica.dev", "senha": "SenhaForte123"},
    )
    assert resp_ok.status_code == 200
    body = resp_ok.json()
    assert body["access_token"]
    assert body["usuario"]["email"] == "marcela@clinica.dev"

    resp_erro = await client.post(
        "/auth/login",
        json={"email": "marcela@clinica.dev", "senha": "SenhaErrada"},
    )
    assert resp_erro.status_code == 401


@pytest.mark.asyncio
async def test_primeiro_acesso_bloqueia_data_nascimento_divergente(
    client: AsyncClient, fake_db: FakeAsyncDB, monkeypatch
):
    ficha = {
        "id": str(uuid.uuid4()),
        "nome_completo": "Ana Silva",
        "cpf": "52998224725",
        "data_nascimento": "1998-06-03",
        "user_account_id": None,
    }

    class MockClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, **kwargs):
            return FakeResponse(200, {"items": [ficha]})

    monkeypatch.setattr(auth_router.httpx, "AsyncClient", lambda **kw: MockClient())

    resp = await client.post(
        "/auth/primeiro-acesso",
        json={
            "cpf": "52998224725",
            "data_nascimento": "1990-01-01",
            "email": "ana@clinica.dev",
            "senha": "SenhaSegura123",
        },
    )
    assert resp.status_code == 403
    assert len(fake_db.usuarios) == 0


@pytest.mark.asyncio
async def test_primeiro_acesso_desfaz_conta_se_vinculo_falhar(
    client: AsyncClient, fake_db: FakeAsyncDB, monkeypatch
):
    ficha = {
        "id": str(uuid.uuid4()),
        "nome_completo": "Ana Silva",
        "cpf": "52998224725",
        "data_nascimento": "1998-06-03",
        "user_account_id": None,
    }

    class MockClientFalhaPut:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, **kwargs):
            return FakeResponse(200, {"items": [ficha]})

        async def put(self, url, **kwargs):
            return FakeResponse(500, {"detail": "Erro interno"})

    monkeypatch.setattr(
        auth_router.httpx, "AsyncClient", lambda **kw: MockClientFalhaPut()
    )

    resp = await client.post(
        "/auth/primeiro-acesso",
        json={
            "cpf": "52998224725",
            "data_nascimento": "1998-06-03",
            "email": "ana@clinica.dev",
            "senha": "SenhaSegura123",
        },
    )
    assert resp.status_code == 502
    assert len(fake_db.usuarios) == 0


@pytest.mark.asyncio
async def test_primeiro_acesso_com_sucesso_ativa_conta(
    client: AsyncClient, fake_db: FakeAsyncDB, monkeypatch
):
    ficha = {
        "id": str(uuid.uuid4()),
        "nome_completo": "Ana Silva",
        "cpf": "52998224725",
        "data_nascimento": "1998-06-03",
        "user_account_id": None,
    }

    class MockClientSucesso:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, **kwargs):
            return FakeResponse(200, {"items": [ficha]})

        async def put(self, url, **kwargs):
            return FakeResponse(200, {**ficha, "user_account_id": "ok"})

    monkeypatch.setattr(
        auth_router.httpx, "AsyncClient", lambda **kw: MockClientSucesso()
    )

    resp = await client.post(
        "/auth/primeiro-acesso",
        json={
            "cpf": "52998224725",
            "data_nascimento": "1998-06-03",
            "email": "ana@clinica.dev",
            "senha": "SenhaSegura123",
        },
    )
    assert resp.status_code == 201
    assert len(fake_db.usuarios) == 1
    assert fake_db.usuarios[0].email == "ana@clinica.dev"


@pytest.mark.asyncio
async def test_autocadastro_desfaz_conta_se_criacao_ficha_falhar(
    client: AsyncClient, fake_db: FakeAsyncDB, monkeypatch
):
    class MockClientFalhaPost:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, **kwargs):
            return FakeResponse(200, {"items": []})

        async def post(self, url, **kwargs):
            raise httpx.ConnectError("pacientes-service offline")

    monkeypatch.setattr(
        auth_router.httpx, "AsyncClient", lambda **kw: MockClientFalhaPost()
    )

    resp = await client.post(
        "/auth/autocadastro-paciente",
        json={
            "nome_completo": "Carlos Souza",
            "cpf": "26256236165",
            "data_nascimento": "1995-04-12",
            "telefone_principal": "81999998888",
            "email": "carlos@clinica.dev",
            "senha": "SenhaSegura123",
        },
    )
    assert resp.status_code == 503
    assert len(fake_db.usuarios) == 0


@pytest.mark.asyncio
async def test_atualizar_status_inativa_e_revoga_sessoes(
    client: AsyncClient, fake_db: FakeAsyncDB, sessoes_mock
):
    from src.api.dependencies import obter_usuario_atual

    admin = Usuario(
        id=uuid.uuid4(),
        nome="Admin",
        email="admin@clinica.dev",
        cpf=None,
        senha_hash=hash_senha("admin123"),
        perfil=PerfilUsuario.ADMIN,
        status=StatusUsuario.ATIVO,
        criado_em=datetime.now(timezone.utc),
        atualizado_em=datetime.now(timezone.utc),
    )
    alvo = Usuario(
        id=uuid.uuid4(),
        nome="Paciente Alvo",
        email="alvo@clinica.dev",
        cpf="12345678909",
        senha_hash=hash_senha("senha123"),
        perfil=PerfilUsuario.PACIENTE,
        status=StatusUsuario.ATIVO,
        criado_em=datetime.now(timezone.utc),
        atualizado_em=datetime.now(timezone.utc),
    )
    fake_db.usuarios.extend([admin, alvo])
    app.dependency_overrides[obter_usuario_atual] = lambda: admin

    resp_auto = await client.patch(
        f"/auth/usuarios/{admin.id}/status",
        json={"status": "INATIVO"},
    )
    assert resp_auto.status_code == 400

    resp_ok = await client.patch(
        f"/auth/usuarios/{alvo.id}/status",
        json={"status": "INATIVO"},
    )
    assert resp_ok.status_code == 200
    assert resp_ok.json()["status"] == "INATIVO"
    assert str(alvo.id) in sessoes_mock["revogados_usuario"]


@pytest.mark.asyncio
async def test_alterar_propria_senha_revoga_refresh_tokens(
    client: AsyncClient, fake_db: FakeAsyncDB, sessoes_mock
):
    from src.api.dependencies import obter_usuario_atual
    from src.core.security import criar_token_acesso

    usuario = Usuario(
        id=uuid.uuid4(),
        nome="Paciente Senha",
        email="senha@clinica.dev",
        cpf="52998224725",
        senha_hash=hash_senha("SenhaAntiga123"),
        perfil=PerfilUsuario.PACIENTE,
        status=StatusUsuario.ATIVO,
        criado_em=datetime.now(timezone.utc),
        atualizado_em=datetime.now(timezone.utc),
    )
    fake_db.usuarios.append(usuario)
    access_token, _, _ = criar_token_acesso(usuario)
    app.dependency_overrides[obter_usuario_atual] = lambda: usuario

    resp = await client.patch(
        "/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
        json={
            "senha_atual": "SenhaAntiga123",
            "nova_senha": "SenhaNova456",
        },
    )
    assert resp.status_code == 200
    assert str(usuario.id) in sessoes_mock["revogados_usuario"]


# ---------------------------------------------------------------------------
# Fase 1: matriz de permissões, CPF e escopo de gestão de usuários
# ---------------------------------------------------------------------------

CPF_VALIDO = "52998224725"


def _criar_usuario(
    fake_db: FakeAsyncDB,
    perfil: PerfilUsuario,
    email: str,
    senha: str = "SenhaForte123",
    cpf: str | None = None,
    status_usuario: StatusUsuario = StatusUsuario.ATIVO,
) -> Usuario:
    usuario = Usuario(
        id=uuid.uuid4(),
        nome=f"Usuário {perfil.value}",
        email=email,
        cpf=cpf,
        senha_hash=hash_senha(senha),
        perfil=perfil,
        status=status_usuario,
        criado_em=datetime.now(timezone.utc),
        atualizado_em=datetime.now(timezone.utc),
    )
    fake_db.usuarios.append(usuario)
    return usuario


@pytest.fixture
def denylist_mock(monkeypatch):
    async def _nao_revogado(jti):
        return False

    monkeypatch.setattr("src.api.dependencies.token_acesso_revogado", _nao_revogado)


@pytest.mark.asyncio
async def test_login_conta_inativa_bloqueia(client: AsyncClient, fake_db: FakeAsyncDB):
    _criar_usuario(
        fake_db,
        PerfilUsuario.PROFISSIONAL,
        "inativo@clinica.dev",
        status_usuario=StatusUsuario.INATIVO,
    )

    resp = await client.post(
        "/auth/login",
        json={"email": "inativo@clinica.dev", "senha": "SenhaForte123"},
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_rota_protegida_sem_token_retorna_401(client: AsyncClient):
    resp = await client.get("/auth/me")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_atendente_nao_acessa_gestao_de_usuarios(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    from src.api.dependencies import obter_usuario_atual

    atendente = _criar_usuario(fake_db, PerfilUsuario.ATENDENTE, "at@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: atendente

    resp = await client.get("/auth/usuarios")
    assert resp.status_code == 403

    resp_senha = await client.patch(
        f"/auth/usuarios/{atendente.id}/senha", json={"senha": "NovaSenha123"}
    )
    assert resp_senha.status_code == 403


@pytest.mark.asyncio
async def test_logout_revoga_access_token(
    client: AsyncClient, fake_db: FakeAsyncDB, sessoes_mock, denylist_mock
):
    usuario = _criar_usuario(fake_db, PerfilUsuario.PACIENTE, "sai@clinica.dev")
    token, _, _ = criar_token_acesso(usuario)

    resp = await client.post(
        "/auth/logout", headers={"Authorization": f"Bearer {token}"}
    )
    assert resp.status_code == 200
    assert len(sessoes_mock["tokens_revogados"]) == 1


@pytest.mark.asyncio
async def test_logout_invalida_token_para_novas_requisicoes(
    client: AsyncClient, fake_db: FakeAsyncDB, monkeypatch
):
    usuario = _criar_usuario(fake_db, PerfilUsuario.PACIENTE, "sai2@clinica.dev")
    token, jti, _ = criar_token_acesso(usuario)
    revogados = set()

    async def _revogar(j, exp):
        revogados.add(j)

    async def _revogado(j):
        return j in revogados

    monkeypatch.setattr(auth_router, "revogar_token_acesso", _revogar)
    monkeypatch.setattr("src.api.dependencies.token_acesso_revogado", _revogado)

    resp_logout = await client.post(
        "/auth/logout", headers={"Authorization": f"Bearer {token}"}
    )
    assert resp_logout.status_code == 200
    assert jti in revogados

    resp_me = await client.get(
        "/auth/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert resp_me.status_code == 401


@pytest.mark.asyncio
async def test_me_retorna_apenas_dados_do_proprio_usuario(
    client: AsyncClient, fake_db: FakeAsyncDB, denylist_mock
):
    paciente_a = _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "a@clinica.dev", cpf=CPF_VALIDO
    )
    _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "b@clinica.dev", cpf="26256236165"
    )
    token_a, _, _ = criar_token_acesso(paciente_a)

    resp = await client.get(
        "/auth/me", headers={"Authorization": f"Bearer {token_a}"}
    )
    assert resp.status_code == 200
    assert resp.json()["id"] == str(paciente_a.id)
    assert resp.json()["email"] == "a@clinica.dev"


@pytest.mark.asyncio
async def test_refresh_rotaciona_token(
    client: AsyncClient, fake_db: FakeAsyncDB, monkeypatch
):
    usuario = _criar_usuario(fake_db, PerfilUsuario.PACIENTE, "ref@clinica.dev")
    estado = {"revogados": [], "novo": None}

    async def _buscar(token):
        return str(usuario.id) if token == "refresh-valido" else None

    async def _revogar(token):
        estado["revogados"].append(token)

    async def _salvar(token, id_usuario, **kwargs):
        estado["novo"] = token

    monkeypatch.setattr(auth_router, "buscar_usuario_do_refresh", _buscar)
    monkeypatch.setattr(auth_router, "revogar_refresh", _revogar)
    monkeypatch.setattr(auth_router, "salvar_refresh", _salvar)

    resp = await client.post(
        "/auth/refresh", json={"refresh_token": "refresh-valido"}
    )
    assert resp.status_code == 200
    assert estado["revogados"] == ["refresh-valido"]
    assert estado["novo"] and estado["novo"] != "refresh-valido"


@pytest.mark.asyncio
async def test_refresh_conta_inativa_bloqueia(
    client: AsyncClient, fake_db: FakeAsyncDB, monkeypatch
):
    usuario = _criar_usuario(
        fake_db,
        PerfilUsuario.PACIENTE,
        "refinativo@clinica.dev",
        status_usuario=StatusUsuario.INATIVO,
    )

    async def _buscar(token):
        return str(usuario.id)

    async def _revogar(token):
        pass

    monkeypatch.setattr(auth_router, "buscar_usuario_do_refresh", _buscar)
    monkeypatch.setattr(auth_router, "revogar_refresh", _revogar)

    resp = await client.post(
        "/auth/refresh", json={"refresh_token": "refresh-de-inativo"}
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_atendente_cadastra_somente_paciente(
    client: AsyncClient, fake_db: FakeAsyncDB, denylist_mock
):
    from src.api.dependencies import obter_usuario_atual

    atendente = _criar_usuario(fake_db, PerfilUsuario.ATENDENTE, "at@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: atendente

    resp_medico = await client.post(
        "/auth/register",
        json={
            "nome": "Médico Novo",
            "email": "medico@clinica.dev",
            "senha": "SenhaForte123",
            "perfil": "PROFISSIONAL",
        },
    )
    assert resp_medico.status_code == 403

    resp_paciente = await client.post(
        "/auth/register",
        json={
            "nome": "Paciente Novo",
            "email": "paciente.novo@clinica.dev",
            "senha": "SenhaForte123",
            "perfil": "PACIENTE",
            "cpf": CPF_VALIDO,
        },
    )
    assert resp_paciente.status_code == 201
    assert resp_paciente.json()["perfil"] == "PACIENTE"


@pytest.mark.asyncio
async def test_admin_nao_cria_admin_pela_api(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    from src.api.dependencies import obter_usuario_atual

    admin = _criar_usuario(fake_db, PerfilUsuario.ADMIN, "admin@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: admin

    resp = await client.post(
        "/auth/register",
        json={
            "nome": "Outro Admin",
            "email": "admin2@clinica.dev",
            "senha": "SenhaForte123",
            "perfil": "ADMIN",
        },
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_cpf_invalido_e_rejeitado_no_cadastro(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    from src.api.dependencies import obter_usuario_atual

    admin = _criar_usuario(fake_db, PerfilUsuario.ADMIN, "admin@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: admin

    resp = await client.post(
        "/auth/register",
        json={
            "nome": "Paciente CPF Ruim",
            "email": "ruim@clinica.dev",
            "senha": "SenhaForte123",
            "perfil": "PACIENTE",
            "cpf": "11111111111",
        },
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_paciente_exige_cpf_no_cadastro(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    from src.api.dependencies import obter_usuario_atual

    admin = _criar_usuario(fake_db, PerfilUsuario.ADMIN, "admin@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: admin

    resp = await client.post(
        "/auth/register",
        json={
            "nome": "Paciente Sem CPF",
            "email": "semcpf@clinica.dev",
            "senha": "SenhaForte123",
            "perfil": "PACIENTE",
        },
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_cpf_duplicado_retorna_mensagem_especifica(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    from src.api.dependencies import obter_usuario_atual

    admin = _criar_usuario(fake_db, PerfilUsuario.ADMIN, "admin@clinica.dev")
    _criar_usuario(
        fake_db,
        PerfilUsuario.PACIENTE,
        "ja.existe@clinica.dev",
        cpf=CPF_VALIDO,
    )
    app.dependency_overrides[obter_usuario_atual] = lambda: admin

    resp = await client.post(
        "/auth/register",
        json={
            "nome": "Paciente Duplicado",
            "email": "novo@clinica.dev",
            "senha": "SenhaForte123",
            "perfil": "PACIENTE",
            "cpf": CPF_VALIDO,
        },
    )
    assert resp.status_code == 409
    assert resp.json()["detail"] == "CPF já cadastrado."


# ---------------------------------------------------------------------------
# Sincronização entre serviços (eventos) e exclusão de contas
# ---------------------------------------------------------------------------


def _envelope(tipo: str, dados: dict, ocorrido_em=None) -> dict:
    return {
        "evento_id": str(uuid.uuid4()),
        "tipo": tipo,
        "versao": 1,
        "ocorrido_em": (
            ocorrido_em or datetime.now(timezone.utc)
        ).isoformat(),
        "origem": "servico-de-dominio",
        "dados": dados,
    }


@pytest.fixture
def sync_sem_redis(monkeypatch):
    from src.application import sincronizacao

    revogados = []

    async def _revogar(id_usuario):
        revogados.append(str(id_usuario))

    monkeypatch.setattr(
        sincronizacao, "revogar_todos_refresh_usuario", _revogar
    )
    return revogados


@pytest.mark.asyncio
async def test_evento_de_paciente_atualiza_conta(
    fake_db: FakeAsyncDB, sync_sem_redis
):
    from src.application import sincronizacao

    usuario = _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "velho@clinica.dev", cpf=CPF_VALIDO
    )
    envelope = _envelope(
        "paciente.atualizado",
        {
            "user_account_id": str(usuario.id),
            "campos": {
                "nome": "Nome Novo",
                "email": "novo@clinica.dev",
                "ativo": True,
            },
        },
    )

    await sincronizacao.aplicar_evento(fake_db, envelope)

    assert usuario.nome == "Nome Novo"
    assert usuario.email == "novo@clinica.dev"
    assert usuario.status == StatusUsuario.ATIVO
    assert usuario.sincronizado_em is not None


@pytest.mark.asyncio
async def test_evento_inativacao_de_paciente_revoga_sessoes(
    fake_db: FakeAsyncDB, sync_sem_redis
):
    from src.application import sincronizacao

    usuario = _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "off@clinica.dev", cpf=CPF_VALIDO
    )
    envelope = _envelope(
        "paciente.inativado",
        {"user_account_id": str(usuario.id), "campos": {"ativo": False}},
    )

    await sincronizacao.aplicar_evento(fake_db, envelope)

    assert usuario.status == StatusUsuario.INATIVO
    assert str(usuario.id) in sync_sem_redis


@pytest.mark.asyncio
async def test_evento_antigo_e_ignorado(fake_db: FakeAsyncDB, sync_sem_redis):
    from src.application import sincronizacao

    usuario = _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "lww@clinica.dev", cpf=CPF_VALIDO
    )
    usuario.sincronizado_em = datetime.now(timezone.utc)
    envelope = _envelope(
        "paciente.atualizado",
        {
            "user_account_id": str(usuario.id),
            "campos": {"nome": "Não deve aplicar"},
        },
        ocorrido_em=datetime(2020, 1, 1, tzinfo=timezone.utc),
    )

    await sincronizacao.aplicar_evento(fake_db, envelope)

    assert usuario.nome != "Não deve aplicar"


@pytest.mark.asyncio
async def test_evento_de_exclusao_de_profissional_remove_conta(
    fake_db: FakeAsyncDB, sync_sem_redis
):
    from src.application import sincronizacao

    profissional = _criar_usuario(
        fake_db, PerfilUsuario.PROFISSIONAL, "med.excluido@clinica.dev"
    )
    envelope = _envelope(
        "profissional.excluido",
        {"usuario_id": str(profissional.id)},
    )

    await sincronizacao.aplicar_evento(fake_db, envelope)

    assert profissional not in fake_db.usuarios
    assert str(profissional.id) in sync_sem_redis


@pytest.mark.asyncio
async def test_conflito_de_email_nao_sobrescreve_conta(
    fake_db: FakeAsyncDB, sync_sem_redis
):
    from src.application import sincronizacao

    _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "ocupado@clinica.dev", cpf="26256236165"
    )
    alvo = _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "alvo@clinica.dev", cpf=CPF_VALIDO
    )
    envelope = _envelope(
        "paciente.atualizado",
        {
            "user_account_id": str(alvo.id),
            "campos": {"email": "ocupado@clinica.dev"},
        },
    )

    await sincronizacao.aplicar_evento(fake_db, envelope)

    assert alvo.email == "alvo@clinica.dev"
    assert any(
        e.acao == "usuario.sincronizacao_conflito" for e in fake_db.eventos
    )


@pytest.mark.asyncio
async def test_alterar_email_publica_evento_de_atualizacao(
    client: AsyncClient, fake_db: FakeAsyncDB, sessoes_mock
):
    from src.api.dependencies import obter_usuario_atual

    usuario = _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "email@clinica.dev", cpf=CPF_VALIDO
    )
    token, _, _ = criar_token_acesso(usuario)
    app.dependency_overrides[obter_usuario_atual] = lambda: usuario

    resp = await client.patch(
        "/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "senha_atual": "SenhaForte123",
            "email": "novo.email@clinica.dev",
        },
    )

    assert resp.status_code == 200
    assert any(
        chave == "usuario.atualizado"
        and dados["campos"]["email"] == "novo.email@clinica.dev"
        for chave, dados in fake_db.eventos_publicados
    )


@pytest.mark.asyncio
async def test_admin_exclui_usuario(
    client: AsyncClient, fake_db: FakeAsyncDB, sessoes_mock
):
    from src.api.dependencies import obter_usuario_atual

    admin = _criar_usuario(fake_db, PerfilUsuario.ADMIN, "admin@clinica.dev")
    alvo = _criar_usuario(fake_db, PerfilUsuario.ATENDENTE, "remover@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: admin

    resp = await client.delete(f"/auth/usuarios/{alvo.id}")

    assert resp.status_code == 200
    assert alvo not in fake_db.usuarios
    assert str(alvo.id) in sessoes_mock["revogados_usuario"]


@pytest.mark.asyncio
async def test_admin_nao_exclui_a_si_mesmo_nem_outro_admin(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    from src.api.dependencies import obter_usuario_atual

    admin = _criar_usuario(fake_db, PerfilUsuario.ADMIN, "admin@clinica.dev")
    outro_admin = _criar_usuario(
        fake_db, PerfilUsuario.ADMIN, "admin2@clinica.dev"
    )
    app.dependency_overrides[obter_usuario_atual] = lambda: admin

    resp_self = await client.delete(f"/auth/usuarios/{admin.id}")
    assert resp_self.status_code == 400

    resp_outro = await client.delete(f"/auth/usuarios/{outro_admin.id}")
    assert resp_outro.status_code == 403


# ---------------------------------------------------------------------------
# Fase 4: auditoria e eventos
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_cadastro_registra_auditoria_e_evento(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    from src.api.dependencies import obter_usuario_atual

    admin = _criar_usuario(fake_db, PerfilUsuario.ADMIN, "admin@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: admin

    resp = await client.post(
        "/auth/register",
        json={
            "nome": "Médico Auditoria",
            "email": "medico.audit@clinica.dev",
            "senha": "SenhaForte123",
            "perfil": "PROFISSIONAL",
        },
    )
    assert resp.status_code == 201
    assert any(e.acao == "usuario.criado" for e in fake_db.eventos)
    assert any(chave == "usuario.criado" for chave, _ in fake_db.eventos_publicados)


@pytest.mark.asyncio
async def test_login_registra_auditoria_e_evento(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    _criar_usuario(fake_db, PerfilUsuario.PACIENTE, "log@clinica.dev")

    resp = await client.post(
        "/auth/login",
        json={"email": "log@clinica.dev", "senha": "SenhaForte123"},
    )
    assert resp.status_code == 200
    assert any(e.acao == "usuario.login" for e in fake_db.eventos)
    assert any(chave == "usuario.login" for chave, _ in fake_db.eventos_publicados)


@pytest.mark.asyncio
async def test_consulta_auditoria_restrita_ao_admin(
    client: AsyncClient, fake_db: FakeAsyncDB
):
    from src.api.dependencies import obter_usuario_atual

    atendente = _criar_usuario(fake_db, PerfilUsuario.ATENDENTE, "at2@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: atendente
    resp_bloqueado = await client.get("/auth/auditoria")
    assert resp_bloqueado.status_code == 403

    admin = _criar_usuario(fake_db, PerfilUsuario.ADMIN, "admin2@clinica.dev")
    app.dependency_overrides[obter_usuario_atual] = lambda: admin
    resp_admin = await client.get("/auth/auditoria")
    assert resp_admin.status_code == 200


# ---------------------------------------------------------------------------
# Fase 3: rate limit do login
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_rate_limit_login_retorna_429(client: AsyncClient, monkeypatch):
    from src.infrastructure import ratelimit

    class FakeRedis:
        def __init__(self):
            self.valores = {}
            self.ttls = {}

        async def incr(self, chave):
            self.valores[chave] = self.valores.get(chave, 0) + 1
            return self.valores[chave]

        async def expire(self, chave, ttl):
            self.ttls[chave] = ttl
            return True

        async def ttl(self, chave):
            return self.ttls.get(chave, 300)

    monkeypatch.setattr(ratelimit, "redis_client", FakeRedis())
    monkeypatch.setattr(auth_router, "verificar_limite", ratelimit.verificar_limite)

    codigos = []
    for _ in range(6):
        resp = await client.post(
            "/auth/login",
            json={"email": "x@clinica.dev", "senha": "errada"},
        )
        codigos.append(resp.status_code)

    assert codigos[:5] == [401] * 5
    assert codigos[5] == 429


@pytest.mark.asyncio
async def test_atendente_so_inativa_contas_de_pacientes(
    client: AsyncClient, fake_db: FakeAsyncDB, sessoes_mock
):
    from src.api.dependencies import obter_usuario_atual

    atendente = _criar_usuario(fake_db, PerfilUsuario.ATENDENTE, "at@clinica.dev")
    medico = _criar_usuario(fake_db, PerfilUsuario.PROFISSIONAL, "med@clinica.dev")
    paciente = _criar_usuario(
        fake_db, PerfilUsuario.PACIENTE, "pac@clinica.dev", cpf=CPF_VALIDO
    )
    app.dependency_overrides[obter_usuario_atual] = lambda: atendente

    resp_medico = await client.patch(
        f"/auth/usuarios/{medico.id}/status", json={"status": "INATIVO"}
    )
    assert resp_medico.status_code == 403

    resp_paciente = await client.patch(
        f"/auth/usuarios/{paciente.id}/status", json={"status": "INATIVO"}
    )
    assert resp_paciente.status_code == 200
    assert resp_paciente.json()["status"] == "INATIVO"
    assert str(paciente.id) in sessoes_mock["revogados_usuario"]
