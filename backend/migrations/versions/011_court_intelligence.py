"""court intelligence

Revision ID: 012
Revises: 011
Create Date: 2026-07-08 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '012'
down_revision = '011'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ─── 1. clm_downloaded_file ───
    op.create_table(
        'clm_downloaded_file',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('sync_run_id', sa.UUID(), nullable=True),
        sa.Column('court_code', sa.String(length=50), nullable=False),
        sa.Column('source_url', sa.String(length=1024), nullable=False),
        sa.Column('original_filename', sa.String(length=255), nullable=False),
        sa.Column('normalized_filename', sa.String(length=255), nullable=False),
        sa.Column('file_path', sa.String(length=512), nullable=False),
        sa.Column('file_size_bytes', sa.Integer(), nullable=False),
        sa.Column('sha256_hash', sa.String(length=64), nullable=False),
        sa.Column('file_type', sa.String(length=50), nullable=False),
        sa.Column('pdf_type', sa.String(length=50), nullable=True),
        sa.Column('download_status', sa.String(length=50), nullable=False, server_default='Pending'),
        sa.Column('retry_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('downloaded_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('target_date', sa.Date(), nullable=True),
        sa.Column('processing_status', sa.String(length=50), nullable=False, server_default='Queued'),
        sa.Column('extracted_text', sa.Text(), nullable=True),
        sa.Column('structured_data', sa.JSON(), nullable=True),
        sa.Column('detected_mime', sa.String(length=100), nullable=True),
        sa.Column('file_class', sa.String(length=50), nullable=True),
        sa.Column('processed_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['sync_run_id'], ['clm_cause_list_sync_run.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_downloaded_file_court_code', 'clm_downloaded_file', ['court_code'], unique=False)
    op.create_index('ix_clm_downloaded_file_sha256_hash', 'clm_downloaded_file', ['sha256_hash'], unique=True)
    op.create_index('ix_clm_downloaded_file_target_date', 'clm_downloaded_file', ['target_date'], unique=False)

    # ─── 2. clm_processing_job ───
    op.create_table(
        'clm_processing_job',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('downloaded_file_id', sa.UUID(), nullable=False),
        sa.Column('job_type', sa.String(length=50), nullable=False),
        sa.Column('status', sa.String(length=50), nullable=False, server_default='Queued'),
        sa.Column('started_at', sa.DateTime(), nullable=True),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('duration_seconds', sa.Float(), nullable=True),
        sa.Column('output_path', sa.String(length=512), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('retry_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('celery_task_id', sa.String(length=255), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['downloaded_file_id'], ['clm_downloaded_file.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # ─── 3. clm_court_case ───
    op.create_table(
        'clm_court_case',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('court_code', sa.String(length=50), nullable=False),
        sa.Column('case_number', sa.String(length=100), nullable=False),
        sa.Column('case_type', sa.String(length=50), nullable=False),
        sa.Column('case_year', sa.Integer(), nullable=False),
        sa.Column('title', sa.String(length=512), nullable=False),
        sa.Column('petitioner', sa.String(length=255), nullable=False),
        sa.Column('respondent', sa.String(length=255), nullable=False),
        sa.Column('current_status', sa.String(length=50), nullable=False, server_default='Unknown'),
        sa.Column('current_bench', sa.String(length=255), nullable=True),
        sa.Column('current_judge', sa.String(length=255), nullable=True),
        sa.Column('next_hearing_date', sa.Date(), nullable=True),
        sa.Column('last_heard_date', sa.Date(), nullable=True),
        sa.Column('disposal_date', sa.Date(), nullable=True),
        sa.Column('total_hearings', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('linked_matter_id', sa.String(), nullable=True),
        sa.Column('tracked_by', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('first_seen_at', sa.DateTime(), nullable=False),
        sa.Column('last_updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['linked_matter_id'], ['Case.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_court_case_court_code', 'clm_court_case', ['court_code'], unique=False)
    op.create_index('ix_clm_court_case_case_number', 'clm_court_case', ['case_number'], unique=False)

    # ─── 4. clm_hearing ───
    op.create_table(
        'clm_hearing',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('case_id', sa.UUID(), nullable=False),
        sa.Column('hearing_date', sa.Date(), nullable=False),
        sa.Column('court_number', sa.String(length=50), nullable=False),
        sa.Column('item_number', sa.Integer(), nullable=False),
        sa.Column('bench', sa.String(length=255), nullable=True),
        sa.Column('judge', sa.String(length=255), nullable=True),
        sa.Column('stage', sa.String(length=255), nullable=False),
        sa.Column('purpose', sa.String(length=255), nullable=True),
        sa.Column('outcome', sa.Text(), nullable=True),
        sa.Column('next_date', sa.Date(), nullable=True),
        sa.Column('downloaded_file_id', sa.UUID(), nullable=True),
        sa.Column('ai_extracted', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['case_id'], ['clm_court_case.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['downloaded_file_id'], ['clm_downloaded_file.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_hearing_hearing_date', 'clm_hearing', ['hearing_date'], unique=False)

    # ─── 5. clm_court_order ───
    op.create_table(
        'clm_court_order',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('case_id', sa.UUID(), nullable=False),
        sa.Column('order_date', sa.Date(), nullable=False),
        sa.Column('court_number', sa.String(length=50), nullable=True),
        sa.Column('order_number', sa.String(length=100), nullable=True),
        sa.Column('pdf_path', sa.String(length=512), nullable=False),
        sa.Column('sha256_hash', sa.String(length=64), nullable=False),
        sa.Column('version_number', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('previous_version_id', sa.UUID(), nullable=True),
        sa.Column('extracted_text', sa.Text(), nullable=True),
        sa.Column('ai_summary', sa.Text(), nullable=True),
        sa.Column('ai_facts', sa.Text(), nullable=True),
        sa.Column('ai_issues', sa.Text(), nullable=True),
        sa.Column('ai_held', sa.Text(), nullable=True),
        sa.Column('ai_directions', sa.Text(), nullable=True),
        sa.Column('ai_next_hearing', sa.Date(), nullable=True),
        sa.Column('ai_deadlines', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('processing_status', sa.String(length=50), nullable=False, server_default='Pending'),
        sa.Column('downloaded_file_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['case_id'], ['clm_court_case.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['previous_version_id'], ['clm_court_order.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['downloaded_file_id'], ['clm_downloaded_file.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('sha256_hash')
    )
    op.create_index('ix_clm_court_order_order_date', 'clm_court_order', ['order_date'], unique=False)

    # ─── 6. clm_case_tracking ───
    op.create_table(
        'clm_case_tracking',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('case_id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('matter_id', sa.String(), nullable=True),
        sa.Column('notify_email', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('check_hearing_change', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('check_order_change', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('check_status_change', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('last_notified_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['case_id'], ['clm_court_case.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['User.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['matter_id'], ['Case.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )

    # ─── 7. clm_adapter_config ───
    op.create_table(
        'clm_adapter_config',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('court_code', sa.String(length=50), nullable=False),
        sa.Column('adapter_class', sa.String(length=255), nullable=False),
        sa.Column('base_url', sa.String(length=512), nullable=False),
        sa.Column('requires_login', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('requires_captcha', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('login_url', sa.String(length=512), nullable=True),
        sa.Column('username_env_var', sa.String(length=100), nullable=True),
        sa.Column('password_env_var', sa.String(length=100), nullable=True),
        sa.Column('search_method', sa.String(length=50), nullable=False),
        sa.Column('supports_cause_list', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('supports_case_search', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('supports_order_download', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('rate_limit_seconds', sa.Float(), nullable=False, server_default='2.0'),
        sa.Column('custom_config', sa.JSON(), nullable=True),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('last_success_at', sa.DateTime(), nullable=True),
        sa.Column('last_failure_at', sa.DateTime(), nullable=True),
        sa.Column('consecutive_failures', sa.Integer(), nullable=False, server_default='0'),
        sa.ForeignKeyConstraint(['court_code'], ['clm_court_registry.court_code'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('court_code')
    )
    op.create_index('ix_clm_adapter_config_court_code', 'clm_adapter_config', ['court_code'], unique=True)

    # ─── 8. clm_search_index ───
    bind = op.get_bind()
    if bind.dialect.name == 'postgresql':
        from sqlalchemy.dialects.postgresql import TSVECTOR
        search_vector_col = sa.Column('search_vector', TSVECTOR, nullable=True)
    else:
        search_vector_col = sa.Column('search_vector', sa.Text(), nullable=True)

    op.create_table(
        'clm_search_index',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('case_id', sa.UUID(), nullable=True),
        sa.Column('hearing_id', sa.UUID(), nullable=True),
        sa.Column('order_id', sa.UUID(), nullable=True),
        sa.Column('index_type', sa.String(length=50), nullable=False),
        sa.Column('court_code', sa.String(length=50), nullable=False),
        sa.Column('full_text', sa.Text(), nullable=False),
        search_vector_col,
        sa.Column('metadata', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['case_id'], ['clm_court_case.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['hearing_id'], ['clm_hearing.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['order_id'], ['clm_court_order.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    if bind.dialect.name == 'postgresql':
        op.create_index('ix_clm_search_index_search_vector', 'clm_search_index', ['search_vector'], postgresql_using='gin')
        op.execute("""
            CREATE OR REPLACE FUNCTION clm_search_index_trigger() RETURNS trigger AS $$
            begin
              new.search_vector := to_tsvector('english', coalesce(new.full_text, ''));
              return new;
            end
            $$ LANGUAGE plpgsql;
        """)
        op.execute("""
            CREATE TRIGGER clm_search_index_update_trigger
            BEFORE INSERT OR UPDATE ON clm_search_index
            FOR EACH ROW EXECUTE FUNCTION clm_search_index_trigger();
        """)

    # ─── 9. clm_case_intelligence ───
    op.create_table(
        'clm_case_intelligence',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('case_id', sa.UUID(), nullable=False),
        sa.Column('total_hearings', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('avg_days_between_hearings', sa.Float(), nullable=True),
        sa.Column('total_orders', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('adjournment_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('interim_order_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('last_substantive_hearing', sa.Date(), nullable=True),
        sa.Column('bench_history', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('stage_progression', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('ai_case_summary', sa.Text(), nullable=True),
        sa.Column('ai_current_position', sa.Text(), nullable=True),
        sa.Column('ai_key_directions', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('ai_risk_assessment', sa.Text(), nullable=True),
        sa.Column('computed_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['case_id'], ['clm_court_case.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_case_intelligence_case_id', 'clm_case_intelligence', ['case_id'], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == 'postgresql':
        op.execute("DROP TRIGGER IF EXISTS clm_search_index_update_trigger ON clm_search_index;")
        op.execute("DROP FUNCTION IF EXISTS clm_search_index_trigger();")
        op.drop_index('ix_clm_search_index_search_vector', table_name='clm_search_index')

    op.drop_index('ix_clm_case_intelligence_case_id', table_name='clm_case_intelligence')
    op.drop_table('clm_case_intelligence')
    op.drop_table('clm_search_index')
    op.drop_index('ix_clm_adapter_config_court_code', table_name='clm_adapter_config')
    op.drop_table('clm_adapter_config')
    op.drop_table('clm_case_tracking')
    op.drop_index('ix_clm_court_order_order_date', table_name='clm_court_order')
    op.drop_table('clm_court_order')
    op.drop_index('ix_clm_hearing_hearing_date', table_name='clm_hearing')
    op.drop_table('clm_hearing')
    op.drop_index('ix_clm_court_case_court_code', table_name='clm_court_case')
    op.drop_index('ix_clm_court_case_case_number', table_name='clm_court_case')
    op.drop_table('clm_court_case')
    op.drop_table('clm_processing_job')
    op.drop_index('ix_clm_downloaded_file_court_code', table_name='clm_downloaded_file')
    op.drop_index('ix_clm_downloaded_file_sha256_hash', table_name='clm_downloaded_file')
    op.drop_table('clm_downloaded_file')
