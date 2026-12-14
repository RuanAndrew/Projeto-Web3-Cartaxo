import json
import sys
import uuid
from datetime import datetime, timezone

import aio_pika

from .config import RABBITMQ_URL

EXCHANGE_EVENTOS = "clinica.eventos"
ORIGEM = "pacientes-service"


def eventos_habilitados() -> bool:
    """Não abre conexão com o broker durante a suíte de testes."""
    return "pytest" not in sys.modules


def montar_envelope(tipo: str, dados: dict) -> dict:
    return {
        "evento_id": str(uuid.uuid4()),
        "tipo": tipo,
        "versao": 1,
        "ocorrido_em": datetime.now(timezone.utc).isoformat(),
        "origem": ORIGEM,
        "dados": dados,
    }


async def publicar_evento(tipo: str, dados: dict) -> None:
    """Publica no exchange topic; broker fora do ar não derruba o serviço."""
    if not eventos_habilitados():
        return
    try:
        conexao = await aio_pika.connect_robust(RABBITMQ_URL, timeout=3)
        async with conexao:
            canal = await conexao.channel()
            exchange = await canal.declare_exchange(
                EXCHANGE_EVENTOS, aio_pika.ExchangeType.TOPIC, durable=True
            )
            await exchange.publish(
                aio_pika.Message(
                    body=json.dumps(
                        montar_envelope(tipo, dados), default=str
                    ).encode(),
                    content_type="application/json",
                ),
                routing_key=tipo,
            )
    except Exception as erro:
        print(f"[eventos] falha ao publicar {tipo}: {erro}")
