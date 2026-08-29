"""$1: ${2:}

Revision ID: $3
Revises: $4
Create Date: $5
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = $6
down_revision: str | Sequence[str] | None = $7
branch_labels: str | Sequence[str] | None = $8
depends_on: str | Sequence[str] | None = $9


def upgrade() -> None:
    ${10}


def downgrade() -> None:
    ${11}
