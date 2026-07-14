import re
import logging
from typing import List, Dict, Any

logger = logging.getLogger("lexdocx.pipeline.layout_analyzer")

class LayoutAnalyzer:
    
    def analyze_cause_list_structure(self, text: str) -> List[Dict[str, Any]]:
        """
        Regex and pattern-based structural layout analyzer to extract cases from cause lists.
        """
        logger.info("Analyzing cause list layout structure...")
        
        # Split text into sections or blocks
        # We can split by [LISTING_START] which we inserted in normalizer, or fallback to double newlines
        if "[LISTING_START]" in text:
            blocks = text.split("[LISTING_START]")
        else:
            blocks = text.split("\n\n")

        results = []
        
        # Track current header context
        current_court = "Unknown"
        current_bench = "Unknown"
        current_judge = "Unknown"

        # Regexes for headers
        court_num_re = re.compile(r'(?i)(?:COURT|COURT\s*NO\.?|COURTROOM)\s*[:\-]?\s*(\d+)')
        bench_re = re.compile(r'(?i)(?:BENCH|CORAM|BEFORE)\s*[:\-]?\s*(.+?)(?:\n|$)')
        judge_re = re.compile(r'(?i)(?:JUSTICE|HON\'?BLE|MR\.? JUSTICE)\s+(.+?)(?:\n|$)')

        # Regexes for items
        item_re = re.compile(r'(?i)(?:ITEM|SR\.?\s*NO\.?|S\.?\s*NO\.?)\s*[:\-]?\s*(\d+)')
        
        # Case Number pattern (including normalized case types from our normalizer)
        case_no_re = re.compile(r'(?i)\b((?:WP\(C\)|ARB\.P\.|CS|CRL\.A\.|[A-Z]{2,}\.?)\s*(?:NO\.?)?\s*\d+/\d{4})')
        
        # Parties pattern
        parties_re = re.compile(r'(?i)(.+?)\s+(?:VS|VERSUS|V\.?|V/S)\s+(.+?)(?:\[PARTY_ROW\]|(?:\n|$))')
        
        # Date patterns
        date_re = re.compile(r'(\d{1,2}[/\-\.]\d{1,2}[/\-\.]\d{2,4})|(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d{4})', re.I)

        for block in blocks:
            block_clean = block.strip()
            if not block_clean:
                continue

            # Update headers context if we detect them
            court_match = court_num_re.search(block_clean)
            if court_match:
                current_court = court_match.group(1)
            
            bench_match = bench_re.search(block_clean)
            if bench_match:
                current_bench = bench_match.group(1).strip()
            
            judge_match = judge_re.search(block_clean)
            if judge_match:
                current_judge = judge_match.group(1).strip()

            # Check if this block looks like a case item
            item_match = item_re.search(block_clean)
            case_match = case_no_re.search(block_clean)
            
            # If we don't have an item number or case number, skip (not a case row)
            if not item_match and not case_match:
                continue

            item_number = int(item_match.group(1)) if item_match else None
            case_number = case_match.group(1).strip() if case_match else None
            
            # Determine case_type from case number
            case_type = None
            if case_number:
                parts = re.split(r'\s+|\.|\/', case_number)
                if parts:
                    case_type = parts[0].upper()

            # Extract parties
            petitioner = None
            respondent = None
            parties_match = parties_re.search(block_clean)
            if parties_match:
                petitioner = parties_match.group(1).strip()
                respondent = parties_match.group(2).strip()
                # Clean up any leftover tags
                petitioner = petitioner.replace("[PARTY_ROW]", "").strip()
                respondent = respondent.replace("[PARTY_ROW]", "").strip()

            # Extract next date
            next_date = None
            date_match = date_re.search(block_clean)
            if date_match:
                next_date = date_match.group(0).strip()

            # Extract advocates (rough extraction: look for lines ending in Adv/Advocate/Ld. counsel)
            advocates = []
            for line in block_clean.split("\n"):
                if "adv" in line.lower() or "counsel" in line.lower() or "petitioner" in line.lower() or "respondent" in line.lower():
                    # clean and add
                    clean_line = re.sub(r'(?i)(?:for\s+)?(?:petitioner|respondent|advocate|counsel|mr\.?|ms\.?|sh\.?)\s*', '', line).strip()
                    if clean_line and len(clean_line) > 3 and len(clean_line) < 100:
                        advocates.append(clean_line)

            # Stage / Purpose (Directions, Admission, Final Hearing)
            stage = None
            purpose = None
            stages = ["admission", "final hearing", "directions", "orders", "for hearing", "compliance", "stay"]
            for s in stages:
                if s in block_clean.lower():
                    stage = s.title()
                    break

            results.append({
                "court_number": current_court,
                "judge": current_judge,
                "bench": current_bench,
                "item_number": item_number,
                "case_number": case_number,
                "case_type": case_type,
                "petitioner": petitioner,
                "respondent": respondent,
                "advocates": advocates,
                "next_date": next_date,
                "stage": stage,
                "purpose": purpose,
                "raw_text": block_clean
            })

        return results
