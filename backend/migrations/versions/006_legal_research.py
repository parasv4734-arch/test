"""Create legal research tables

Revision ID: 008
Revises: 007
Create Date: 2026-06-23 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = '008'
down_revision = '007'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. clm_research_sessions
    op.create_table(
        'clm_research_sessions',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('matter_id', sa.String(), nullable=True),
        sa.Column('title', sa.String(255), nullable=False),
        sa.Column('research_type', sa.String(50), nullable=False),
        sa.Column('jurisdiction', sa.String(50), nullable=False),
        sa.Column('jurisdiction_custom', sa.String(255), nullable=True),
        sa.Column('status', sa.String(50), nullable=False, server_default='Active'),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['matter_id'], ['Case.id']),
        sa.ForeignKeyConstraint(['created_by'], ['User.id'])
    )
    op.create_index('ix_clm_research_sessions_matter_id', 'clm_research_sessions', ['matter_id'])
    op.create_index('ix_clm_research_sessions_created_by', 'clm_research_sessions', ['created_by'])

    # 2. clm_research_documents
    op.create_table(
        'clm_research_documents',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('session_id', sa.String(36), nullable=False),
        sa.Column('original_filename', sa.String(255), nullable=False),
        sa.Column('original_format', sa.String(50), nullable=False),
        sa.Column('file_path', sa.String(512), nullable=False),
        sa.Column('markdown_path', sa.String(512), nullable=True),
        sa.Column('processing_status', sa.String(50), nullable=False, server_default='Uploading'),
        sa.Column('ocr_used', sa.Boolean(), nullable=False, server_default=sa.text('0')),
        sa.Column('ocr_confidence_score', sa.Float(), nullable=True),
        sa.Column('total_chunks', sa.Integer(), nullable=True),
        sa.Column('word_count', sa.Integer(), nullable=True),
        sa.Column('page_count', sa.Integer(), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('uploaded_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['session_id'], ['clm_research_sessions.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['uploaded_by'], ['User.id'])
    )
    op.create_index('ix_clm_research_documents_session_id', 'clm_research_documents', ['session_id'])
    op.create_index('ix_clm_research_documents_uploaded_by', 'clm_research_documents', ['uploaded_by'])

    # 3. clm_research_messages
    op.create_table(
        'clm_research_messages',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('session_id', sa.String(36), nullable=False),
        sa.Column('role', sa.String(50), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('message_type', sa.String(50), nullable=False),
        sa.Column('attached_document_id', sa.String(36), nullable=True),
        sa.Column('token_count', sa.Integer(), nullable=True),
        sa.Column('sequence_number', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['session_id'], ['clm_research_sessions.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['attached_document_id'], ['clm_research_documents.id'], ondelete='SET NULL')
    )
    op.create_index('ix_clm_research_messages_session_id', 'clm_research_messages', ['session_id'])

    # 4. clm_document_chunks
    op.create_table(
        'clm_document_chunks',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('document_id', sa.String(36), nullable=False),
        sa.Column('chunk_index', sa.Integer(), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('word_count', sa.Integer(), nullable=False),
        sa.Column('page_start', sa.Integer(), nullable=True),
        sa.Column('page_end', sa.Integer(), nullable=True),
        sa.Column('embedding_json', sa.JSON(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['document_id'], ['clm_research_documents.id'], ondelete='CASCADE')
    )
    op.create_index('ix_clm_document_chunks_document_id', 'clm_document_chunks', ['document_id'])

    # 5. clm_research_outputs
    op.create_table(
        'clm_research_outputs',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('session_id', sa.String(36), nullable=False),
        sa.Column('message_id', sa.String(36), nullable=False),
        sa.Column('output_type', sa.String(50), nullable=False),
        sa.Column('title', sa.String(255), nullable=False),
        sa.Column('structured_json', sa.JSON(), nullable=True),
        sa.Column('markdown_content', sa.Text(), nullable=False),
        sa.Column('pdf_path', sa.String(512), nullable=True),
        sa.Column('is_saved', sa.Boolean(), nullable=False, server_default=sa.text('0')),
        sa.Column('saved_to_matter_id', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['session_id'], ['clm_research_sessions.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['message_id'], ['clm_research_messages.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['saved_to_matter_id'], ['Case.id'])
    )
    op.create_index('ix_clm_research_outputs_session_id', 'clm_research_outputs', ['session_id'])
    op.create_index('ix_clm_research_outputs_message_id', 'clm_research_outputs', ['message_id'])
    op.create_index('ix_clm_research_outputs_saved_to_matter_id', 'clm_research_outputs', ['saved_to_matter_id'])

    # 6. clm_training_feedbacks
    op.create_table(
        'clm_training_feedbacks',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('output_id', sa.String(36), nullable=False),
        sa.Column('reviewed_by', sa.String(), nullable=False),
        sa.Column('accuracy_rating', sa.Integer(), nullable=False),
        sa.Column('citation_correct', sa.Boolean(), nullable=False),
        sa.Column('added_annotations', sa.Text(), nullable=True),
        sa.Column('approved_for_training', sa.Boolean(), nullable=False, server_default=sa.text('0')),
        sa.Column('reviewed_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['output_id'], ['clm_research_outputs.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['reviewed_by'], ['User.id'])
    )
    op.create_index('ix_clm_training_feedbacks_output_id', 'clm_training_feedbacks', ['output_id'])
    op.create_index('ix_clm_training_feedbacks_reviewed_by', 'clm_training_feedbacks', ['reviewed_by'])

    # 7. clm_legal_knowledge_base
    op.create_table(
        'clm_legal_knowledge_base',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('entry_type', sa.String(50), nullable=False),
        sa.Column('title', sa.String(255), nullable=False),
        sa.Column('citation', sa.String(255), nullable=False),
        sa.Column('court', sa.String(255), nullable=False),
        sa.Column('date_of_judgment', sa.Date(), nullable=True),
        sa.Column('area_of_law', sa.String(255), nullable=False),
        sa.Column('headnotes', sa.Text(), nullable=False),
        sa.Column('full_text', sa.Text(), nullable=True),
        sa.Column('added_by', sa.String(), nullable=False),
        sa.Column('is_verified', sa.Boolean(), nullable=False, server_default=sa.text('0')),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['added_by'], ['User.id'])
    )
    op.create_index('ix_clm_legal_knowledge_base_added_by', 'clm_legal_knowledge_base', ['added_by'])


def downgrade() -> None:
    op.drop_table('clm_legal_knowledge_base')
    op.drop_table('clm_training_feedbacks')
    op.drop_table('clm_research_outputs')
    op.drop_table('clm_document_chunks')
    op.drop_table('clm_research_messages')
    op.drop_table('clm_research_documents')
    op.drop_table('clm_research_sessions')
