import os
import sys
import asyncio
import json
from services.knowledge_base import build_or_load_vector_store
from services.multi_agent_reviewer import MultiAgentContractReviewer

# Add backend dir to path just in case
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

async def test_review():
    print("=== STARTING CONTRACT REVIEW VERIFICATION ===")
    
    # 1. Initialize vector store
    print("\nStep 1: Building or loading FAISS vector database...")
    try:
        vector_store = build_or_load_vector_store()
        print("FAISS vector store successfully loaded/built.")
    except Exception as e:
        print(f"FAILED to load/build vector store: {e}")
        return

    # 2. Mock contract text
    contract_text = """
SERVICES AGREEMENT
This Services Agreement ("Agreement") is entered into by and between Acme Corp ("Client") and Beta Services LLC ("Provider").

1. PAYMENT TERMS. Client shall pay Provider $150,000 within 10 days of invoice. Any late payments shall accrue interest at 18% per annum.
2. LIMITATION OF LIABILITY. IN NO EVENT SHALL PROVIDER BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, OR CONSEQUENTIAL DAMAGES. PROVIDER'S TOTAL AGGREGATE LIABILITY UNDER THIS AGREEMENT SHALL NOT EXCEED $100.
3. INDEMNIFICATION. Client shall indemnify, defend, and hold harmless Provider from any and all claims, damages, liabilities, costs, and expenses arising out of or related to this Agreement. Provider shall have no obligation to indemnify Client.
4. TERM AND TERMINATION. This Agreement shall begin on the Effective Date and remain in effect for one (1) year. Client may not terminate this Agreement for convenience. Provider may terminate this Agreement at any time for convenience with 3 days' written notice.
5. GOVERNING LAW. This Agreement shall be governed by and construed in accordance with the laws of the State of New York.
"""

    print("\nStep 2: Initializing Multi-Agent Contract Reviewer...")
    reviewer = MultiAgentContractReviewer(vector_store)

    print("\nStep 3: Running Reviewer + Supervisor loop on mock contract...")
    try:
        # Contract value >= 100,000 will enforce temperature 0.0
        review_result = await reviewer.review(contract_text, contract_value=150000.0)
        
        print("\nReview Completed Successfully!")
        print("=== REVIEW RESULTS ===")
        print(json.dumps(review_result, indent=2))
        
        # Verify schema
        print("\nStep 4: Verifying result schema...")
        assert "flagged_clauses" in review_result, "Missing 'flagged_clauses' key"
        assert "overall_risk" in review_result, "Missing 'overall_risk' key"
        assert "summary" in review_result, "Missing 'summary' key"
        
        flagged = review_result["flagged_clauses"]
        print(f"Number of flagged clauses: {len(flagged)}")
        for i, clause in enumerate(flagged):
            print(f"\nClause {i+1}:")
            print(f"  Title: {clause.get('clause_title')}")
            print(f"  Risk: {clause.get('risk_level')}")
            print(f"  Snippet: {clause.get('counterparty_text')}")
            print(f"  Analysis: {clause.get('deviation_summary')}")
            print(f"  Fallback: {clause.get('recommended_fallback_text')}")
            
            assert "clause_title" in clause, "Missing 'clause_title'"
            assert "counterparty_text" in clause, "Missing 'counterparty_text'"
            assert "deviation_summary" in clause, "Missing 'deviation_summary'"
            assert "risk_level" in clause, "Missing 'risk_level'"
            
        print("\nSchema verification: PASSED")
        
    except Exception as e:
        print(f"FAILED during review: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(test_review())
