"""diligence extended tables

Revision ID: 005
Revises: 004
Create Date: 2026-06-21 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '005'
down_revision = '004'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # ─── Create Enums ───
    risk_delta = sa.Enum('Escalated', 'Neutral', 'Improved', name='riskdelta')
    match_type = sa.Enum('Duplicate', 'PartialOverlap', 'Contradiction', 'Complementary', name='matchtype')
    payment_status = sa.Enum('Unpaid', 'PartiallyPaid', 'Paid', 'Disputed', name='paymentstatus')
    reconciliation_status = sa.Enum('Matched', 'Unmatched', 'Disputed', 'PartialMatch', name='reconciliationstatus')
    report_type = sa.Enum('Full', 'Executive', 'RiskOnly', 'Reconciliation', name='reporttype')
    checklist_category = sa.Enum('Corporate', 'Financial', 'Legal', 'Tax', 'IP', 'Employment', 'Environmental', 'Regulatory', name='checklistcategory')
    checklist_status = sa.Enum('Pending', 'InProgress', 'Complete', 'NA', 'Flagged', name='checkliststatus')

    # ─── 1. ClauseComparison Table ───
    op.create_table(
        'clm_clause_comparisons',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('clause_title', sa.String(length=255), nullable=False),
        sa.Column('document_a_id', sa.UUID(), nullable=False),
        sa.Column('document_b_id', sa.UUID(), nullable=False),
        sa.Column('text_a', sa.Text(), nullable=False),
        sa.Column('text_b', sa.Text(), nullable=False),
        sa.Column('similarity_score', sa.Float(), nullable=False),
        sa.Column('deviation_summary', sa.Text(), nullable=False),
        sa.Column('risk_delta', risk_delta, nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_a_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_b_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_clause_comparisons_project_id', 'clm_clause_comparisons', ['project_id'], unique=False)

    # ─── 2. ReportMatch Table ───
    op.create_table(
        'clm_report_matches',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('source_document_id', sa.UUID(), nullable=False),
        sa.Column('target_document_id', sa.UUID(), nullable=False),
        sa.Column('match_type', match_type, nullable=False),
        sa.Column('matched_sections', sa.JSON(), nullable=False),
        sa.Column('contradiction_summary', sa.Text(), nullable=True),
        sa.Column('overall_match_score', sa.Float(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['source_document_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['target_document_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_report_matches_project_id', 'clm_report_matches', ['project_id'], unique=False)

    # ─── 3. Invoice Table ───
    op.create_table(
        'clm_invoices',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('document_id', sa.UUID(), nullable=False),
        sa.Column('invoice_number', sa.String(length=255), nullable=False),
        sa.Column('vendor_name', sa.String(length=255), nullable=False),
        sa.Column('invoice_date', sa.Date(), nullable=False),
        sa.Column('due_date', sa.Date(), nullable=True),
        sa.Column('currency', sa.String(length=10), nullable=False, server_default='INR'),
        sa.Column('total_amount', sa.Numeric(precision=15, scale=2), nullable=False),
        sa.Column('tax_amount', sa.Numeric(precision=15, scale=2), nullable=True),
        sa.Column('line_items', sa.JSON(), nullable=False),
        sa.Column('payment_status', payment_status, nullable=False),
        sa.Column('extracted_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_invoices_project_id', 'clm_invoices', ['project_id'], unique=False)

    # ─── 4. BankTransaction Table ───
    op.create_table(
        'clm_bank_transactions',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('document_id', sa.UUID(), nullable=False),
        sa.Column('transaction_date', sa.Date(), nullable=False),
        sa.Column('value_date', sa.Date(), nullable=True),
        sa.Column('description', sa.String(length=512), nullable=False),
        sa.Column('debit', sa.Numeric(precision=15, scale=2), nullable=True),
        sa.Column('credit', sa.Numeric(precision=15, scale=2), nullable=True),
        sa.Column('balance', sa.Numeric(precision=15, scale=2), nullable=True),
        sa.Column('reference_number', sa.String(length=255), nullable=True),
        sa.Column('matched_invoice_id', sa.UUID(), nullable=True),
        sa.Column('reconciliation_status', reconciliation_status, nullable=False),
        sa.Column('extracted_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['matched_invoice_id'], ['clm_invoices.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_bank_transactions_project_id', 'clm_bank_transactions', ['project_id'], unique=False)

    # ─── 5. ReconciliationReport Table ───
    op.create_table(
        'clm_reconciliation_reports',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('generated_at', sa.DateTime(), nullable=False),
        sa.Column('generated_by', sa.String(), nullable=False),
        sa.Column('total_invoices', sa.Integer(), nullable=False),
        sa.Column('total_transactions', sa.Integer(), nullable=False),
        sa.Column('matched_count', sa.Integer(), nullable=False),
        sa.Column('unmatched_invoice_count', sa.Integer(), nullable=False),
        sa.Column('unmatched_transaction_count', sa.Integer(), nullable=False),
        sa.Column('disputed_count', sa.Integer(), nullable=False),
        sa.Column('total_invoiced', sa.Numeric(precision=15, scale=2), nullable=False),
        sa.Column('total_banked', sa.Numeric(precision=15, scale=2), nullable=False),
        sa.Column('variance', sa.Numeric(precision=15, scale=2), nullable=False),
        sa.Column('summary_json', sa.JSON(), nullable=False),
        sa.Column('pdf_path', sa.String(length=512), nullable=True),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['generated_by'], ['User.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_reconciliation_reports_project_id', 'clm_reconciliation_reports', ['project_id'], unique=False)

    # ─── 6. DiligenceReport Table ───
    op.create_table(
        'clm_diligence_reports',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('generated_at', sa.DateTime(), nullable=False),
        sa.Column('generated_by', sa.String(), nullable=False),
        sa.Column('report_type', report_type, nullable=False),
        sa.Column('pdf_path', sa.String(length=512), nullable=False),
        sa.Column('markdown_path', sa.String(length=512), nullable=False),
        sa.Column('risk_score_snapshot', sa.Float(), nullable=False),
        sa.Column('critical_count', sa.Integer(), nullable=False),
        sa.Column('medium_count', sa.Integer(), nullable=False),
        sa.Column('informational_count', sa.Integer(), nullable=False),
        sa.Column('section_json', sa.JSON(), nullable=False),
        sa.Column('is_signed', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('signed_at', sa.DateTime(), nullable=True),
        sa.Column('signed_by_id', sa.String(), nullable=True),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['generated_by'], ['User.id']),
        sa.ForeignKeyConstraint(['signed_by_id'], ['User.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('project_id')
    )

    # ─── 7. DiligenceComment Table ───
    op.create_table(
        'clm_diligence_comments',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('risk_item_id', sa.UUID(), nullable=True),
        sa.Column('document_id', sa.UUID(), nullable=True),
        sa.Column('author_id', sa.String(), nullable=False),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column('parent_comment_id', sa.UUID(), nullable=True),
        sa.Column('resolved', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['risk_item_id'], ['clm_discovered_risk_items.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['author_id'], ['User.id']),
        sa.ForeignKeyConstraint(['parent_comment_id'], ['clm_diligence_comments.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # ─── 8. DiligenceChecklistItem Table ───
    op.create_table(
        'clm_diligence_checklist_items',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('category', checklist_category, nullable=False),
        sa.Column('item_label', sa.String(length=255), nullable=False),
        sa.Column('status', checklist_status, nullable=False),
        sa.Column('assigned_to', sa.String(), nullable=True),
        sa.Column('due_date', sa.Date(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('evidence_document_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['assigned_to'], ['User.id']),
        sa.ForeignKeyConstraint(['evidence_document_id'], ['clm_diligence_documents.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_diligence_checklist_items_project_id', 'clm_diligence_checklist_items', ['project_id'], unique=False)


def downgrade() -> None:
    op.drop_table('clm_diligence_checklist_items')
    op.drop_table('clm_diligence_comments')
    op.drop_table('clm_diligence_reports')
    op.drop_table('clm_reconciliation_reports')
    op.drop_table('clm_bank_transactions')
    op.drop_table('clm_invoices')
    op.drop_table('clm_report_matches')
    op.drop_table('clm_clause_comparisons')

    # Drop custom Enum types (checkfirst=True covers sqlite or other DBs)
    sa.Enum(name='riskdelta').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='matchtype').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='paymentstatus').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='reconciliationstatus').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='reporttype').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='checklistcategory').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='checkliststatus').drop(op.get_bind(), checkfirst=True)
