import contextvars
import json
import logging
import sys
import time
import uuid
from datetime import datetime, timezone

from fastapi import FastAPI, Request, Response

request_id_var: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "request_id", default=None
)

_ROTAS_SILENCIOSAS = {"/metrics", "/health"}


class _JsonFormatter(logging.Formatter):
    def __init__(self, servico: str) -> None:
        super().__init__()
        self._servico = servico

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "service": self._servico,
            "logger": record.name,
            "message": record.getMessage(),
        }
        req_id = getattr(record, "request_id", None) or request_id_var.get()
        if req_id:
            payload["request_id"] = req_id
        for campo in ("method", "path", "status_code", "duration_ms"):
            valor = getattr(record, campo, None)
            if valor is not None:
                payload[campo] = valor
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def _configurar_logging_json(servico: str) -> logging.Logger:
    raiz = logging.getLogger()
    raiz.setLevel(logging.INFO)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(_JsonFormatter(servico))
    raiz.handlers = [handler]
    return logging.getLogger(f"{servico}.http")


def configurar_observabilidade(app: FastAPI, servico: str) -> None:
    """Configura logs estruturados em JSON, X-Request-ID e métricas Prometheus (/metrics)."""
    http_logger = _configurar_logging_json(servico)

    try:
        from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest

        req_counter = Counter(
            "http_requests_total",
            "Total de requisicoes HTTP",
            ["method", "handler", "status"],
        )
        req_duration = Histogram(
            "http_request_duration_seconds",
            "Duracao das requisicoes HTTP em segundos",
            ["method", "handler"],
        )
        prometheus_ativo = True
    except ImportError:
        prometheus_ativo = False
        http_logger.warning("prometheus-client nao instalado; endpoint /metrics desabilitado.")

    @app.middleware("http")
    async def _middleware_observabilidade(request: Request, call_next):
        req_id = request.headers.get("x-request-id") or uuid.uuid4().hex
        token = request_id_var.set(req_id)
        request.state.request_id = req_id
        inicio = time.perf_counter()
        status_code = 500

        try:
            response = await call_next(request)
            status_code = response.status_code
        except Exception:
            duracao = time.perf_counter() - inicio
            if prometheus_ativo and request.url.path not in _ROTAS_SILENCIOSAS:
                rota = request.scope.get("route")
                handler = getattr(rota, "path", request.url.path)
                req_counter.labels(request.method, handler, "500").inc()
                req_duration.labels(request.method, handler).observe(duracao)
            http_logger.exception(
                "Erro nao tratado na requisicao",
                extra={
                    "request_id": req_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": 500,
                    "duration_ms": round(duracao * 1000, 2),
                },
            )
            request_id_var.reset(token)
            raise

        duracao = time.perf_counter() - inicio
        duracao_ms = round(duracao * 1000, 2)
        response.headers["X-Request-ID"] = req_id

        if prometheus_ativo and request.url.path not in _ROTAS_SILENCIOSAS:
            rota = request.scope.get("route")
            handler = getattr(rota, "path", request.url.path)
            req_counter.labels(request.method, handler, str(status_code)).inc()
            req_duration.labels(request.method, handler).observe(duracao)

        if request.url.path not in _ROTAS_SILENCIOSAS or status_code >= 400:
            nivel = logging.WARNING if status_code >= 500 else logging.INFO
            http_logger.log(
                nivel,
                f"{request.method} {request.url.path} -> {status_code}",
                extra={
                    "request_id": req_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": status_code,
                    "duration_ms": duracao_ms,
                },
            )

        request_id_var.reset(token)
        return response

    if prometheus_ativo:
        @app.get("/metrics", include_in_schema=False)
        def metrics():
            return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
