"""contract management
Revision ID: 010
Revises: 003
Create Date: 2026-07-02 12:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = '010'
down_revision = '003'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # 1. contract_obligations
    op.create_table(
        'contract_obligations',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('obligation_type', sa.Enum('Deliverable', 'Payment', 'Notice', 'Renewal', 'Reporting', 'Compliance', 'Restriction', 'Milestone', 'Other', name='obligationtype'), nullable=False),
        sa.Column('responsible_party', sa.String(length=255), nullable=False),
        sa.Column('due_date', sa.Date(), nullable=True),
        sa.Column('is_recurring', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('recurrence_pattern', sa.Enum('Monthly', 'Quarterly', 'Annual', 'Custom', name='recurrencepattern'), nullable=True),
        sa.Column('status', sa.Enum('Pending', 'InProgress', 'Completed', 'Overdue', 'Waived', 'Disputed', name='obligationstatus'), nullable=False, server_default='Pending'),
        sa.Column('completion_date', sa.Date(), nullable=True),
        sa.Column('assigned_to', sa.String(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('extracted_by_ai', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['assigned_to'], ['User.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )

    # 2. contract_renewal_trackers
    op.create_table(
        'contract_renewal_trackers',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('renewal_type', sa.Enum('AutoRenew', 'ManualRenew', 'Expires', name='renewaltype'), nullable=False),
        sa.Column('expiry_date', sa.Date(), nullable=False),
        sa.Column('notice_required_by', sa.Date(), nullable=False),
        sa.Column('notice_period_days', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('reminder_90_days_sent', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('reminder_60_days_sent', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('reminder_30_days_sent', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('reminder_7_days_sent', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('action_taken', sa.Enum('Renewed', 'NotRenewed', 'Terminated', 'Extended', 'Pending', name='renewalaction'), nullable=False, server_default='Pending'),
        sa.Column('action_date', sa.Date(), nullable=True),
        sa.Column('action_taken_by', sa.String(), nullable=True),
        sa.Column('renewal_contract_id', sa.UUID(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['action_taken_by'], ['User.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['renewal_contract_id'], ['drafting_contracts.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('contract_id')
    )

    # 3. contract_approval_workflows
    op.create_table(
        'contract_approval_workflows',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('step_number', sa.Integer(), nullable=False),
        sa.Column('approver_id', sa.String(), nullable=False),
        sa.Column('approver_role', sa.String(length=100), nullable=False),
        sa.Column('status', sa.Enum('Pending', 'Approved', 'Rejected', 'Skipped', name='approvalstatus'), nullable=False, server_default='Pending'),
        sa.Column('comments', sa.Text(), nullable=True),
        sa.Column('action_date', sa.DateTime(), nullable=True),
        sa.Column('deadline', sa.DateTime(), nullable=True),
        sa.Column('reminder_sent', sa.Boolean(), nullable=False, server_default='0'),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['approver_id'], ['User.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # 4. contract_tags
    op.create_table(
        'contract_tags',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('tag_name', sa.String(length=100), nullable=False),
        sa.Column('color', sa.String(length=20), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['created_by'], ['User.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_contract_tags_tag_name', 'contract_tags', ['tag_name'], unique=False)

    # 5. contract_analytics
    op.create_table(
        'contract_analytics',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('period_date', sa.Date(), nullable=False),
        sa.Column('total_contracts', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('by_status', sa.JSON(), nullable=False),
        sa.Column('by_category', sa.JSON(), nullable=False),
        sa.Column('total_value', sa.Numeric(precision=15, scale=2), nullable=False, server_default='0.0'),
        sa.Column('executed_this_period', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('expired_this_period', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('avg_cycle_time_days', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('signature_completion_rate', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('contracts_expiring_30_days', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('overdue_obligations', sa.Integer(), nullable=False, server_default='0'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_contract_analytics_period_date', 'contract_analytics', ['period_date'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_contract_analytics_period_date', table_name='contract_analytics')
    op.drop_table('contract_analytics')
    op.drop_index('ix_contract_tags_tag_name', table_name='contract_tags')
    op.drop_table('contract_tags')
    op.drop_table('contract_approval_workflows')
    op.drop_table('contract_renewal_trackers')
    op.drop_table('contract_obligations')
