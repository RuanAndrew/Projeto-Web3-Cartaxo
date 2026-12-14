from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient

import src.main as main
from src.auth import current_user
from src.config import get_db
from src.main import app
from src.schemas import validar_cpf

ACCOUNT = uuid4()
PATIENT_ID = uuid4()
NOW = datetime.now(timezone.utc)
RECORD = {
    "id": PATIENT_ID,
    "user_account_id": ACCOUNT,
    "nome_completo": "Maria Silva",
    "cpf": "52998224725",
    "data_nascimento": date(1990, 1, 1),
    "sexo": "FEMININO",
    "telefone_principal": "+5511999999999",
    "telefone_secundario": None,
    "email": "maria@example.com",
    "endereco": None,
    "contato_emergencia": None,
    "observacoes_gerais": None,
    "ativo": True,
    "created_at": NOW,
    "updated_at": NOW,
}


@asynccontextmanager
async def cliente_como(monkeypatch, role: str, user_id, usar_objeto: bool = False):
    """Cliente HTTP autenticado com o perfil informado, sem banco de dados."""
    base = dict(RECORD)
    record = SimpleNamespace(**base) if usar_objeto else base

    class FakeService:
        def __init__(self, db):
            pass

        async def create(self, data, actor):
            updates = data.model_dump()
            if isinstance(record, dict):
                record.update(updates)
            else:
                for k, v in updates.items():
                    setattr(record, k, v)
            return record

        async def get(self, patient_id):
            return record

        async def update(self, patient_id, data, actor):
            updates = data.model_dump(exclude_unset=True)
            if isinstance(record, dict):
                record.update(updates)
            else:
                for k, v in updates.items():
                    setattr(record, k, v)
            return record

        async def deactivate(self, patient_id, actor):
            if isinstance(record, dict):
                record["ativo"] = False
            else:
                record.ativo = False
            return record

    class FakeRepository:
        def __init__(self, db):
            pass

        async def list(self, busca, ativo, page, limit):
            item = record if isinstance(record, dict) else vars(record)
            return ([item], 1)

        async def by_user(self, uid):
            return record if uid == ACCOUNT else None

    monkeypatch.setattr(main, "PacienteService", FakeService)
    monkeypatch.setattr(main, "PacienteRepository", FakeRepository)
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[current_user] = lambda: {"user_id": user_id, "role": role}
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            yield client
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("cpf", ["529.982.247-25", "111.444.777-35"])
def test_cpf_valido(cpf):
    assert len(validar_cpf(cpf)) == 11


@pytest.mark.parametrize("cpf", ["11111111111", "12345678900", "123"])
def test_cpf_invalido(cpf):
    with pytest.raises(ValueError):
        validar_cpf(cpf)


@pytest.mark.asyncio
async def test_health_pacientes(monkeypatch):
    app.dependency_overrides[get_db] = lambda: None
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.get("/health")
            assert resp.status_code == 200
            assert resp.json() == {"status": "ok", "servico": "pacientes"}
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_crud_http(monkeypatch):
    async with cliente_como(monkeypatch, "admin", ACCOUNT) as client:
        payload = {
            "nome_completo": "Maria Silva",
            "cpf": "529.982.247-25",
            "data_nascimento": "1990-01-01",
            "sexo": "FEMININO",
            "telefone_principal": "11999999999",
        }
        created = await client.post("/api/v1/pacientes", json=payload)
        assert created.status_code == 201
        patient_id = created.json()["id"]
        assert UUID(patient_id) == PATIENT_ID

        listed = await client.get("/api/v1/pacientes?busca=Maria&ativo=true")
        assert listed.status_code == 200
        assert listed.json()["total"] == 1

        updated = await client.put(
            f"/api/v1/pacientes/{patient_id}",
            json={"telefone_principal": "11988887777"},
        )
        assert updated.status_code == 200
        assert updated.json()["telefone_principal"] == "11988887777"

        detail = await client.get(f"/api/v1/pacientes/{patient_id}")
        assert detail.status_code == 200

        inactive = await client.patch(f"/api/v1/pacientes/{patient_id}/inativar")
        assert inactive.status_code == 200
        assert inactive.json()["ativo"] is False


@pytest.mark.asyncio
async def test_atendente_consulta_e_edita_cadastro(monkeypatch):
    async with cliente_como(monkeypatch, "atendente", uuid4(), usar_objeto=True) as client:
        detalhe = await client.get(f"/api/v1/pacientes/{PATIENT_ID}")
        assert detalhe.status_code == 200

        edicao = await client.put(
            f"/api/v1/pacientes/{PATIENT_ID}",
            json={"telefone_principal": "11988887777"},
        )
        assert edicao.status_code == 200


@pytest.mark.asyncio
async def test_inativar_restringe_a_admin(monkeypatch):
    async with cliente_como(monkeypatch, "paciente", ACCOUNT) as client:
        bloqueado = await client.patch(f"/api/v1/pacientes/{PATIENT_ID}/inativar")
        assert bloqueado.status_code == 403

    async with cliente_como(monkeypatch, "admin", ACCOUNT) as client:
        permitido = await client.patch(f"/api/v1/pacientes/{PATIENT_ID}/inativar")
        assert permitido.status_code == 200
        assert permitido.json()["ativo"] is False


@pytest.mark.asyncio
async def test_paciente_acessa_o_proprio_cadastro_em_me(monkeypatch):
    async with cliente_como(monkeypatch, "paciente", ACCOUNT) as client:
        resposta = await client.get("/api/v1/pacientes/me")
        assert resposta.status_code == 200
        assert resposta.json()["id"] == str(PATIENT_ID)


@pytest.mark.asyncio
async def test_me_sem_cadastro_vinculado_retorna_404(monkeypatch):
    async with cliente_como(monkeypatch, "paciente", uuid4()) as client:
        resposta = await client.get("/api/v1/pacientes/me")
        assert resposta.status_code == 404


@pytest.mark.asyncio
async def test_paciente_so_atualiza_dados_de_contato(monkeypatch):
    async with cliente_como(monkeypatch, "paciente", ACCOUNT, usar_objeto=True) as client:
        ok = await client.put(
            f"/api/v1/pacientes/{PATIENT_ID}",
            json={"email": "novo@example.com"},
        )
        assert ok.status_code == 200

        bloqueado = await client.put(
            f"/api/v1/pacientes/{PATIENT_ID}",
            json={"nome_completo": "Outro Nome"},
        )
        assert bloqueado.status_code == 403


@pytest.mark.asyncio
async def test_by_user_service_only(monkeypatch):
    async with cliente_como(monkeypatch, "service", uuid4()) as client:
        resp = await client.get(f"/api/v1/pacientes/by-user/{ACCOUNT}")
        assert resp.status_code == 200
        assert resp.json()["id"] == str(PATIENT_ID)

    async with cliente_como(monkeypatch, "paciente", ACCOUNT) as client:
        bloqueado = await client.get(f"/api/v1/pacientes/by-user/{ACCOUNT}")
        assert bloqueado.status_code == 403