"""cause list tables

Revision ID: 003
Revises: 002
Create Date: 2026-06-14 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = '003'
down_revision = '002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ─── Alter Case Table ───
    try:
        op.add_column('Case', sa.Column('next_hearing_date', sa.Date(), nullable=True))
    except Exception:
        pass
    try:
        op.add_column('Case', sa.Column('assigned_associate_id', sa.String(), sa.ForeignKey('User.id'), nullable=True))
    except Exception:
        pass

    # ─── 1. CourtRegistry ───
    op.create_table(
        'clm_court_registry',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('court_code', sa.String(length=50), nullable=False),
        sa.Column('court_name', sa.String(length=255), nullable=False),
        sa.Column('state', sa.String(length=100), nullable=False),
        sa.Column('ecourts_state_code', sa.String(length=50), nullable=False),
        sa.Column('ecourts_district_code', sa.String(length=50), nullable=True),
        sa.Column('api_endpoint_override', sa.String(length=512), nullable=True),
        sa.Column('scrape_fallback_url', sa.String(length=512), nullable=True),
        sa.Column('is_supported', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('last_verified_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('court_code')
    )
    op.create_index('ix_clm_court_registry_court_code', 'clm_court_registry', ['court_code'], unique=True)

    # ─── 2. FirmAdvocateRegistry ───
    op.create_table(
        'clm_firm_advocate_registry',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('full_legal_name', sa.String(length=255), nullable=False),
        sa.Column('state', sa.String(length=100), nullable=False),
        sa.Column('court_complexes', sa.JSON(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['created_by'], ['User.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_firm_advocate_registry_full_legal_name', 'clm_firm_advocate_registry', ['full_legal_name'], unique=False)

    # ─── 3. CauseListSyncRun ───
    op.create_table(
        'clm_cause_list_sync_run',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('triggered_at', sa.DateTime(), nullable=False),
        sa.Column('triggered_by', sa.Enum('Scheduled', 'Manual', name='synctriggertype'), nullable=False),
        sa.Column('triggered_by_user_id', sa.String(), nullable=True),
        sa.Column('status', sa.Enum('Running', 'Completed', 'PartialFailure', 'Failed', name='syncrunstatus'), nullable=False),
        sa.Column('courts_attempted', sa.JSON(), nullable=False),
        sa.Column('courts_succeeded', sa.JSON(), nullable=False),
        sa.Column('courts_failed', sa.JSON(), nullable=False),
        sa.Column('total_listings_fetched', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('total_matches_found', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('error_log', sa.JSON(), nullable=True),
        sa.Column('email_dispatched', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('email_dispatched_at', sa.DateTime(), nullable=True),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['triggered_by_user_id'], ['User.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_cause_list_sync_run_triggered_at', 'clm_cause_list_sync_run', ['triggered_at'], unique=False)
    op.create_index('ix_clm_cause_list_sync_run_status', 'clm_cause_list_sync_run', ['status'], unique=False)

    # ─── 4. DailyCauseListSync ───
    op.create_table(
        'clm_daily_cause_list_sync',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('sync_date', sa.Date(), nullable=False),
        sa.Column('advocate_id', sa.UUID(), nullable=False),
        sa.Column('court_code', sa.String(length=50), nullable=False),
        sa.Column('serial_number', sa.Integer(), nullable=False),
        sa.Column('court_room_number', sa.String(length=50), nullable=False),
        sa.Column('presiding_judge', sa.String(length=255), nullable=False),
        sa.Column('item_number', sa.String(length=100), nullable=False),
        sa.Column('case_category', sa.String(length=255), nullable=False),
        sa.Column('petitioner', sa.String(length=255), nullable=False),
        sa.Column('respondent', sa.String(length=255), nullable=False),
        sa.Column('raw_case_number', sa.String(length=100), nullable=False),
        sa.Column('matched_matter_id', sa.String(), nullable=True),
        sa.Column('match_confidence', sa.Float(), nullable=True),
        sa.Column('sync_run_id', sa.UUID(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['advocate_id'], ['clm_firm_advocate_registry.id']),
        sa.ForeignKeyConstraint(['matched_matter_id'], ['Case.id']),
        sa.ForeignKeyConstraint(['sync_run_id'], ['clm_cause_list_sync_run.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_daily_cause_list_sync_sync_date', 'clm_daily_cause_list_sync', ['sync_date'], unique=False)
    op.create_index('ix_clm_daily_cause_list_sync_advocate_id', 'clm_daily_cause_list_sync', ['advocate_id'], unique=False)
    op.create_index('ix_clm_daily_cause_list_sync_court_code', 'clm_daily_cause_list_sync', ['court_code'], unique=False)
    op.create_index('ix_clm_daily_cause_list_sync_matched_matter_id', 'clm_daily_cause_list_sync', ['matched_matter_id'], unique=False)
    op.create_index('ix_clm_daily_cause_list_sync_sync_run_id', 'clm_daily_cause_list_sync', ['sync_run_id'], unique=False)
    op.create_index('ix_clm_daily_cause_list_sync_date_court_code', 'clm_daily_cause_list_sync', ['sync_date', 'court_code'], unique=False)

    # ─── 5. SyncFailureAlert ───
    op.create_table(
        'clm_sync_failure_alert',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('sync_run_id', sa.UUID(), nullable=False),
        sa.Column('court_code', sa.String(length=50), nullable=False),
        sa.Column('failure_type', sa.Enum('APITimeout', 'UnexpectedFormat', 'CaptchaBlock', 'HTTPError', 'ParseError', 'Unknown', name='failuretype'), nullable=False),
        sa.Column('error_detail', sa.Text(), nullable=False),
        sa.Column('retry_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('resolved', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('alerted_admin', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('occurred_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['sync_run_id'], ['clm_cause_list_sync_run.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_sync_failure_alert_sync_run_id', 'clm_sync_failure_alert', ['sync_run_id'], unique=False)


def downgrade() -> None:
    try:
        op.drop_column('Case', 'next_hearing_date')
    except Exception:
        pass
    try:
        op.drop_column('Case', 'assigned_associate_id')
    except Exception:
        pass

    op.drop_table('clm_sync_failure_alert')
    op.drop_table('clm_daily_cause_list_sync')
    op.drop_table('clm_cause_list_sync_run')
    op.drop_table('clm_firm_advocate_registry')
    op.drop_table('clm_court_registry')

    # Drop custom Enum types
    sa.Enum(name='synctriggertype').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='syncrunstatus').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='failuretype').drop(op.get_bind(), checkfirst=True)
