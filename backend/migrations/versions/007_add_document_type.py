"""Add document_type to diligence documents

Revision ID: 007
Revises: 006
Create Date: 2026-06-22 02:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '007'
down_revision = '006'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('clm_diligence_documents', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column('document_type', sa.String(length=50), nullable=False, server_default='Agreement')
        )


def downgrade() -> None:
    with op.batch_alter_table('clm_diligence_documents', schema=None) as batch_op:
        batch_op.drop_column('document_type')
