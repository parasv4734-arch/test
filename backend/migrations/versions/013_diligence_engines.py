"""diligence intelligence engines

Revision ID: 013
Revises: 012
Create Date: 2026-07-21 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '013'
down_revision = '012'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ─── 1. clm_corporate_profiles ───
    op.create_table(
        'clm_corporate_profiles',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('company_name', sa.String(length=255), nullable=False),
        sa.Column('cin', sa.String(length=50), nullable=True),
        sa.Column('pan', sa.String(length=20), nullable=True),
        sa.Column('gstin', sa.String(length=20), nullable=True),
        sa.Column('date_of_incorporation', sa.Date(), nullable=True),
        sa.Column('registered_office', sa.Text(), nullable=True),
        sa.Column('company_type', sa.Enum('PrivateLimited', 'PublicLimited', 'LLP', 'OPC', 'Section8', 'Foreign', name='companytype'), nullable=True),
        sa.Column('authorized_capital', sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column('paid_up_capital', sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column('directors', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('shareholders', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('subsidiaries', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('holding_companies', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('auditor', sa.JSON(), nullable=True),
        sa.Column('extracted_at', sa.DateTime(), nullable=False),
        sa.Column('extraction_source', sa.Enum('Document', 'MCAApi', 'Manual', name='profileextractionsource'), nullable=False, server_default='Document'),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('project_id')
    )
    op.create_index('ix_clm_corporate_profiles_project_id', 'clm_corporate_profiles', ['project_id'], unique=True)

    # ─── 2. clm_share_allotment_records ───
    op.create_table(
        'clm_share_allotment_records',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('allotment_date', sa.Date(), nullable=True),
        sa.Column('allottee_name', sa.String(length=255), nullable=False),
        sa.Column('allottee_category', sa.Enum('Promoter', 'Employee', 'FII', 'RelatedParty', 'Other', name='allotteecategory'), nullable=False, server_default='Other'),
        sa.Column('shares_allotted', sa.Integer(), nullable=True),
        sa.Column('consideration', sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column('consideration_type', sa.Enum('Cash', 'NonCash', 'SweatEquity', 'BonusIssue', 'RightsIssue', name='considerationtype'), nullable=True),
        sa.Column('board_resolution_date', sa.Date(), nullable=True),
        sa.Column('shareholder_approval_date', sa.Date(), nullable=True),
        sa.Column('roc_filing_date', sa.Date(), nullable=True),
        sa.Column('roc_filing_reference', sa.String(length=255), nullable=True),
        sa.Column('flag_type', sa.Enum('Regular', 'IrregularAllotment', 'MissingApproval', 'RelatedPartyAllotment', 'PriceDiscrepancy', name='allotmentflagtype'), nullable=True),
        sa.Column('flag_reason', sa.Text(), nullable=True),
        sa.Column('document_id', sa.UUID(), nullable=True),
        sa.Column('page_reference', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_id'], ['clm_diligence_documents.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_share_allotment_records_project_id', 'clm_share_allotment_records', ['project_id'], unique=False)

    # ─── 3. clm_regulatory_alerts ───
    op.create_table(
        'clm_regulatory_alerts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('alert_source', sa.Enum('MCA', 'SEBI', 'NCLT', 'NCLAT', 'SupremeCourt', 'HighCourt', 'RBI', 'CCI', 'IBBI', 'ED', 'IT', 'GST', 'ROC', 'Custom', name='alertsource'), nullable=False),
        sa.Column('alert_type', sa.Enum('PendingLitigation', 'RegulatoryPenalty', 'InsolvencyProceeding', 'Investigation', 'ComplianceFailure', 'DirectorDisqualification', 'DefaultNotice', 'SuspensionOrder', 'CompoundingOrder', 'ContemptProceeding', name='alerttype'), nullable=False),
        sa.Column('entity_name', sa.String(length=255), nullable=False),
        sa.Column('entity_type', sa.Enum('Company', 'Director', 'Promoter', 'RelatedEntity', name='regulatoryentitytype'), nullable=False),
        sa.Column('case_number', sa.String(length=255), nullable=True),
        sa.Column('order_date', sa.Date(), nullable=True),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('penalty_amount', sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column('severity', sa.Enum('Low', 'Medium', 'High', 'Critical', name='fourlevelrisk'), nullable=False),
        sa.Column('status', sa.Enum('Active', 'Disposed', 'Appealed', 'Stayed', 'Closed', name='alertstatus'), nullable=False, server_default='Active'),
        sa.Column('source_url', sa.String(length=512), nullable=True),
        sa.Column('verified', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('document_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_id'], ['clm_diligence_documents.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_regulatory_alerts_project_id', 'clm_regulatory_alerts', ['project_id'], unique=False)

    # ─── 4. clm_insolvency_analyses ───
    op.create_table(
        'clm_insolvency_analyses',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('corporate_debtor_name', sa.String(length=255), nullable=False),
        sa.Column('cin', sa.String(length=50), nullable=True),
        sa.Column('cirp_commencement_date', sa.Date(), nullable=True),
        sa.Column('nclt_bench', sa.String(length=255), nullable=True),
        sa.Column('cp_number', sa.String(length=255), nullable=True),
        sa.Column('resolution_professional', sa.String(length=255), nullable=True),
        sa.Column('rp_registration_number', sa.String(length=255), nullable=True),
        sa.Column('total_claims_admitted', sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column('financial_creditors', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('operational_creditors', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('related_party_creditors', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('total_assets', sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column('total_liabilities', sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column('resolution_plan_status', sa.Enum('NotSubmitted', 'UnderReview', 'Approved', 'Liquidation', name='resolutionplanstatus'), nullable=True),
        sa.Column('extracted_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('project_id')
    )
    op.create_index('ix_clm_insolvency_analyses_project_id', 'clm_insolvency_analyses', ['project_id'], unique=True)

    # ─── 5. clm_avoidance_transactions ───
    op.create_table(
        'clm_avoidance_transactions',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('transaction_type', sa.Enum('Preferential', 'Undervalued', 'Fraudulent', 'Extortionate', name='avoidancetransactiontype'), nullable=False),
        sa.Column('ibc_section', sa.Enum('Section43', 'Section45', 'Section66', 'Section50', 'Section49', name='ibcsection'), nullable=False),
        sa.Column('transaction_date', sa.Date(), nullable=False),
        sa.Column('amount', sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column('counterparty_name', sa.String(length=255), nullable=False),
        sa.Column('counterparty_relationship', sa.Enum('RelatedParty', 'Director', 'Promoter', 'Associate', 'Unrelated', name='counterpartyrelationship'), nullable=False),
        sa.Column('days_before_cirp', sa.Integer(), nullable=True),
        sa.Column('lookback_period_applicable', sa.Integer(), nullable=False),
        sa.Column('within_lookback_window', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('risk_level', sa.Enum('Low', 'Medium', 'High', 'Critical', name='fourlevelrisk'), nullable=False),
        sa.Column('legal_basis', sa.Text(), nullable=False),
        sa.Column('document_id', sa.UUID(), nullable=True),
        sa.Column('page_reference', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_id'], ['clm_diligence_documents.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_avoidance_transactions_project_id', 'clm_avoidance_transactions', ['project_id'], unique=False)

    # ─── 6. clm_financial_risk_profiles ───
    op.create_table(
        'clm_financial_risk_profiles',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('analysis_period_from', sa.Date(), nullable=True),
        sa.Column('analysis_period_to', sa.Date(), nullable=True),
        sa.Column('revenue_data', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('ebitda_data', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('pat_data', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('total_debt', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('total_assets', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('current_assets', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('current_liabilities', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('contingent_liabilities', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('related_party_transactions', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('debt_to_equity', sa.Float(), nullable=True),
        sa.Column('current_ratio', sa.Float(), nullable=True),
        sa.Column('interest_coverage', sa.Float(), nullable=True),
        sa.Column('revenue_cagr', sa.Float(), nullable=True),
        sa.Column('ebitda_margin_avg', sa.Float(), nullable=True),
        sa.Column('red_flags', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('financial_risk_score', sa.Float(), nullable=True),
        sa.Column('extracted_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('project_id')
    )
    op.create_index('ix_clm_financial_risk_profiles_project_id', 'clm_financial_risk_profiles', ['project_id'], unique=True)

    # ─── 7. clm_risk_score_cards ───
    op.create_table(
        'clm_risk_score_cards',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('contract_risk_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('regulatory_risk_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('financial_risk_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('corporate_risk_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('overall_risk_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('risk_classification', sa.Enum('LowRisk', 'ModerateRisk', 'HighRisk', 'CriticalRisk', name='riskclassification'), nullable=False, server_default='LowRisk'),
        sa.Column('legal_impact_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('financial_impact_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('operational_impact_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('critical_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('high_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('medium_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('low_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('overall_confidence', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('data_completeness', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('computed_at', sa.DateTime(), nullable=False),
        sa.Column('computation_notes', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('project_id')
    )
    op.create_index('ix_clm_risk_score_cards_project_id', 'clm_risk_score_cards', ['project_id'], unique=True)

    # ─── 8. clm_rag_chunk_index ───
    op.create_table(
        'clm_rag_chunk_index',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('document_id', sa.UUID(), nullable=False),
        sa.Column('chunk_index', sa.Integer(), nullable=False),
        sa.Column('chunk_text', sa.Text(), nullable=False),
        sa.Column('page_number', sa.Integer(), nullable=True),
        sa.Column('document_filename', sa.String(length=255), nullable=False),
        sa.Column('keyword_index', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['document_id'], ['clm_diligence_documents.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_rag_chunk_index_project_id', 'clm_rag_chunk_index', ['project_id'], unique=False)
    op.create_index('ix_clm_rag_chunk_index_document_id', 'clm_rag_chunk_index', ['document_id'], unique=False)

    # ─── 9. clm_diligence_chat_conversations ───
    op.create_table(
        'clm_diligence_chat_conversations',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('project_id', sa.UUID(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['clm_diligence_projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['created_by'], ['User.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_diligence_chat_conversations_project_id', 'clm_diligence_chat_conversations', ['project_id'], unique=False)

    # ─── 10. clm_diligence_chat_messages ───
    op.create_table(
        'clm_diligence_chat_messages',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('conversation_id', sa.UUID(), nullable=False),
        sa.Column('role', sa.Enum('User', 'Assistant', name='diligencechatrole'), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('retrieved_chunks', sa.JSON(), nullable=True),
        sa.Column('sequence_number', sa.Integer(), nullable=False),
        sa.Column('token_count', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['conversation_id'], ['clm_diligence_chat_conversations.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_diligence_chat_messages_conversation_id', 'clm_diligence_chat_messages', ['conversation_id'], unique=False)


def downgrade() -> None:
    op.drop_table('clm_diligence_chat_messages')
    op.drop_table('clm_diligence_chat_conversations')
    op.drop_table('clm_rag_chunk_index')
    op.drop_table('clm_risk_score_cards')
    op.drop_table('clm_financial_risk_profiles')
    op.drop_table('clm_avoidance_transactions')
    op.drop_table('clm_insolvency_analyses')
    op.drop_table('clm_regulatory_alerts')
    op.drop_table('clm_share_allotment_records')
    op.drop_table('clm_corporate_profiles')
