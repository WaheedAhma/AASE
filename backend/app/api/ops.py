from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.services import kill_switch

router = APIRouter(prefix="/v1/ops", tags=["ops"])


class KillSwitchBody(BaseModel):
    enabled: bool
    reason: str = Field(default="operator", max_length=500)


def _require_ops(token: str | None) -> str:
    expected = settings.aase_ops_token
    if not token or token != expected:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="ops token required")
    return "ops"


@router.get("/kill-switch")
def get_kill_switch(
    x_aase_ops_token: str | None = Header(default=None, alias="X-AASE-Ops-Token"),
) -> dict[str, object]:
    _require_ops(x_aase_ops_token)
    return kill_switch.status()


@router.post("/kill-switch")
def set_kill_switch(
    body: KillSwitchBody,
    db: Session = Depends(get_db),
    x_aase_ops_token: str | None = Header(default=None, alias="X-AASE-Ops-Token"),
) -> dict[str, object]:
    actor = _require_ops(x_aase_ops_token)
    if body.enabled:
        return kill_switch.engage(db, actor=actor, why=body.reason)
    return kill_switch.disengage(db, actor=actor)
