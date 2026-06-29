"""Add assigned_associate_id to diligence projects

Revision ID: 006
Revises: 005
Create Date: 2026-06-22 01:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '006'
down_revision = '005'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add assigned_associate_id column (nullable so existing projects are unaffected)
    # SQLite (batch mode) requires explicit, named FK constraints
    with op.batch_alter_table('clm_diligence_projects', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column('assigned_associate_id', sa.String(), nullable=True)
        )
        batch_op.create_index(
            'ix_clm_diligence_projects_assigned_associate_id',
            ['assigned_associate_id'],
            unique=False
        )
        batch_op.create_foreign_key(
            'fk_diligence_projects_assigned_associate',
            'User',
            ['assigned_associate_id'],
            ['id']
        )


def downgrade() -> None:
    with op.batch_alter_table('clm_diligence_projects') as batch_op:
        batch_op.drop_index('ix_clm_diligence_projects_assigned_associate_id')
        batch_op.drop_column('assigned_associate_id')
