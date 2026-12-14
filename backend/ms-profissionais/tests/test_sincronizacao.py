from datetime import datetime, timezone
from uuid import uuid4

from src.domain.models import Profissional
from src.infrastructure.consumidor import aplicar_evento


class _Scalars:
    def __init__(self, item):
        self.item = item

    def first(self):
        return self.item


class FakeDB:
    def __init__(self, item):
        self.item = item
        self.commits = 0

    def scalars(self, stmt):
        return _Scalars(self.item)

    def commit(self):
        self.commits += 1


def _envelope(campos: dict, usuario_id: str) -> dict:
    return {
        "tipo": "usuario.atualizado",
        "ocorrido_em": datetime.now(timezone.utc).isoformat(),
        "dados": {"usuario_id": usuario_id, "campos": campos},
    }


def test_evento_espelha_email_e_status_no_profissional():
    profissional = Profissional(
        nome="Dra. Ana",
        documento_registro="CRM-123",
        usuario_id=str(uuid4()),
        email_contato="antigo@clinica.dev",
        ativo=True,
    )
    db = FakeDB(profissional)

    aplicar_evento(
        db,
        _envelope(
            {"email": "novo@clinica.dev", "ativo": False},
            profissional.usuario_id,
        ),
    )

    assert profissional.email_contato == "novo@clinica.dev"
    assert profissional.ativo is False
    assert db.commits == 1


def test_evento_sem_vinculo_e_ignorado():
    db = FakeDB(None)

    aplicar_evento(db, _envelope({"email": "x@clinica.dev"}, str(uuid4())))

    assert db.commits == 0
