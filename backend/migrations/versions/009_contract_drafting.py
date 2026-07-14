"""create contract drafting tables

Revision ID: 010
Revises: 009
Create Date: 2026-07-02 11:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '010'
down_revision = '009'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # 1. drafting_contract_templates
    op.create_table(
        'drafting_contract_templates',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('category', sa.String(length=100), nullable=False),
        sa.Column('jurisdiction', sa.String(length=100), nullable=False),
        sa.Column('governing_law', sa.String(length=255), nullable=False),
        sa.Column('language', sa.String(length=100), nullable=False),
        sa.Column('body_markdown', sa.Text(), nullable=False),
        sa.Column('version', sa.String(length=50), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False),
        sa.Column('is_firm_standard', sa.Boolean(), nullable=False),
        sa.Column('usage_count', sa.Integer(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['created_by'], ['User.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_drafting_contract_templates_name'), 'drafting_contract_templates', ['name'], unique=False)

    # 2. drafting_template_variables
    op.create_table(
        'drafting_template_variables',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('template_id', sa.UUID(), nullable=False),
        sa.Column('token_name', sa.String(length=100), nullable=False),
        sa.Column('display_label', sa.String(length=255), nullable=False),
        sa.Column('field_type', sa.String(length=100), nullable=False),
        sa.Column('is_required', sa.Boolean(), nullable=False),
        sa.Column('placeholder_text', sa.String(length=255), nullable=True),
        sa.Column('help_text', sa.Text(), nullable=True),
        sa.Column('default_value', sa.String(length=255), nullable=True),
        sa.Column('dropdown_options', sa.JSON(), nullable=True),
        sa.Column('validation_regex', sa.String(length=255), nullable=True),
        sa.Column('display_order', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['template_id'], ['drafting_contract_templates.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # 3. drafting_clause_library
    op.create_table(
        'drafting_clause_library',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('category', sa.String(length=100), nullable=False),
        sa.Column('standard_text', sa.Text(), nullable=False),
        sa.Column('is_firm_standard', sa.Boolean(), nullable=False),
        sa.Column('jurisdiction', sa.String(length=100), nullable=False),
        sa.Column('risk_level', sa.String(length=100), nullable=False),
        sa.Column('tags', sa.JSON(), nullable=True),
        sa.Column('usage_count', sa.Integer(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['created_by'], ['User.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_drafting_clause_library_title'), 'drafting_clause_library', ['title'], unique=False)

    # 4. drafting_clause_fallbacks
    op.create_table(
        'drafting_clause_fallbacks',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('clause_id', sa.UUID(), nullable=False),
        sa.Column('fallback_text', sa.Text(), nullable=False),
        sa.Column('position', sa.String(length=100), nullable=False),
        sa.Column('risk_level', sa.String(length=100), nullable=False),
        sa.Column('use_case', sa.Text(), nullable=False),
        sa.Column('approved_by', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['approved_by'], ['User.id'], ),
        sa.ForeignKeyConstraint(['clause_id'], ['drafting_clause_library.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # 5. drafting_contracts
    op.create_table(
        'drafting_contracts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_number', sa.String(length=100), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('matter_id', sa.String(), nullable=True),
        sa.Column('template_id', sa.UUID(), nullable=True),
        sa.Column('category', sa.String(length=100), nullable=False),
        sa.Column('contract_type', sa.String(length=100), nullable=False),
        sa.Column('status', sa.String(length=100), nullable=False),
        sa.Column('body_markdown', sa.Text(), nullable=False),
        sa.Column('body_html', sa.Text(), nullable=True),
        sa.Column('version_number', sa.Integer(), nullable=False),
        sa.Column('is_locked', sa.Boolean(), nullable=False),
        sa.Column('lock_reason', sa.String(length=255), nullable=True),
        sa.Column('governing_law', sa.String(length=255), nullable=False),
        sa.Column('jurisdiction', sa.String(length=100), nullable=False),
        sa.Column('effective_date', sa.Date(), nullable=True),
        sa.Column('expiry_date', sa.Date(), nullable=True),
        sa.Column('auto_renewal', sa.Boolean(), nullable=False),
        sa.Column('auto_renewal_days', sa.Integer(), nullable=True),
        sa.Column('notice_period_days', sa.Integer(), nullable=True),
        sa.Column('contract_value', sa.Numeric(precision=15, scale=2), nullable=True),
        sa.Column('currency', sa.String(length=10), nullable=False),
        sa.Column('parties', sa.JSON(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('assigned_to', sa.String(), nullable=True),
        sa.Column('approved_by', sa.String(), nullable=True),
        sa.Column('approved_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.Column('executed_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['assigned_to'], ['User.id'], ),
        sa.ForeignKeyConstraint(['approved_by'], ['User.id'], ),
        sa.ForeignKeyConstraint(['created_by'], ['User.id'], ),
        sa.ForeignKeyConstraint(['matter_id'], ['Case.id'], ),
        sa.ForeignKeyConstraint(['template_id'], ['drafting_contract_templates.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_drafting_contracts_contract_number'), 'drafting_contracts', ['contract_number'], unique=True)

    # 6. drafting_contract_versions
    op.create_table(
        'drafting_contract_versions',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('version_number', sa.Integer(), nullable=False),
        sa.Column('body_markdown', sa.Text(), nullable=False),
        sa.Column('change_summary', sa.String(length=255), nullable=True),
        sa.Column('changed_by', sa.String(), nullable=False),
        sa.Column('change_type', sa.String(length=100), nullable=False),
        sa.Column('word_diff_json', sa.JSON(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['changed_by'], ['User.id'], ),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # 7. drafting_contract_comments
    op.create_table(
        'drafting_contract_comments',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('author_id', sa.String(), nullable=False),
        sa.Column('selected_text', sa.Text(), nullable=True),
        sa.Column('selected_text_position', sa.JSON(), nullable=True),
        sa.Column('comment_body', sa.Text(), nullable=False),
        sa.Column('comment_type', sa.String(length=100), nullable=False),
        sa.Column('is_resolved', sa.Boolean(), nullable=False),
        sa.Column('resolved_by', sa.String(), nullable=True),
        sa.Column('resolved_at', sa.DateTime(), nullable=True),
        sa.Column('parent_comment_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['author_id'], ['User.id'], ),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['parent_comment_id'], ['drafting_contract_comments.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['resolved_by'], ['User.id'], ),
        sa.PrimaryKeyConstraint('id')
    )

    # 8. drafting_ai_review_results
    op.create_table(
        'drafting_ai_review_results',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('version_number', sa.Integer(), nullable=False),
        sa.Column('overall_risk', sa.String(length=100), nullable=False),
        sa.Column('executive_summary', sa.Text(), nullable=False),
        sa.Column('risk_items', sa.JSON(), nullable=False),
        sa.Column('missing_clauses', sa.JSON(), nullable=False),
        sa.Column('compliance_flags', sa.JSON(), nullable=False),
        sa.Column('favorable_clauses', sa.JSON(), nullable=False),
        sa.Column('review_duration_seconds', sa.Integer(), nullable=False),
        sa.Column('model_used', sa.String(length=100), nullable=False),
        sa.Column('reviewed_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # 9. drafting_signature_requests
    op.create_table(
        'drafting_signature_requests',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('signer_name', sa.String(length=255), nullable=False),
        sa.Column('signer_email', sa.String(length=255), nullable=False),
        sa.Column('signer_role', sa.String(length=100), nullable=False),
        sa.Column('party_index', sa.Integer(), nullable=False),
        sa.Column('sign_token', sa.String(length=512), nullable=False),
        sa.Column('token_expiry', sa.DateTime(), nullable=False),
        sa.Column('status', sa.String(length=100), nullable=False),
        sa.Column('signed_at', sa.DateTime(), nullable=True),
        sa.Column('declined_reason', sa.Text(), nullable=True),
        sa.Column('ip_address', sa.String(length=100), nullable=True),
        sa.Column('signature_type', sa.String(length=100), nullable=True),
        sa.Column('signature_image_b64', sa.Text(), nullable=True),
        sa.Column('viewed_at', sa.DateTime(), nullable=True),
        sa.Column('reminder_sent_count', sa.Integer(), nullable=False),
        sa.Column('last_reminder_sent_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_drafting_signature_requests_sign_token'), 'drafting_signature_requests', ['sign_token'], unique=True)

    # 10. drafting_contract_audit_logs
    op.create_table(
        'drafting_contract_audit_logs',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('event_type', sa.String(length=100), nullable=False),
        sa.Column('performed_by', sa.String(), nullable=True),
        sa.Column('performed_by_external', sa.String(length=255), nullable=True),
        sa.Column('metadata', sa.JSON(), nullable=False),
        sa.Column('ip_address', sa.String(length=100), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['contract_id'], ['drafting_contracts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['performed_by'], ['User.id'], ),
        sa.PrimaryKeyConstraint('id')
    )

def downgrade() -> None:
    op.drop_table('drafting_contract_audit_logs')
    op.drop_index(op.f('ix_drafting_signature_requests_sign_token'), table_name='drafting_signature_requests')
    op.drop_table('drafting_signature_requests')
    op.drop_table('drafting_ai_review_results')
    op.drop_table('drafting_contract_comments')
    op.drop_table('drafting_contract_versions')
    op.drop_index(op.f('ix_drafting_contracts_contract_number'), table_name='drafting_contracts')
    op.drop_table('drafting_contracts')
    op.drop_table('drafting_clause_fallbacks')
    op.drop_index(op.f('ix_drafting_clause_library_title'), table_name='drafting_clause_library')
    op.drop_table('drafting_clause_library')
    op.drop_table('drafting_template_variables')
    op.drop_index(op.f('ix_drafting_contract_templates_name'), table_name='drafting_contract_templates')
    op.drop_table('drafting_contract_templates')
