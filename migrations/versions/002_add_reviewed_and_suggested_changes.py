"""add reviewed and suggested changes

Revision ID: 002
Revises: 001
Create Date: 2026-06-12 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '002'
down_revision = '001'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # 1. Add suggested_changes column to clm_contracts table
    op.add_column('clm_contracts', sa.Column('suggested_changes', sa.Text(), nullable=True))
    
    # 2. Update status column enum values in PostgreSQL
    connection = op.get_bind()
    if connection.dialect.name == 'postgresql':
        # Disable autocommit to run ALTER TYPE
        op.execute("COMMIT")
        op.execute("ALTER TYPE contractstatus ADD VALUE 'Reviewed'")

def downgrade() -> None:
    # Remove column
    op.drop_column('clm_contracts', 'suggested_changes')
