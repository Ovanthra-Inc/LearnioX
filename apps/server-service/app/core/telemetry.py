import os
import logging

logger = logging.getLogger("learniox.telemetry")

_telemetry_initialized = False


def setup_telemetry(app, service_name: str, engine=None):
    """
    Configures OpenTelemetry (Azure Application Insights or OTLP exporter with
    configurable TraceIdRatioBased sampling) and instruments FastAPI, HTTPX,
    SQLAlchemy, and Redis. Safe to call with app=None for background workers.
    """
    global _telemetry_initialized

    conn_str = os.getenv("APPLICATIONINSIGHTS_CONNECTION_STRING")
    otlp_endpoint = os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT")
    if not conn_str and not otlp_endpoint:
        logger.info(f"[{service_name}] OpenTelemetry disabled (no App Insights or OTLP endpoint).")
        return

    try:
        from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
        from opentelemetry.instrumentation.redis import RedisInstrumentor

        if not _telemetry_initialized:
            if conn_str:
                from azure.monitor.opentelemetry import configure_azure_monitor

                configure_azure_monitor(
                    connection_string=conn_str,
                    service_name=service_name,
                )
            else:
                from opentelemetry import trace
                from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import (
                    OTLPSpanExporter,
                )
                from opentelemetry.sdk.resources import Resource
                from opentelemetry.sdk.trace import TracerProvider
                from opentelemetry.sdk.trace.export import BatchSpanProcessor
                from opentelemetry.sdk.trace.sampling import TraceIdRatioBased

                ratio = float(os.getenv("OTEL_TRACES_SAMPLER_ARG", "1.0"))
                provider = TracerProvider(
                    resource=Resource.create({"service.name": service_name}),
                    sampler=TraceIdRatioBased(ratio),
                )
                exporter = OTLPSpanExporter(endpoint=otlp_endpoint)
                provider.add_span_processor(BatchSpanProcessor(exporter))
                trace.set_tracer_provider(provider)
            _telemetry_initialized = True

        # FastAPI — skip when running headless worker (app=None)
        if app is not None:
            from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor

            fastapi_inst = FastAPIInstrumentor()
            if not fastapi_inst.is_instrumented_by_opentelemetry:
                FastAPIInstrumentor.instrument_app(app)

        # HTTPX — idempotent
        httpx_inst = HTTPXClientInstrumentor()
        if not httpx_inst.is_instrumented_by_opentelemetry:
            httpx_inst.instrument()

        # SQLAlchemy — version-gated: instrumentor supports sqlalchemy < 2.1.0 only
        try:
            from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
            import sqlalchemy
            from packaging.version import Version

            if Version(sqlalchemy.__version__) < Version("2.1.0"):
                sqla_inst = SQLAlchemyInstrumentor()
                if not sqla_inst.is_instrumented_by_opentelemetry:
                    if engine is not None:
                        sync_engine = getattr(engine, "sync_engine", engine)
                        sqla_inst.instrument(engine=sync_engine)
                    else:
                        sqla_inst.instrument()
            else:
                logger.warning(
                    f"[{service_name}] Skipping SQLAlchemy OTel instrumentation — "
                    f"sqlalchemy {sqlalchemy.__version__} >= 2.1.0 not yet supported by instrumentor."
                )
        except Exception as sqla_exc:
            logger.debug(f"[{service_name}] SQLAlchemy instrumentation skipped: {sqla_exc}")

        # Redis — idempotent
        try:
            redis_inst = RedisInstrumentor()
            if not redis_inst.is_instrumented_by_opentelemetry:
                redis_inst.instrument()
        except Exception:
            pass

        logger.info(f"[{service_name}] OpenTelemetry active.")
    except Exception as exc:
        logger.warning(f"[{service_name}] Failed to initialize OpenTelemetry: {exc}")
