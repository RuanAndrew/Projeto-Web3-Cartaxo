import json
import sys

import aio_pika
from sqlalchemy import select

from src.core.config import RABBITMQ_URL
from src.domain.models import Profissional
from src.infrastructure.database import SessionLocal

EXCHANGE_EVENTOS = "clinica.eventos"
EXCHANGE_DLQ = "clinica.eventos.dlq"
FILA = "profissionais.sync.usuarios"
FILA_DLQ = "profissionais.sync.usuarios.dlq"
BINDINGS = ["usuario.atualizado", "usuario.inativado", "usuario.reativado"]


def eventos_habilitados() -> bool:
    return "pytest" not in sys.modules


def aplicar_evento(db, envelope: dict) -> None:
    """Espelha no profissional o e-mail e o status alterados no auth."""
    dados = envelope.get("dados") or {}
    campos = dados.get("campos") or {}
    id_conta = str(dados.get("usuario_id") or "").strip()
    if not id_conta:
        return

    profissional = db.scalars(
        select(Profissional).where(Profissional.usuario_id == id_conta)
    ).first()
    if profissional is None:
        return

    if campos.get("email"):
        profissional.email_contato = str(campos["email"]).strip().lower()
    if "ativo" in campos:
        profissional.ativo = bool(campos["ativo"])
    db.commit()


async def processar_evento_usuario(envelope: dict) -> None:
    with SessionLocal() as db:
        aplicar_evento(db, envelope)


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
