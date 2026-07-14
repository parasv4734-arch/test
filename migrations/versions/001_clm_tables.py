"""clm tables

Revision ID: 001
Revises: None
Create Date: 2026-06-11 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = '001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ─── contract templates ───
    op.create_table(
        'clm_contract_templates',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('body_template', sa.Text(), nullable=False),
        sa.Column('category', sa.Enum('NDA', 'MSA', 'SLA', 'Employment', 'Retainer', 'Custom', name='templatecategory'), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(['created_by'], ['User.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_contract_templates_name', 'clm_contract_templates', ['name'], unique=False)

    # ─── variable fields ───
    op.create_table(
        'clm_variable_fields',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('template_id', sa.UUID(), nullable=False),
        sa.Column('token_name', sa.String(length=100), nullable=False),
        sa.Column('display_label', sa.String(length=255), nullable=False),
        sa.Column('field_type', sa.Enum('text', 'number', 'date', 'select', name='fieldtype'), nullable=False),
        sa.Column('is_required', sa.Boolean(), nullable=False),
        sa.Column('default_value', sa.String(length=255), nullable=True),
        sa.Column('options_json', sa.JSON(), nullable=True),
        sa.ForeignKeyConstraint(['template_id'], ['clm_contract_templates.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # ─── clause library ───
    op.create_table(
        'clm_clause_library',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('category', sa.String(length=100), nullable=False),
        sa.Column('standard_language', sa.Text(), nullable=False),
        sa.Column('risk_level', sa.Enum('Low', 'Medium', 'High', name='risklevel'), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['created_by'], ['User.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_clause_library_category', 'clm_clause_library', ['category'], unique=False)
    op.create_index('ix_clm_clause_library_title', 'clm_clause_library', ['title'], unique=False)

    # ─── fallback clauses ───
    op.create_table(
        'clm_fallback_clauses',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('parent_clause_id', sa.UUID(), nullable=False),
        sa.Column('fallback_language', sa.Text(), nullable=False),
        sa.Column('risk_level', sa.Enum('Low', 'Medium', 'High', name='risklevel'), nullable=False),
        sa.Column('rank', sa.Integer(), nullable=False),
        sa.Column('rationale', sa.Text(), nullable=True),
        sa.Column('approved_by', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['approved_by'], ['User.id']),
        sa.ForeignKeyConstraint(['parent_clause_id'], ['clm_clause_library.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # ─── contracts ───
    op.create_table(
        'clm_contracts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('template_id', sa.UUID(), nullable=True),
        sa.Column('matter_id', sa.String(), nullable=False),
        sa.Column('associate_id', sa.String(), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('counterparty_name', sa.String(length=255), nullable=False),
        sa.Column('counterparty_email', sa.String(length=255), nullable=False),
        sa.Column('status', sa.Enum('Drafting', 'Pending_Partner_Approval', 'Dispatched_For_Esign', 'Executed', 'Archived', name='contractstatus'), nullable=False),
        sa.Column('filled_variables_json', sa.JSON(), nullable=False),
        sa.Column('document_path', sa.String(length=512), nullable=True),
        sa.Column('pdf_path', sa.String(length=512), nullable=True),
        sa.Column('sha256_hash', sa.String(length=64), nullable=True),
        sa.Column('esign_token', sa.String(length=512), nullable=True),
        sa.Column('is_locked', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.Column('executed_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['associate_id'], ['User.id']),
        sa.ForeignKeyConstraint(['matter_id'], ['Case.id']),
        sa.ForeignKeyConstraint(['template_id'], ['clm_contract_templates.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_contracts_associate_id', 'clm_contracts', ['associate_id'], unique=False)
    op.create_index('ix_clm_contracts_matter_id', 'clm_contracts', ['matter_id'], unique=False)
    op.create_index('ix_clm_contracts_status', 'clm_contracts', ['status'], unique=False)

    # ─── contract metadata ───
    op.create_table(
        'clm_contract_metadata',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('termination_date', sa.Date(), nullable=True),
        sa.Column('renewal_date', sa.Date(), nullable=True),
        sa.Column('auto_renewal_window_days', sa.Integer(), nullable=False),
        sa.Column('contract_value', sa.Numeric(precision=15, scale=2), nullable=False),
        sa.Column('governing_law', sa.String(length=100), nullable=True),
        sa.Column('notice_period_days', sa.Integer(), nullable=False),
        sa.Column('extracted_at', sa.DateTime(), nullable=False),
        sa.Column('extraction_confidence_score', sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(['contract_id'], ['clm_contracts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('contract_id')
    )

    # ─── signature records ───
    op.create_table(
        'clm_signature_records',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=False),
        sa.Column('signer_name', sa.String(length=255), nullable=False),
        sa.Column('signer_email', sa.String(length=255), nullable=False),
        sa.Column('signer_role', sa.Enum('Admin', 'Associate', 'Client', name='signerrole'), nullable=False),
        sa.Column('signed_at', sa.DateTime(), nullable=False),
        sa.Column('ip_address', sa.String(length=45), nullable=True),
        sa.Column('signature_image_b64', sa.Text(), nullable=True),
        sa.Column('audit_json', sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(['contract_id'], ['clm_contracts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )

    # ─── calendar events ───
    op.create_table(
        'clm_calendar_events',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('contract_id', sa.UUID(), nullable=True),
        sa.Column('matter_id', sa.String(), nullable=False),
        sa.Column('event_type', sa.Enum('TerminationDeadline', 'RenewalWindow', 'ReviewMilestone', 'Hearing', name='clmeventtype'), nullable=False),
        sa.Column('event_date', sa.Date(), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('is_notified', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(['contract_id'], ['clm_contracts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['matter_id'], ['Case.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_clm_calendar_events_event_date', 'clm_calendar_events', ['event_date'], unique=False)
    op.create_index('ix_clm_calendar_events_matter_id', 'clm_calendar_events', ['matter_id'], unique=False)


def downgrade() -> None:
    op.drop_table('clm_calendar_events')
    op.drop_table('clm_signature_records')
    op.drop_table('clm_contract_metadata')
    op.drop_table('clm_contracts')
    op.drop_table('clm_fallback_clauses')
    op.drop_table('clm_clause_library')
    op.drop_table('clm_variable_fields')
    op.drop_table('clm_contract_templates')

    # Remove custom Enum types if downgrade
    sa.Enum(name='templatecategory').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='fieldtype').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='risklevel').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='contractstatus').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='signerrole').drop(op.get_bind(), checkfirst=True)
    sa.Enum(name='clmeventtype').drop(op.get_bind(), checkfirst=True)
