import json
import sys
import uuid

import aio_pika
from sqlalchemy import select

from .config import RABBITMQ_URL, SessionLocal
from .models import Paciente

EXCHANGE_EVENTOS = "clinica.eventos"
EXCHANGE_DLQ = "clinica.eventos.dlq"
FILA = "pacientes.sync.usuarios"
FILA_DLQ = "pacientes.sync.usuarios.dlq"
BINDINGS = ["usuario.atualizado", "usuario.inativado", "usuario.reativado"]


def eventos_habilitados() -> bool:
    return "pytest" not in sys.modules


def _uuid(valor):
    try:
        return uuid.UUID(str(valor))
    except (TypeError, ValueError, AttributeError):
        return None


async def aplicar_evento(db, envelope: dict) -> None:
    """Espelha na ficha o e-mail e o status alterados no auth."""
    dados = envelope.get("dados") or {}
    campos = dados.get("campos") or {}
    id_conta = _uuid(dados.get("usuario_id"))
    if id_conta is None:
        return

    paciente = (
        await db.execute(
            select(Paciente).where(Paciente.user_account_id == id_conta)
        )
    ).scalar_one_or_none()
    if paciente is None:
        return

    if campos.get("email"):
        paciente.email = str(campos["email"]).strip().lower()
    if "ativo" in campos:
        paciente.ativo = bool(campos["ativo"])
    await db.commit()


async def processar_evento_usuario(envelope: dict) -> None:
    async with SessionLocal() as db:
        await aplicar_evento(db, envelope)


async def iniciar_consumidor(handler):
    conexao = await aio_pika.connect_robust(RABBITMQ_URL, timeout=5)
    canal = await conexao.channel()
    await canal.set_qos(prefetch_count=10)

    exchange = await canal.declare_exchange(
        EXCHANGE_EVENTOS, aio_pika.ExchangeType.TOPIC, durable=True
    )
    dlx = await canal.declare_exchange(
        EXCHANGE_DLQ, aio_pika.ExchangeType.FANOUT, durable=True
    )
    fila_dlq = await canal.declare_queue(FILA_DLQ, durable=True)
    await fila_dlq.bind(dlx)

    fila = await canal.declare_queue(
        FILA, durable=True, arguments={"x-dead-letter-exchange": EXCHANGE_DLQ}
    )
    for binding in BINDINGS:
        await fila.bind(exchange, routing_key=binding)

    async def ao_receber(mensagem: aio_pika.IncomingMessage) -> None:
        try:
            await handler(json.loads(mensagem.body))
        except Exception as erro:
            print(f"[consumidor] evento rejeitado: {erro}")
            await mensagem.nack(requeue=False)
        else:
            await mensagem.ack()

    await fila.consume(ao_receber)
    print(f"[consumidor] ouvindo {FILA} ({', '.join(BINDINGS)})")
    return conexao
