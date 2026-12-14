from datetime import datetime, timezone
import uuid
import httpx
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from src.api.routers import auth as auth_router
from src.core.security import hash_senha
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
        self.pendentes_add: list[Usuario] = []
        self.pendentes_del: list[Usuario] = []

    def add(self, obj):
        if getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()
        now = datetime.now(timezone.utc)
        if getattr(obj, "criado_em", None) is None:
            obj.criado_em = now
        if getattr(obj, "atualizado_em", None) is None:
            obj.atualizado_em = now
        if getattr(obj, "status", None) is None:
            obj.status = StatusUsuario.ATIVO
        if getattr(obj, "permissao_especial", None) is None:
            obj.permissao_especial = False
        self.pendentes_add.append(obj)

    async def delete(self, obj):
        self.pendentes_del.append(obj)

    async def commit(self):
        for obj in self.pendentes_del:
            if obj in self.usuarios:
                self.usuarios.remove(obj)
        for obj in self.pendentes_add:
            if obj not in self.usuarios:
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
async def client(fake_db, sessoes_mock):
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
        permissao_especial=False,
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
        "cpf": "11122233344",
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
            "cpf": "11122233344",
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
        "cpf": "11122233344",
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
            "cpf": "11122233344",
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
        "cpf": "11122233344",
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
            "cpf": "11122233344",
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
            "cpf": "99988877766",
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
        permissao_especial=False,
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
        permissao_especial=False,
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
        permissao_especial=False,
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

@pytest.mark.asyncio
async def test_health_auth_saudavel_e_redis_indisponivel(
    client: AsyncClient, monkeypatch
):
    from unittest.mock import AsyncMock, MagicMock
    import src.main as auth_main

    class _FakeSessionCtx:
        async def __aenter__(self):
            session = MagicMock()
            session.execute = AsyncMock(return_value=MagicMock())
            return session

        async def __aexit__(self, *args):
            pass

    monkeypatch.setattr(auth_main, "SessionLocal", lambda: _FakeSessionCtx())
    monkeypatch.setattr(auth_main.redis_client, "ping", AsyncMock(return_value=True))

    resp_ok = await client.get("/health")
    assert resp_ok.status_code == 200
    assert resp_ok.json() == {
        "status": "ok",
        "servico": "auth-service",
        "database": True,
        "redis": True,
    }

    monkeypatch.setattr(
        auth_main.redis_client, "ping", AsyncMock(side_effect=ConnectionError("redis down"))
    )
    resp_sem_redis = await client.get("/health")
    assert resp_sem_redis.status_code == 200
    assert resp_sem_redis.json()["database"] is True
    assert resp_sem_redis.json()["redis"] is False


@pytest.mark.asyncio
async def test_health_auth_banco_indisponivel_retorna_503(
    client: AsyncClient, monkeypatch
):
    from unittest.mock import AsyncMock, MagicMock
    import src.main as auth_main

    class _FakeSessionErroCtx:
        async def __aenter__(self):
            session = MagicMock()
            session.execute = AsyncMock(side_effect=RuntimeError("db down"))
            return session

        async def __aexit__(self, *args):
            pass

    monkeypatch.setattr(auth_main, "SessionLocal", lambda: _FakeSessionErroCtx())
    monkeypatch.setattr(auth_main.redis_client, "ping", AsyncMock(return_value=True))

    resp = await client.get("/health")
    assert resp.status_code == 503
    assert resp.json()["status"] == "degradado"
    assert resp.json()["database"] is False


@pytest.mark.asyncio
async def test_autocadastro_paciente_sucesso(
    client: AsyncClient, fake_db: FakeAsyncDB, monkeypatch
):
    paciente_criado = {
        "id": str(uuid.uuid4()),
        "nome_completo": "Lucas Lima",
        "cpf": "88877766655",
        "data_nascimento": "1996-08-20",
    }

    class MockClientSucesso:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def get(self, url, **kwargs):
            return FakeResponse(200, {"items": []})

        async def post(self, url, **kwargs):
            return FakeResponse(201, paciente_criado)

        async def put(self, url, **kwargs):
            return FakeResponse(200, paciente_criado)

    monkeypatch.setattr(
        auth_router.httpx, "AsyncClient", lambda **kw: MockClientSucesso()
    )

    resp = await client.post(
        "/auth/autocadastro-paciente",
        json={
            "nome_completo": "Lucas Lima",
            "cpf": "88877766655",
            "data_nascimento": "1996-08-20",
            "telefone_principal": "81988887777",
            "email": "lucas@clinica.dev",
            "senha": "SenhaSegura123",
        },
    )
    assert resp.status_code in (200, 201)
    assert len(fake_db.usuarios) == 1
    assert fake_db.usuarios[0].email == "lucas@clinica.dev"