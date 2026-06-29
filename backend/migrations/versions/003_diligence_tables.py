"""create diligence tables

Revision ID: 004
Revises: 003
Create Date: 2026-06-20 22:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '004'
down_revision = '003'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # ─── Create Enums ───
    project_status = sa.Enum('Active', 'Completed', 'Archived', name='projectstatus')
    document_status = sa.Enum('Pending', 'Chunking', 'Analyzing', 'Complete', 'Failed', name='documentstatus')
    risk_severity = sa.Enum('Critical', 'Medium', 'Informational', name='riskseverity')
    risk_category = sa.Enum('ChangeOfControl', 'OnerousIndemnities', 'RestrictiveCovenants', 'NonCompete', 'RegulatoryEncumbrance', 'Other', name='riskcategory')

    # ─── 1. DiligenceProject Table ───
    op.create_table(
        'clm_diligence_projects',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('matter_id', sa.String(), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('status', project_status, nullable=False, server_default='Active'),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['created_by'], ['User.id']),
        sa.ForeignKeyConstraint(['matter_id'], ['Case.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_diligence_projects_matter_id', 'clm_diligence_projects', ['matter_id'], unique=False)

    # ─── 2. DiligenceDocument Table ───
    op.create_table(
        'clm_diligence_documents',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('filename', sa.String(length=255), nullable=False),
        sa.Column('file_path', sa.String(length=512), nullable=False),
        sa.Column('file_size_kb', sa.Integer(), nullable=False),
        sa.Column('status', document_status, nullable=False, server_default='Pending'),
        sa.Column('total_chunks', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('chunks_processed', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('aggregate_risk_score', sa.Float(), nullable=True),
        sa.Column('critical_flag_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('processing_started_at', sa.DateTime(), nullable=True),
        sa.Column('processing_completed_at', sa.DateTime(), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_diligence_documents_project_id', 'clm_diligence_documents', ['project_id'], unique=False)

    # ─── 3. DiscoveredRiskItem Table ───
    op.create_table(
        'clm_discovered_risk_items',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('document_id', sa.UUID(), nullable=False),
        sa.Column('severity', risk_severity, nullable=False),
        sa.Column('category', risk_category, nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('extracted_text', sa.Text(), nullable=False),
        sa.Column('page_number', sa.Integer(), nullable=True),
        sa.Column('statutory_reference', sa.String(length=255), nullable=True),
        sa.Column('ai_recommendation', sa.Text(), nullable=False),
        sa.Column('chunk_index', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['document_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_discovered_risk_items_document_id', 'clm_discovered_risk_items', ['document_id'], unique=False)


def downgrade() -> None:
    op.drop_table('clm_discovered_risk_items')
    op.drop_table('clm_diligence_documents')
    op.drop_table('clm_diligence_projects')

    # Drop custom Enum types
    sa.Enum(name='projectstatus').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='documentstatus').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='riskseverity').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='riskcategory').drop(op.get_bind(), checkfirst=True)
