import os
import json
import re
from typing import Dict, Any, List, Optional
from groq import AsyncGroq
from langchain_community.vectorstores import FAISS

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "gsk_YOUR_GROQ_API_KEY_HERE")
MODEL_NAME = "llama-3.3-70b-versatile"


class MultiAgentContractReviewer:
    def __init__(self, vector_store: FAISS):
        self.vector_store = vector_store
        # Initialize the AsyncGroq client
        self.client = AsyncGroq(api_key=GROQ_API_KEY)

    def _assess_seriousness(self, contract_text: str) -> bool:
        """
        Determines the seriousness of the contract based on keywords and length.
        If serious, return True (temperature 0.0), otherwise False (temperature 0.1).
        """
        serious_keywords = [
            "merger", "acquisition", "indemnification", "intellectual property",
            "patent", "arbitration", "liability cap", "liquidation", "investment",
            "shareholders", "confidentiality breach", "non-compete", "non-disclosure"
        ]
        
        # Check text length - very long agreements are typically more serious
        if len(contract_text) > 40000:
            return True
            
        # Check keyword count
        text_lower = contract_text.lower()
        match_count = sum(1 for kw in serious_keywords if kw in text_lower)
        
        return match_count >= 3

    async def _retrieve_guidelines(self, contract_text: str) -> str:
        """
        Queries the FAISS database to retrieve relevant review guidelines from the knowledge base.
        To avoid query size issues, we query for key portions or summary terms.
        """
        # We can extract key topics or search with parts of the contract.
        # As a robust strategy, we do a few query searches for core contract subjects.
        topics = [
            "limitation of liability cap indemnity",
            "term renewal termination convenience breach notice",
            "confidentiality ip intellectual property ownership",
            "governing law dispute resolution venue arbitration",
            "obligations reasonable efforts payment timeline GST late payment"
        ]
        
        retrieved_texts = []
        seen = set()
        
        for topic in topics:
            docs = self.vector_store.similarity_search(topic, k=1)
            for doc in docs:
                content = doc.page_content.strip()
                if content not in seen:
                    seen.add(content)
                    retrieved_texts.append(f"Source: {doc.metadata.get('source')}\n{content}")
                    
        return "\n\n---\n\n".join(retrieved_texts)

    async def _run_reviewer_agent(
        self, contract_text: str, guidelines: str, temperature: float, feedback: Optional[str] = None, previous_review: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Runs the Reviewer Agent using llama-3.3-70b-versatile via Groq.
        Optionally takes supervisor feedback and a previous review to perform refinement.
        """
        system_prompt = (
            "You are an elite corporate legal counsel specializing in contract review and risk mitigation. "
            "Your objective is to review the contract thoroughly, clause-by-clause, checking for risks, omissions, "
            "or unfavorable terms. You must strictly base your evaluation on the provided Review Guidelines.\n\n"
            "CRITICAL: Do NOT hallucinate. Do NOT invent legal guidelines that are not in the provided guidelines. "
            "Do NOT add arbitrary text. Keep your responses precise, factual, and legally sound."
        )

        user_content = f"""
### CONTRACT FOR REVIEW:
\"\"\"{contract_text}\"\"\"

### REVIEW GUIDELINES:
\"\"\"{guidelines}\"\"\"
"""

        if feedback and previous_review:
            user_content += f"""

### PREVIOUS REVIEW ATTEMPT:
{previous_review}

### SUPERVISOR CRITICAL FEEDBACK:
\"\"\"{feedback}\"\"\"

Please revise the previous review attempt by incorporating the Supervisor's feedback. Correct any deficiencies, address missing items, or fix incorrect risk grades.
"""

        user_content += """
Analyze the contract and return a JSON object containing:
1. `flagged_clauses`: A list of analysis items for the clauses in the contract. Analyze every clause and section (e.g. Definitions, Obligations, Payments, Term/Termination, Liability, Indemnity, IP, Boilerplates, etc.). Each item MUST follow this schema:
   - `clause_title`: The title/topic of the clause being reviewed (e.g., "Limitation of Liability", "Termination for Convenience").
   - `counterparty_text`: The exact text snippet from the contract representing this clause.
   - `deviation_summary`: A clear, detailed analysis of the risks and legal consequences associated with this clause based on the guidelines.
   - `risk_level`: "Low", "Medium", or "High" depending on severity.
   - `recommended_fallback_id`: Set to null.
   - `recommended_fallback_text`: A suggested revision or improved wording for this clause to protect the client's interests.
2. `overall_risk`: The overall risk level ("Low", "Medium", or "High").
3. `summary`: A concise executive summary of the contract, its risks, and key recommendations.

You MUST respond ONLY with a valid JSON object in this exact structure:
{
  "flagged_clauses": [
    {
      "clause_title": "Clause Title",
      "counterparty_text": "Snippet",
      "deviation_summary": "Analysis of risks/issues",
      "risk_level": "High",
      "recommended_fallback_id": null,
      "recommended_fallback_text": "Suggested revision text"
    }
  ],
  "overall_risk": "High",
  "summary": "Executive summary..."
}
"""

        response = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            model=MODEL_NAME,
            temperature=temperature,
            response_format={"type": "json_object"}
        )

        try:
            return json.loads(response.choices[0].message.content)
        except Exception as e:
            # Fallback parsing in case of formatting issues
            text = response.choices[0].message.content
            print(f"[Reviewer Agent] Failed to parse JSON: {e}. Raw response: {text}")
            # Try to extract JSON from markdown if exists
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                try:
                    return json.loads(match.group(0))
                except:
                    pass
            raise ValueError(f"Reviewer output is not valid JSON: {text}")

    async def _run_supervisor_agent(
        self, contract_text: str, guidelines: str, reviewer_review: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Runs the Supervisor Agent to evaluate the Reviewer's analysis.
        Checks for missed risks, misaligned risk levels, or inaccuracies.
        """
        system_prompt = (
            "You are a Senior Managing Legal Partner. Your job is to supervise the Associate's contract review. "
            "Ensure that: \n"
            "1. The Associate has analyzed all critical clauses of the contract (especially Liability, Indemnity, Termination, Payment, and IP).\n"
            "2. The Associate did not miss or misclassify any risk according to the Review Guidelines.\n"
            "3. The Associate did not hallucinate guidelines or add arbitrary rules.\n"
            "4. The suggested revisions are high quality, practical, and protective.\n\n"
            "If any deficiencies are found, set 'needs_improvement' to true and provide clear, actionable feedback. "
            "If the review is high quality, complete, and correct, set 'needs_improvement' to false."
        )

        user_content = f"""
### CONTRACT FOR REVIEW:
\"\"\"{contract_text}\"\"\"

### REVIEW GUIDELINES:
\"\"\"{guidelines}\"\"\"

### ASSOCIATE'S REVIEW OUTPUT:
{json.dumps(reviewer_review, indent=2)}

Evaluate the review. You must respond with a JSON object conforming exactly to this schema:
{{
  "needs_improvement": true or false,
  "feedback": "Factual feedback list of what was missed, misclassified, or needs correction. Empty if no improvement needed."
}}
"""

        response = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            model=MODEL_NAME,
            temperature=0.0, # Supervisor is always strict
            response_format={"type": "json_object"}
        )

        try:
            return json.loads(response.choices[0].message.content)
        except Exception as e:
            text = response.choices[0].message.content
            print(f"[Supervisor Agent] Failed to parse JSON: {e}. Raw response: {text}")
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                try:
                    return json.loads(match.group(0))
                except:
                    pass
            return {"needs_improvement": False, "feedback": "Failed to parse supervisor output."}

    async def review(self, contract_text: str, contract_value: float = 0.0) -> Dict[str, Any]:
        """
        Executes the multi-agent contract review workflow.
        """
        print("[Multi-Agent Reviewer] Beginning contract review workflow...")
        
        # 1. Determine Seriousness and Temperature
        is_serious = self._assess_seriousness(contract_text) or contract_value >= 100000.0
        temperature = 0.0 if is_serious else 0.1
        print(f"[Multi-Agent Reviewer] Contract seriousness assessed. Temperature: {temperature} (Serious: {is_serious})")

        # 2. Retrieve context from FAISS
        print("[Multi-Agent Reviewer] Querying FAISS vector database...")
        guidelines = await self._retrieve_guidelines(contract_text)

        # 3. First Reviewer Iteration
        print("[Multi-Agent Reviewer] Running Reviewer Agent (Iteration 1)...")
        review_result = await self._run_reviewer_agent(contract_text, guidelines, temperature)

        # 4. Multi-agent Loop (Max 2 iterations of feedback refinement)
        max_loops = 2
        for i in range(max_loops):
            print(f"[Multi-Agent Reviewer] Running Supervisor Agent (Loop {i+1})...")
            supervision = await self._run_supervisor_agent(contract_text, guidelines, review_result)
            
            if supervision.get("needs_improvement"):
                feedback = supervision.get("feedback", "Please refine review.")
                print(f"[Multi-Agent Reviewer] Supervisor flagged improvements: {feedback}")
                print(f"[Multi-Agent Reviewer] Running Reviewer Agent refinement (Iteration {i+2})...")
                review_result = await self._run_reviewer_agent(
                    contract_text, 
                    guidelines, 
                    temperature, 
                    feedback=feedback, 
                    previous_review=json.dumps(review_result, indent=2)
                )
            else:
                print("[Multi-Agent Reviewer] Supervisor approved the review. Ending refinement loop.")
                break

        print("[Multi-Agent Reviewer] Contract review workflow completed successfully.")
        return review_result

    async def review_chunk(
        self, chunk_text: str, guidelines: str, is_counterparty: bool, contract_value: float = 0.0
    ) -> List[Dict[str, Any]]:
        """
        Analyzes a single text chunk, comparing it against guidelines.
        Returns a list of flagged clause objects.
        """
        is_serious = self._assess_seriousness(chunk_text) or contract_value >= 100000.0
        temperature = 0.0 if is_serious else 0.1

        system_prompt = (
            "You are an elite corporate legal counsel specializing in contract review and risk mitigation. "
            "Your objective is to review the contract text thoroughly, clause-by-clause, checking for risks, omissions, "
            "or unfavorable terms. You must strictly base your evaluation on the provided Review Guidelines.\n\n"
            "CRITICAL: Do NOT hallucinate. Do NOT invent legal guidelines that are not in the provided guidelines. "
            "Do NOT add arbitrary text. Keep your responses precise, factual, and legally sound."
        )

        if is_counterparty:
            user_content = f"""
### CONTRACT CHUNK FOR REVIEW (OPPOSITE PARTY DRAFT):
\"\"\"{chunk_text}\"\"\"

### REVIEW GUIDELINES (OUR STANDARD POSITIONS):
\"\"\"{guidelines}\"\"\"

Analyze the contract chunk and return a JSON object containing:
1. `flagged_clauses`: A list of analysis items for the clauses/provisions in this chunk. Identify any clause that deviates from our standard positions, contains defects/omissions, or poses legal/commercial risk. Each item MUST follow this schema:
   - `clause_title`: The title/topic of the clause (e.g., "Limitation of Liability", "Termination for Convenience").
   - `counterparty_text`: The exact text snippet representing this clause in the opposite party's draft.
   - `deviation_summary`: A comprehensive, detailed analysis comparing their clause to our standard guidelines. Highlight all defects, risk deviations (e.g. one-sidedness, extreme liability exposure, missing mutual protections, unreasonable caps, unfavorable payment conditions), and the specific risks/consequences to us.
   - `risk_level`: "Low", "Medium", or "High" depending on severity.
   - `recommended_fallback_id`: null.
   - `recommended_fallback_text`: A suggested revision or protective fallback language to replace this clause.
"""
        else:
            user_content = f"""
### CONTRACT CHUNK FOR REVIEW (CURRENT INTERNAL DRAFT):
\"\"\"{chunk_text}\"\"\"

### REVIEW GUIDELINES (OUR STANDARD POSITIONS):
\"\"\"{guidelines}\"\"\"

Analyze the contract chunk and return a JSON object containing:
1. `flagged_clauses`: A list of analysis items for the clauses/provisions in this chunk. Identify any clause that deviates from our standard positions or poses risks. Each item MUST follow this schema:
   - `clause_title`: The title/topic of the clause.
   - `counterparty_text`: The exact text snippet representing this clause in the draft.
   - `deviation_summary`: A clear analysis of the risks/issues and how it aligns or deviates from our guidelines.
   - `risk_level`: "Low", "Medium", or "High" depending on severity.
   - `recommended_fallback_id`: null.
   - `recommended_fallback_text`: A suggested revision or improved wording to protect our interests.
"""

        user_content += """
You MUST respond ONLY with a valid JSON object in this exact structure:
{
  "flagged_clauses": [
    {
      "clause_title": "Clause Title",
      "counterparty_text": "Snippet",
      "deviation_summary": "Detailed analysis of risks/defects/comparisons",
      "risk_level": "High",
      "recommended_fallback_id": null,
      "recommended_fallback_text": "Suggested revision text"
    }
  ]
}
If no deviated/risky clauses are found in this chunk, return:
{
  "flagged_clauses": []
}
"""

        response = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            model=MODEL_NAME,
            temperature=temperature,
            response_format={"type": "json_object"}
        )

        try:
            parsed = json.loads(response.choices[0].message.content)
            return parsed.get("flagged_clauses", [])
        except Exception as e:
            text = response.choices[0].message.content
            print(f"[Reviewer Agent] Failed to parse JSON: {e}. Raw response: {text}")
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                try:
                    parsed_match = json.loads(match.group(0))
                    return parsed_match.get("flagged_clauses", [])
                except:
                    pass
            return []

    async def consolidate_reviews(
        self, flagged_clauses: List[Dict[str, Any]], is_counterparty: bool, contract_value: float = 0.0
    ) -> Dict[str, Any]:
        """
        Consolidates the flagged clauses from all chunks, resolves the overall risk level,
        and generates a cohesive, unified executive summary for the entire contract.
        """
        if not flagged_clauses:
            return {
                "flagged_clauses": [],
                "overall_risk": "Low",
                "summary": "No deviations or risks were identified in the contract draft. The document aligns with all standard guidelines."
            }

        formatted_clauses = json.dumps(flagged_clauses, indent=2)

        system_prompt = (
            "You are a Senior Managing Legal Partner. Your job is to review the list of contract deviations and risks "
            "identified by your associate across all contract sections, and synthesize a master review report. "
            "Your output must be structured, professional, and highlight the most critical defects/risks."
        )

        user_content = f"""
### ASSOCIATE'S FINDINGS:
{formatted_clauses}

### CONTRACT VALUE: ${contract_value:,.2f}
### DRAFT TYPE: {"Opposite/Counterparty Draft" if is_counterparty else "Internal Current Draft"}

Analyze these findings and return a consolidated JSON object containing:
1. `overall_risk`: Determine the final synthesized overall risk level for the contract: "Low", "Medium", or "High". 
   - A contract with any "High" risk flagged clauses or a contract value >= $100,000 with multiple Medium risks should generally be "High" risk.
2. `summary`: Generate a clear, high-level, professional executive summary. 
   - For Counterparty drafts: Detail the main defects, how they compare to our standard guidelines, the overall risk posture of this draft, and a summary of key fallback recommendations.
   - For Internal drafts: Summarize the open risks and general compliance with the clause library.

You MUST respond ONLY with a valid JSON object in this exact structure:
{{
  "overall_risk": "High",
  "summary": "Executive summary of contract review..."
}}
"""

        response = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            model=MODEL_NAME,
            temperature=0.0,
            response_format={"type": "json_object"}
        )

        try:
            parsed = json.loads(response.choices[0].message.content)
            overall_risk = parsed.get("overall_risk", "Low")
            summary = parsed.get("summary", "")
            return {
                "flagged_clauses": flagged_clauses,
                "overall_risk": overall_risk,
                "summary": summary
            }
        except Exception as e:
            text = response.choices[0].message.content
            print(f"[Consolidator] Failed to parse JSON: {e}. Raw response: {text}")
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                try:
                    parsed_match = json.loads(match.group(0))
                    return {
                        "flagged_clauses": flagged_clauses,
                        "overall_risk": parsed_match.get("overall_risk", "Low"),
                        "summary": parsed_match.get("summary", "")
                    }
                except:
                    pass
            
            has_high = any(fc.get("risk_level") == "High" for fc in flagged_clauses)
            has_med = any(fc.get("risk_level") == "Medium" for fc in flagged_clauses)
            fallback_risk = "High" if has_high else ("Medium" if has_med else "Low")
            return {
                "flagged_clauses": flagged_clauses,
                "overall_risk": fallback_risk,
                "summary": "Synthesized summary could not be parsed. Individual flagged clause details are available below."
            }
