from datetime import datetime, timezone
from uuid import uuid4

import pytest

from src.consumidor import aplicar_evento
from src.models import Paciente


class _Resultado:
    def __init__(self, item):
        self.item = item

    def scalar_one_or_none(self):
        return self.item


class FakeDB:
    def __init__(self, item):
        self.item = item
        self.commits = 0

    async def execute(self, stmt):
        return _Resultado(self.item)

    async def commit(self):
        self.commits += 1


def _envelope(campos: dict, usuario_id) -> dict:
    return {
        "tipo": "usuario.atualizado",
        "ocorrido_em": datetime.now(timezone.utc).isoformat(),
        "dados": {"usuario_id": str(usuario_id), "campos": campos},
    }


@pytest.mark.asyncio
async def test_evento_espelha_email_e_status_na_ficha():
    paciente = Paciente(
        user_account_id=uuid4(),
        nome_completo="Ana",
        cpf="52998224725",
        email="antigo@clinica.dev",
        ativo=True,
    )
    db = FakeDB(paciente)

    await aplicar_evento(
        db,
        _envelope(
            {"email": "novo@clinica.dev", "ativo": False},
            paciente.user_account_id,
        ),
    )

    assert paciente.email == "novo@clinica.dev"
    assert paciente.ativo is False
    assert db.commits == 1


@pytest.mark.asyncio
async def test_evento_sem_vinculo_e_ignorado():
    db = FakeDB(None)

    await aplicar_evento(
        db, _envelope({"email": "x@clinica.dev"}, uuid4())
    )

    assert db.commits == 0
