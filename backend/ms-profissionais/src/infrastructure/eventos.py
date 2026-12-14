import json
import sys
import threading
import uuid
from datetime import datetime, timezone

import pika

from src.core.config import RABBITMQ_URL

EXCHANGE_EVENTOS = "clinica.eventos"
ORIGEM = "ms-profissionais"


def eventos_habilitados() -> bool:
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


def _publicar_sync(tipo: str, envelope: dict) -> None:
    try:
        conexao = pika.BlockingConnection(pika.URLParameters(RABBITMQ_URL))
        canal = conexao.channel()
        canal.exchange_declare(
            exchange=EXCHANGE_EVENTOS, exchange_type="topic", durable=True
        )
        canal.basic_publish(
            exchange=EXCHANGE_EVENTOS,
            routing_key=tipo,
            body=json.dumps(envelope, default=str),
            properties=pika.BasicProperties(content_type="application/json"),
        )
        conexao.close()
    except Exception as erro:
        print(f"[eventos] falha ao publicar {tipo}: {erro}")


def publicar_evento(tipo: str, dados: dict) -> None:
    """Publica em thread própria para não bloquear a requisição síncrona."""
    if not eventos_habilitados():
        return
    envelope = montar_envelope(tipo, dados)
    threading.Thread(
        target=_publicar_sync, args=(tipo, envelope), daemon=True
    ).start()
