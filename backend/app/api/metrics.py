from fastapi import APIRouter, Response

from app.services.telemetry import prometheus_bytes

router = APIRouter(tags=["metrics"])


@router.get("/metrics")
def metrics() -> Response:
    body, content_type = prometheus_bytes()
    return Response(content=body, media_type=content_type)
