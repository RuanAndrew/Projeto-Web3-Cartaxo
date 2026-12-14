from fastapi import HTTPException, Request, status

from src.infrastructure.cache import redis_client

PREFIXO_RATE_LIMIT = "auth:ratelimit:"
MAX_TENTATIVAS = 5
JANELA_SEGUNDOS = 5 * 60


def ip_do_cliente(request: Request) -> str:
    """IP real do usuário; o API Gateway repassa X-Forwarded-For."""
    encaminhado = request.headers.get("x-forwarded-for", "")
    if encaminhado:
        return encaminhado.split(",")[0].strip()
    return request.client.host if request.client else "desconhecido"


async def verificar_limite(
    chave: str,
    maximo: int = MAX_TENTATIVAS,
    janela: int = JANELA_SEGUNDOS,
) -> None:
    """Janela fixa no Redis. Falha do Redis não bloqueia a operação."""
    chave_redis = PREFIXO_RATE_LIMIT + chave
    try:
        total = await redis_client.incr(chave_redis)
        if total == 1:
            await redis_client.expire(chave_redis, janela)
        if total > maximo:
            ttl = await redis_client.ttl(chave_redis)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Muitas tentativas. Aguarde alguns minutos e tente novamente.",
                headers={"Retry-After": str(max(1, int(ttl or janela)))},
            )
    except HTTPException:
        raise
    except Exception:
        # Cache indisponível não pode derrubar o login.
        return
