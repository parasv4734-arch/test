"""Extend KB and create training tables

Revision ID: 009
Revises: 008
Create Date: 2026-06-27 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '009'
down_revision = '008'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Add columns to clm_research_outputs
    with op.batch_alter_table('clm_research_outputs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('kb_extracted', sa.Boolean(), nullable=False, server_default='0'))

    # 2. Add columns to clm_training_feedbacks
    with op.batch_alter_table('clm_training_feedbacks', schema=None) as batch_op:
        batch_op.add_column(sa.Column('added_to_dataset', sa.Boolean(), nullable=False, server_default='0'))

    # 3. Add columns to clm_legal_knowledge_base
    with op.batch_alter_table('clm_legal_knowledge_base', schema=None) as batch_op:
        batch_op.add_column(sa.Column('jurisdiction', sa.String(50), nullable=True))
        batch_op.add_column(sa.Column('high_court_name', sa.String(255), nullable=True))
        batch_op.add_column(sa.Column('bench_strength', sa.String(50), nullable=True))
        batch_op.add_column(sa.Column('sub_topic', sa.String(255), nullable=True))
        batch_op.add_column(sa.Column('key_principles', sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column('ratio_decidendi', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('obiter_dicta', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('overruled_by', sa.String(255), nullable=True))
        batch_op.add_column(sa.Column('followed_by', sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column('distinguished_in', sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column('statutory_provisions', sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column('tags', sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column('source', sa.String(50), nullable=True))
        batch_op.add_column(sa.Column('training_approved', sa.Boolean(), nullable=False, server_default='0'))
        batch_op.add_column(sa.Column('training_approved_by', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('training_approved_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('usage_count', sa.Integer(), nullable=False, server_default='0'))
        batch_op.add_column(sa.Column('last_used_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('quality_score', sa.Float(), nullable=True))
        batch_op.add_column(sa.Column('correction_count', sa.Integer(), nullable=False, server_default='0'))
        batch_op.create_foreign_key('fk_lkb_approved_by', 'User', ['training_approved_by'], ['id'])
        batch_op.create_index('ix_clm_legal_knowledge_base_area_of_law', ['area_of_law'])

    # 4. Create clm_training_datasets
    op.create_table(
        'clm_training_datasets',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('research_type', sa.String(50), nullable=False),
        sa.Column('status', sa.String(50), nullable=False, server_default='Building'),
        sa.Column('total_pairs', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('approved_pairs', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('approved_by', sa.String(), nullable=True),
        sa.Column('exported_at', sa.DateTime(), nullable=True),
        sa.Column('export_format', sa.String(50), nullable=True),
        sa.Column('file_path', sa.String(512), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['created_by'], ['User.id']),
        sa.ForeignKeyConstraint(['approved_by'], ['User.id'])
    )
    op.create_index('ix_clm_training_datasets_created_by', 'clm_training_datasets', ['created_by'])
    op.create_index('ix_clm_training_datasets_approved_by', 'clm_training_datasets', ['approved_by'])

    # 5. Create clm_training_pairs
    op.create_table(
        'clm_training_pairs',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('dataset_id', sa.String(36), nullable=False),
        sa.Column('source_session_id', sa.String(36), nullable=True),
        sa.Column('source_output_id', sa.String(36), nullable=True),
        sa.Column('source_feedback_id', sa.String(36), nullable=True),
        sa.Column('instruction', sa.Text(), nullable=False),
        sa.Column('context', sa.Text(), nullable=True),
        sa.Column('response', sa.Text(), nullable=False),
        sa.Column('quality_label', sa.String(50), nullable=False),
        sa.Column('is_approved', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('approved_by', sa.String(), nullable=True),
        sa.Column('rejection_reason', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['dataset_id'], ['clm_training_datasets.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['source_session_id'], ['clm_research_sessions.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['source_output_id'], ['clm_research_outputs.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['source_feedback_id'], ['clm_training_feedbacks.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['approved_by'], ['User.id'])
    )
    op.create_index('ix_clm_training_pairs_dataset_id', 'clm_training_pairs', ['dataset_id'])
    op.create_index('ix_clm_training_pairs_approved_by', 'clm_training_pairs', ['approved_by'])

    # 6. Create clm_prompt_versions
    op.create_table(
        'clm_prompt_versions',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('version_tag', sa.String(50), nullable=False, unique=True),
        sa.Column('research_type', sa.String(50), nullable=False),
        sa.Column('system_prompt', sa.Text(), nullable=False),
        sa.Column('mode_prompts', sa.JSON(), nullable=False),
        sa.Column('changelog', sa.Text(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('activated_at', sa.DateTime(), nullable=True),
        sa.Column('performance_notes', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['created_by'], ['User.id'])
    )
    op.create_index('ix_clm_prompt_versions_created_by', 'clm_prompt_versions', ['created_by'])

    # 7. Create clm_research_analytics
    op.create_table(
        'clm_research_analytics',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('period_date', sa.Date(), nullable=False, unique=True),
        sa.Column('total_sessions', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('total_messages', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('total_documents_processed', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('total_ocr_documents', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('avg_accuracy_rating', sa.Float(), nullable=True),
        sa.Column('low_confidence_responses', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('citations_flagged', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('most_used_research_type', sa.String(50), nullable=True),
        sa.Column('most_asked_jurisdiction', sa.String(50), nullable=True),
        sa.Column('training_pairs_generated', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('knowledge_base_entries_added', sa.Integer(), nullable=False, server_default='0')
    )
    op.create_index('ix_clm_research_analytics_period_date', 'clm_research_analytics', ['period_date'])


def downgrade() -> None:
    op.drop_table('clm_research_analytics')
    op.drop_table('clm_prompt_versions')
    op.drop_table('clm_training_pairs')
    op.drop_table('clm_training_datasets')

    with op.batch_alter_table('clm_legal_knowledge_base', schema=None) as batch_op:
        batch_op.drop_index('ix_clm_legal_knowledge_base_area_of_law')
        batch_op.drop_constraint('fk_lkb_approved_by', type_='foreignkey')
        batch_op.drop_column('correction_count')
        batch_op.drop_column('quality_score')
        batch_op.drop_column('last_used_at')
        batch_op.drop_column('usage_count')
        batch_op.drop_column('training_approved_at')
        batch_op.drop_column('training_approved_by')
        batch_op.drop_column('training_approved')
        batch_op.drop_column('source')
        batch_op.drop_column('tags')
        batch_op.drop_column('statutory_provisions')
        batch_op.drop_column('distinguished_in')
        batch_op.drop_column('followed_by')
        batch_op.drop_column('overruled_by')
        batch_op.drop_column('obiter_dicta')
        batch_op.drop_column('ratio_decidendi')
        batch_op.drop_column('key_principles')
        batch_op.drop_column('sub_topic')
        batch_op.drop_column('bench_strength')
        batch_op.drop_column('high_court_name')
        batch_op.drop_column('jurisdiction')

    with op.batch_alter_table('clm_training_feedbacks', schema=None) as batch_op:
        batch_op.drop_column('added_to_dataset')

    with op.batch_alter_table('clm_research_outputs', schema=None) as batch_op:
        batch_op.drop_column('kb_extracted')
