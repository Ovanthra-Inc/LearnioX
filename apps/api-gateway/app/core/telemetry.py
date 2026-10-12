import os
import logging

logger = logging.getLogger("learniox.telemetry")

_telemetry_initialized = False


def setup_telemetry(app, service_name: str, engine=None):
    """
    Configures Azure Application Insights OpenTelemetry distribution
    and instruments FastAPI, HTTPX, and Redis.
    Idempotent — safe to call from multi-worker Uvicorn startups.
    """
    global _telemetry_initialized

    conn_str = os.getenv("APPLICATIONINSIGHTS_CONNECTION_STRING")
    if not conn_str:
        logger.info(f"[{service_name}] Azure App Insights disabled (no connection string).")
        return

    try:
        from azure.monitor.opentelemetry import configure_azure_monitor
        from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
        from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
        from opentelemetry.instrumentation.redis import RedisInstrumentor

        if not _telemetry_initialized:
            configure_azure_monitor(
                connection_string=conn_str,
                service_name=service_name,
            )
            _telemetry_initialized = True

        fastapi_inst = FastAPIInstrumentor()
        if not fastapi_inst.is_instrumented_by_opentelemetry:
            FastAPIInstrumentor.instrument_app(app)

        httpx_inst = HTTPXClientInstrumentor()
        if not httpx_inst.is_instrumented_by_opentelemetry:
            httpx_inst.instrument()

        try:
            redis_inst = RedisInstrumentor()
            if not redis_inst.is_instrumented_by_opentelemetry:
                redis_inst.instrument()
        except Exception:
            pass

        logger.info(f"[{service_name}] Azure App Insights telemetry active.")
    except Exception as exc:
        logger.warning(f"[{service_name}] Failed to initialize Azure App Insights telemetry: {exc}")
