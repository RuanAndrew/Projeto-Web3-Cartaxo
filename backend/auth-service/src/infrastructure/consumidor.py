import json
import sys

import aio_pika

from src.core.config import settings

EXCHANGE_EVENTOS = "clinica.eventos"
EXCHANGE_DLQ = "clinica.eventos.dlq"
FILA = "auth.sync.usuarios"
FILA_DLQ = "auth.sync.usuarios.dlq"
BINDINGS = ["paciente.#", "profissional.#"]


def eventos_habilitados() -> bool:
    """Consumidores não sobem durante a suíte de testes."""
    return "pytest" not in sys.modules


async def iniciar_consumidor(handler):
    """Declara fila (com DLQ) e registra o handler. Devolve a conexão."""
    conexao = await aio_pika.connect_robust(settings.rabbitmq_url, timeout=5)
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
        FILA,
        durable=True,
        arguments={"x-dead-letter-exchange": EXCHANGE_DLQ},
    )
    for binding in BINDINGS:
        await fila.bind(exchange, routing_key=binding)

    async def ao_receber(mensagem: aio_pika.IncomingMessage) -> None:
        try:
            envelope = json.loads(mensagem.body)
            await handler(envelope)
        except Exception as erro:
            print(f"[consumidor] evento rejeitado: {erro}")
            await mensagem.nack(requeue=False)
        else:
            await mensagem.ack()

    await fila.consume(ao_receber)
    print(f"[consumidor] ouvindo {FILA} ({', '.join(BINDINGS)})")
    return conexao
