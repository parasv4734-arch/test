import os
import asyncio
import uuid
import re
import json
from datetime import date, datetime
from typing import List, Dict, Any, Optional
from difflib import SequenceMatcher

import httpx
from bs4 import BeautifulSoup
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import core.config

from models.cause_list import CourtRegistry, CauseListSyncRun, DailyCauseListSync, SyncFailureAlert, FailureType, SyncRunStatus
from core.exceptions import CourtAPIError, FinalSyncFailure, ScrapeFallbackError


def get_failure_type(err: Exception) -> FailureType:
    err_str = str(err).lower()
    if isinstance(err, asyncio.TimeoutError) or "timeout" in err_str:
        return FailureType.APITimeout
    elif "captcha" in err_str or "forbidden" in err_str or "403" in err_str:
        return FailureType.CaptchaBlock
    elif "http" in err_str:
        return FailureType.HTTPError
    elif "json" in err_str or "format" in err_str or "parse" in err_str:
        return FailureType.ParseError
    else:
        return FailureType.Unknown


class CourtAPIService:
    def __init__(self):
        self.base_url = os.getenv("ECOURTS_BASE_URL", "https://api.ecourts.gov.in/pnrs")
        timeout_str = os.getenv("REQUEST_TIMEOUT_SECONDS", "30")
        try:
            self.timeout = float(timeout_str)
        except ValueError:
            self.timeout = 30.0

        retries_str = os.getenv("MAX_RETRIES", "3")
        try:
            self.max_retries = int(retries_str)
        except ValueError:
            self.max_retries = 3

        self._parsed_pdf_cache = {}

    async def fetch_cause_list(self, court_code: str, advocate_name: str, target_date: date, db: AsyncSession) -> List[Dict[str, Any]]:
        # Query CourtRegistry
        stmt = select(CourtRegistry).where(CourtRegistry.court_code == court_code)
        res = await db.execute(stmt)
        registry = res.scalar_one_or_none()
        if not registry:
            raise CourtAPIError(court_code, f"Court registry entry not found for code '{court_code}'")

        url = registry.api_endpoint_override or f"{self.base_url.rstrip('/')}/cause-list"

        params = {
            "state_code": registry.ecourts_state_code,
            "advocate_name": advocate_name,
            "date": target_date.strftime("%Y-%m-%d"),
            "api_key": os.getenv("ECOURTS_API_KEY", "")
        }
        if registry.ecourts_district_code:
            params["district_code"] = registry.ecourts_district_code

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.get(url, params=params)

                if response.status_code != 200:
                    raise CourtAPIError(court_code, f"HTTP Error {response.status_code}: {response.text}")

                try:
                    data = response.json()
                except ValueError as err:
                    raise CourtAPIError(court_code, f"Malformed JSON response: {str(err)}")

                if isinstance(data, list):
                    return data
                elif isinstance(data, dict):
                    listings = data.get("listings") or data.get("data") or data.get("results") or []
                    if not isinstance(listings, list):
                        raise CourtAPIError(court_code, "Unexpected JSON structure: listings key is not a list")
                    return listings
                else:
                    raise CourtAPIError(court_code, "API response is not a valid list or dictionary")

        except httpx.HTTPError as err:
            raise CourtAPIError(court_code, f"HTTP request failed: {str(err)}")

    async def fetch_with_retry(self, court_code: str, advocate_name: str, target_date: date, sync_run_id: uuid.UUID, db: AsyncSession) -> List[Dict[str, Any]]:
        attempt = 0
        last_error_detail = ""
        while attempt < self.max_retries:
            try:
                return await self.fetch_cause_list(court_code, advocate_name, target_date, db)
            except Exception as err:
                attempt += 1
                last_error_detail = str(err)
                failure_type = get_failure_type(err)

                # Create a SyncFailureAlert row with retry_count incremented
                alert = SyncFailureAlert(
                    id=uuid.uuid4(),
                    sync_run_id=sync_run_id,
                    court_code=court_code,
                    failure_type=failure_type,
                    error_detail=str(err),
                    retry_count=attempt,
                    resolved=False,
                    alerted_admin=False,
                    occurred_at=datetime.utcnow()
                )
                db.add(alert)
                await db.commit()

                if attempt < self.max_retries:
                    # Exponential backoff: 2^attempt seconds (2s, 4s, 8s)
                    await asyncio.sleep(2 ** attempt)
                else:
                    # All retries exhausted: log to CauseListSyncRun.error_log
                    sync_run = await db.get(CauseListSyncRun, sync_run_id)
                    if sync_run:
                        log_entry = {
                            "court_code": court_code,
                            "error": last_error_detail,
                            "timestamp": datetime.utcnow().isoformat()
                        }
                        if not sync_run.error_log:
                            sync_run.error_log = []
                        sync_run.error_log = list(sync_run.error_log) + [log_entry]
                        await db.commit()

                    raise FinalSyncFailure(court_code, attempt, last_error_detail)

        return []

    # ──────────────────────────────────────────────────────────────────────
    # INTERNAL HELPER: parse a raw PDF bytes into structured listings
    # ──────────────────────────────────────────────────────────────────────
    def _parse_pdf_bytes(self, pdf_bytes: bytes, court_code: str, list_type: str = "Main") -> List[Dict[str, Any]]:
        """
        Parse a Supreme Court of India cause-list PDF using pdfplumber word-position data.

        The PDF has 3 visible columns:
          Col A (left ~0-40%):   SNo + Case No.
          Col B (middle ~40-75%): Petitioner / Respondent
          Col C (right ~75-100%): Petitioner/Respondent Advocate

        We use word bounding boxes to reconstruct which column each word belongs to,
        then group rows by y-position to reassemble logical lines.
        """
        import io

        try:
            import pdfplumber
            HAS_PDFPLUMBER = True
        except ImportError:
            HAS_PDFPLUMBER = False

        try:
            import PyPDF2
            HAS_PYPDF2 = True
        except ImportError:
            HAS_PYPDF2 = False

        # ── Category patterns ──────────────────────────────────────────────────
        CAT_PATTERNS = [
            (r'\[BAIL\s+MATTERS\]', "Bail Matters"),
            (r'BAIL\s+MATTERS', "Bail Matters"),
            (r'\[FRESH[^\]]*CRIMINAL', "Fresh Criminal Matters"),
            (r'\[FRESH[^\]]*CIVIL', "Fresh Civil Matters"),
            (r'\[CRIMINAL\s+MATTERS\]', "Criminal Matters"),
            (r'\[CIVIL\s+MATTERS\]', "Civil Matters"),
            (r'REGULAR\s+HEARING', "Regular Hearing"),
            (r'MISCELLANEOUS\s+HEARING', "Miscellaneous"),
            (r'\[[^\]]*MATTERS\]', "Miscellaneous"),
        ]

        SKIP_RE = re.compile(
            r'SUPREME COURT OF INDIA|IT WILL BE APPRECIATED|ON RECORD DO NOT SEEK|'
            r'LISTED BEFORE ALL THE COURTS|PARTIAL COURT WORKING DAYS|'
            r'HON.BLE MR\.|^\(TIME\s*:|^NOTE\s*:-|^SNo\.?\s+Case No\.|'
            r'^Petitioner\s*/?.*Respondent|^Petitioner/Respondent\s+Advocate',
            re.IGNORECASE
        )
        SUFFIX_RE = re.compile(r'^(I{1,3}V?|V?I{0,3}|X{1,3}|L?X{0,3})([-\u2013][A-Z])?$', re.IGNORECASE)
        # SNo line: starts with 1-3 digits then space then a letter/bracket
        SNO_RE = re.compile(r'^(\d{1,3})\s+([A-Z(\[].*)', re.IGNORECASE)

        listings = []
        court_room = "N/A"
        presiding_judge = "N/A"
        judges = []
        current_category = "Miscellaneous"

        # ─────────────────────────────────────────────────────────────────────
        # PASS 1: pdfplumber word-position extraction (preferred)
        # ─────────────────────────────────────────────────────────────────────
        structured_lines = []  # list of {col_a, col_b, col_c, is_header, raw}

        if HAS_PDFPLUMBER:
            try:
                import pdfplumber
                with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
                    for page in pdf.pages:
                        pw = page.width  # full page width
                        # Column boundaries (fraction of page width)
                        # Col A: SNo + Case No    (0% – 45%)
                        # Col B: Petitioner/Resp  (45% – 78%)
                        # Col C: Advocate         (78% – 100%)
                        A_MAX = pw * 0.44
                        B_MAX = pw * 0.77

                        words = page.extract_words(x_tolerance=3, y_tolerance=3)
                        if not words:
                            continue

                        # Group words by rounded y-position (same line ≈ same y within 4pt)
                        from collections import defaultdict
                        y_groups: dict = defaultdict(list)
                        for w in words:
                            y_key = round(w['top'] / 4) * 4
                            y_groups[y_key].append(w)

                        for y_key in sorted(y_groups.keys()):
                            row_words = sorted(y_groups[y_key], key=lambda w: w['x0'])
                            col_a_words, col_b_words, col_c_words = [], [], []
                            for w in row_words:
                                mid_x = (w['x0'] + w['x1']) / 2
                                if mid_x <= A_MAX:
                                    col_a_words.append(w['text'])
                                elif mid_x <= B_MAX:
                                    col_b_words.append(w['text'])
                                else:
                                    col_c_words.append(w['text'])

                            col_a = " ".join(col_a_words).strip()
                            col_b = " ".join(col_b_words).strip()
                            col_c = " ".join(col_c_words).strip()
                            raw = " ".join([col_a, col_b, col_c]).strip()

                            structured_lines.append({
                                "col_a": col_a,
                                "col_b": col_b,
                                "col_c": col_c,
                                "raw": raw
                            })
            except Exception as e:
                structured_lines = []

        # ─────────────────────────────────────────────────────────────────────
        # PASS 1 fallback: plain text via PyPDF2 (simulate col_a=full, b/c empty)
        # ─────────────────────────────────────────────────────────────────────
        if not structured_lines:
            pdf_text = ""
            if HAS_PDFPLUMBER:
                try:
                    import pdfplumber
                    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
                        for page in pdf.pages:
                            t = page.extract_text()
                            if t:
                                pdf_text += t + "\n"
                except Exception:
                    pass
            if not pdf_text and HAS_PYPDF2:
                try:
                    import PyPDF2
                    reader = PyPDF2.PdfReader(io.BytesIO(pdf_bytes))
                    for page in reader.pages:
                        t = page.extract_text()
                        if t:
                            pdf_text += t + "\n"
                except Exception:
                    pass
            for raw_line in pdf_text.split("\n"):
                stripped = raw_line.strip()
                if stripped:
                    structured_lines.append({"col_a": stripped, "col_b": "", "col_c": "", "raw": stripped})

        if not structured_lines:
            return []

        # ─────────────────────────────────────────────────────────────────────
        # PASS 2: Extract court header metadata
        # ─────────────────────────────────────────────────────────────────────
        for sl in structured_lines:
            raw_upper = sl["raw"].upper()
            m = re.search(r'COURT\s*NO\.?\s*[:.]\s*(\d+)', raw_upper)
            if m:
                court_room = m.group(1)
            if "HON'BLE" in raw_upper or "HONBLE" in raw_upper:
                judges.append(re.sub(r'\s+', ' ', sl["raw"].strip()))
        if judges:
            presiding_judge = ", ".join(judges)

        # ─────────────────────────────────────────────────────────────────────
        # PASS 3: Parse case entries from structured lines
        # ─────────────────────────────────────────────────────────────────────
        current_case: Optional[Dict] = None
        state = None  # 'main', 'suffix_or_vs', 'after_versus'

        def flush():
            nonlocal current_case
            if current_case is not None:
                entry = self._finalize_case_entry(current_case, court_room, presiding_judge, list_type)
                if entry:
                    listings.append(entry)
            current_case = None

        for sl in structured_lines:
            col_a = sl["col_a"].strip()
            col_b = sl["col_b"].strip()
            col_c = sl["col_c"].strip()
            raw = sl["raw"].strip()
            raw_upper = raw.upper()
            col_a_upper = col_a.upper()

            # Skip header/footer noise
            if SKIP_RE.search(raw):
                continue
            if re.search(r'COURT\s*NO\.?\s*[:.]\s*\d+', raw_upper):
                continue
            if re.search(r'DAILY CAUSE LIST FOR DATED', raw_upper):
                continue

            # Detect category headers
            is_cat = False
            for pat, cat_name in CAT_PATTERNS:
                if re.search(pat, raw_upper):
                    current_category = cat_name
                    is_cat = True
                    break
            if is_cat:
                continue

            # Detect new case entry: col_a starts with SNo + case type
            sno_m = SNO_RE.match(col_a)
            if sno_m:
                flush()
                try:
                    sno = int(sno_m.group(1))
                except ValueError:
                    continue
                # col_a has: <sno> <case_type_part>
                # col_b has: petitioner name (may be empty if merged into col_a)
                # col_c has: advocate name
                case_part_in_a = sno_m.group(2).strip()
                current_case = {
                    "sno": sno,
                    "category": f"{list_type} - {current_category}",
                    "case_part": case_part_in_a,   # case type+number portion from col A
                    "case_suffix": "",
                    "petitioner_col": col_b,         # from col B (or will be extracted)
                    "advocate_col": col_c,            # from col C
                    "respondent_lines": [],
                    "ia_lines": [],
                    "fallback_full_line": raw,        # for fallback parsing
                }
                state = 'main'
                continue

            if current_case is None:
                continue

            raw_upper_stripped = raw_upper.strip()

            # Case-number suffix line (e.g. "II", "II-A", "III-B" alone in col_a)
            if state == 'main' and SUFFIX_RE.match(col_a_upper.strip()) and not col_b and not col_c:
                current_case["case_suffix"] = col_a.strip()
                continue

            # "Versus" line
            if raw_upper_stripped in ('VERSUS', 'V/S', 'VS', 'V.S.') or re.match(r'^VERSUS$', col_a_upper.strip()):
                state = 'after_versus'
                continue

            # IA / interlocutory app lines
            if re.match(r'^IA\s+No\.', col_a, re.IGNORECASE) or re.match(r'^FOR\s+ADMISSION', col_a, re.IGNORECASE):
                current_case["ia_lines"].append(raw)
                continue

            # After 'Versus' – accumulate respondent name
            if state == 'after_versus':
                if re.match(r'^IA\s+No\.', col_a, re.IGNORECASE) or re.match(r'^FOR\s+', col_a, re.IGNORECASE):
                    current_case["ia_lines"].append(raw)
                else:
                    current_case["respondent_lines"].append(raw)
                continue

            # Continuation of case number before 'Versus'
            if state == 'main':
                current_case["case_part"] += " " + col_a
                if col_b:
                    current_case["petitioner_col"] += " " + col_b
                if col_c:
                    current_case["advocate_col"] += " " + col_c


        flush()
        return listings


    def _finalize_case_entry(self, case_data: Dict[str, Any], court_room: str, presiding_judge: str, list_type: str = "Main") -> Optional[Dict[str, Any]]:
        """
        Convert a parsed case_data dict into a structured listing dict.

        New keys from column-position parser:
          case_part      - case type + number from col A (after stripping SNo)
          case_suffix    - roman-numeral bench division (e.g. 'II-A'), appended to case_part
          petitioner_col - petitioner name from col B (correct column)
          advocate_col   - advocate name from col C (correct column)
          respondent_lines - lines after 'Versus'
        """
        sno = case_data["sno"]
        case_suffix = case_data.get("case_suffix", "").strip()
        respondent_lines = case_data.get("respondent_lines", [])
        category = case_data.get("category", f"{list_type} - Miscellaneous")

        # ── Case number ───────────────────────────────────────────────────────
        case_part = case_data.get("case_part", "").strip()
        if not case_part:
            return None

        # Build the full case number: type+number + bench suffix
        raw_case_number = re.sub(r'\s+', ' ', case_part).strip()
        if case_suffix:
            raw_case_number = f"{raw_case_number} {case_suffix}"

        # ── Petitioner and Advocate from dedicated columns ────────────────────
        petitioner = re.sub(r'\s+', ' ', case_data.get("petitioner_col", "")).strip()
        petitioner_advocate = re.sub(r'\s+', ' ', case_data.get("advocate_col", "")).strip()

        # Fallback: if col B/C were empty (plain-text mode), extract from case_part
        if not petitioner and not petitioner_advocate:
            # case_part contains: "SLP(Crl) No. 11928/2026 PETITIONER NAME ADVOCATE"
            # or "Diary No. 9401-2026 PETITIONER NAME ADVOCATE"
            # Extract case number first, then split remainder
            case_no_patterns = [
                r'^([A-Z][A-Z.()\s]*?(?:Diary\s+)?No\.\s*[\d]+[/\-][\d]{4})',
                r'^([A-Z][A-Z.()/\s]*?No\.\s*[\d]+\.?[\d]*/[\d]{4})',
            ]
            remainder = case_part
            for pat in case_no_patterns:
                m = re.match(pat, case_part, re.IGNORECASE)
                if m:
                    raw_case_number = re.sub(r'\s+', ' ', m.group(1).strip())
                    if case_suffix:
                        raw_case_number += f" {case_suffix}"
                    remainder = case_part[m.end():].strip()
                    break

            # Now split remainder into petitioner + advocate by scanning right-to-left
            tokens = remainder.split()
            adv_tokens = []
            for tok in reversed(tokens):
                if re.match(r'^[A-Z][A-Z.\-@&]{1,}$', tok) or (tok.isupper() and not re.search(r'\d', tok) and len(tok) > 1):
                    adv_tokens.insert(0, tok)
                else:
                    break
            if adv_tokens and 1 <= len(adv_tokens) <= 4:
                petitioner_advocate = " ".join(adv_tokens)
                petitioner = " ".join(tokens[:len(tokens) - len(adv_tokens)]).strip()
            else:
                petitioner = remainder
                petitioner_advocate = ""

        # ── Respondent from accumulated lines ─────────────────────────────────
        resp_parts = []
        for rline in respondent_lines:
            if re.match(r'^IA\s+No\.', rline, re.IGNORECASE) or re.match(r'^FOR\s+(ADMISSION|HEARING)', rline, re.IGNORECASE):
                break
            resp_parts.append(rline.strip())
        respondent = re.sub(r'\s+', ' ', " ".join(resp_parts)).strip()

        return {

            "serial_number": sno,
            "court_room_number": court_room,
            "presiding_judge": presiding_judge,
            "item_number": str(sno),
            "case_category": category,
            "petitioner": petitioner,
            "respondent": respondent,
            "petitioner_advocate": petitioner_advocate,
            "raw_case_number": re.sub(r'\s+', ' ', raw_case_number).strip(),
        }

    def convert_pdf_to_md_pages(self, pdf_bytes: bytes) -> List[str]:
        import io
        from collections import defaultdict
        import logging

        logger = logging.getLogger("lexdocx.services.court_api")
        
        pages_md = []
        try:
            import pdfplumber
            with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
                for page_idx, page in enumerate(pdf.pages):
                    pw = page.width
                    A_MAX = pw * 0.30
                    B_MAX = pw * 0.70
                    
                    words = page.extract_words(x_tolerance=3, y_tolerance=3)
                    if not words:
                        continue
                        
                    y_groups = defaultdict(list)
                    for w in words:
                        y_key = round(w['top'] / 4) * 4
                        y_groups[y_key].append(w)
                        
                    page_lines = []
                    page_lines.append(f"# PAGE {page_idx + 1}")
                    page_lines.append("| Column A (Case Info) | Column B (Parties) | Column C (Advocates) |")
                    page_lines.append("| --- | --- | --- |")
                    
                    for y_key in sorted(y_groups.keys()):
                        row_words = sorted(y_groups[y_key], key=lambda w: w['x0'])
                        col_a_words, col_b_words, col_c_words = [], [], []
                        for w in row_words:
                            mid_x = (w['x0'] + w['x1']) / 2
                            if mid_x <= A_MAX:
                                col_a_words.append(w['text'])
                            elif mid_x <= B_MAX:
                                col_b_words.append(w['text'])
                            else:
                                col_c_words.append(w['text'])
                                
                        col_a = " ".join(col_a_words).strip().replace("|", "\\|")
                        col_b = " ".join(col_b_words).strip().replace("|", "\\|")
                        col_c = " ".join(col_c_words).strip().replace("|", "\\|")
                        
                        if col_a or col_b or col_c:
                            page_lines.append(f"| {col_a} | {col_b} | {col_c} |")
                            
                    pages_md.append("\n".join(page_lines))
        except Exception as e:
            logger.warning(f"pdfplumber convert_pdf_to_md_pages failed: {e}")
            try:
                import io
                import PyPDF2
                reader = PyPDF2.PdfReader(io.BytesIO(pdf_bytes))
                for page_idx, page in enumerate(reader.pages):
                    t = page.extract_text()
                    if t:
                        pages_md.append(f"# PAGE {page_idx + 1}\n{t}")
            except Exception as e2:
                logger.error(f"PyPDF2 fallback failed: {e2}")
                
        return pages_md

    async def _download_and_parse_sc(self, target_date: date, cache_file: str) -> List[Dict[str, Any]]:
        import logging
        import httpx
        import json
        import os
        import re
        from bs4 import BeautifulSoup
        
        logger = logging.getLogger("lexdocx.services.court_api")
        date_str_dmy = target_date.strftime("%d-%m-%Y")     # 20-06-2026
        date_str_dmy2 = target_date.strftime("%d.%m.%Y")    # 20.06.2026
        date_str_ymd = target_date.strftime("%Y-%m-%d")      # 2026-06-20
        date_compact = target_date.strftime("%d%m%Y")         # 20062026
        date_ymd_compact = target_date.strftime("%Y%m%d")     # 20260620

        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                          "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/120.0.0.0"
        }

        pdf_sources = {
            "Main": [
                f"https://api.sci.gov.in/jonew/cl/{date_str_ymd}/M_J_1.pdf",
                f"https://webapi.sci.gov.in/jonew/cl/{date_str_ymd}/M_J_1.pdf",
                f"https://www.sci.gov.in/pdf/causelist/{date_compact}_causelist.pdf",
                f"https://www.sci.gov.in/pdf/causelist/cl{date_compact}.pdf"
            ],
            "Supplementary": [
                f"https://api.sci.gov.in/jonew/cl/{date_str_ymd}/M_J_2.pdf",
                f"https://webapi.sci.gov.in/jonew/cl/{date_str_ymd}/M_J_2.pdf",
                f"https://www.sci.gov.in/pdf/causelist/cl2{date_compact}.pdf"
            ]
        }

        discovered_urls = []
        try:
            async with httpx.AsyncClient(timeout=self.timeout, verify=False, follow_redirects=True) as client:
                response = await client.get("https://www.sci.gov.in/cause-list/", headers=headers)
                if response.status_code == 200:
                    soup = BeautifulSoup(response.text, "html.parser")
                    for a_tag in soup.find_all("a", href=True):
                        href = a_tag["href"]
                        if (date_str_dmy in href or date_str_dmy2 in href or
                                date_compact in href or date_ymd_compact in href or
                                date_str_ymd in href):
                            if href.lower().endswith(".pdf"):
                                if not href.startswith("http"):
                                    href = "https://www.sci.gov.in" + href
                                discovered_urls.append(href)
        except Exception:
            pass

        for href in discovered_urls:
            if "M_J_2" in href or "_2.pdf" in href or "cl2" in href:
                pdf_sources["Supplementary"].insert(0, href)
            else:
                pdf_sources["Main"].insert(0, href)

        downloaded_pdfs = {}
        async with httpx.AsyncClient(timeout=self.timeout, verify=False, follow_redirects=True) as client:
            for list_type in ["Main", "Supplementary"]:
                for pdf_url in pdf_sources[list_type]:
                    try:
                        pdf_resp = await client.get(pdf_url, headers=headers)
                        if pdf_resp.status_code == 200 and len(pdf_resp.content) > 1024:
                            if pdf_resp.content[:4] == b'%PDF':
                                downloaded_pdfs[list_type] = pdf_resp.content
                                break
                    except Exception:
                        continue

        if not downloaded_pdfs:
            raise Exception(f"Failed to download any daily cause list PDFs for {target_date}")

        raw_listings = []
        for list_type, pdf_bytes in downloaded_pdfs.items():
            pages_md = self.convert_pdf_to_md_pages(pdf_bytes)
            logger.info(f"Successfully converted SC {list_type} PDF to {len(pages_md)} markdown pages.")
            
            current_court_room = "—"
            current_judges = "—"
            
            for page_idx, page_text in enumerate(pages_md):
                room_match = re.search(r"COURT\s+NO\.\s*:\s*(\w+)", page_text, re.IGNORECASE)
                if room_match:
                    current_court_room = room_match.group(1).strip()
                    
                judges_match = re.search(r"HON'BLE\s+(?:MR\.|MS\.)?\s*JUSTICE\s+([^\n|]+)", page_text, re.IGNORECASE)
                if judges_match:
                    judges_list = []
                    for line in page_text.split("\n"):
                        if "HON'BLE" in line.upper() and "JUSTICE" in line.upper():
                            m_j = re.search(r"HON'BLE\s+([^\n|]+)", line, re.IGNORECASE)
                            if m_j:
                                j_name = m_j.group(1).strip()
                                j_name = re.sub(r"\s+", " ", j_name)
                                j_name = re.sub(r"\(TIME.*$", "", j_name, flags=re.IGNORECASE).strip()
                                judges_list.append(j_name)
                    if judges_list:
                        current_judges = ", ".join(judges_list)
                        
                prompt = (
                    "Analyze the provided Supreme Court Cause List markdown page.\n"
                    "Extract all case listings as a JSON object with a 'listings' key containing an array.\n\n"
                    "For each listing, extract:\n"
                    "1. 'serial_number': integer\n"
                    "2. 'item_number': string\n"
                    "3. 'case_category': string\n"
                    "4. 'petitioner': string\n"
                    "5. 'respondent': string\n"
                    "6. 'petitioner_advocate': string\n"
                    "7. 'raw_case_number': string\n"
                    "8. 'ias': array of strings\n\n"
                    "Return ONLY valid JSON. Output ONLY valid JSON.\n"
                    f"Page Content:\n{page_text}"
                )
                
                try:
                    import groq
                    client = groq.AsyncGroq(api_key=os.environ.get("GROQ_API_KEY"))
                    response = await client.chat.completions.create(
                        model="llama-3.3-70b-versatile",
                        messages=[{"role": "system", "content": "You are a precise JSON extractor. Output ONLY valid JSON."}, {"role": "user", "content": prompt}],
                        temperature=0.0,
                        response_format={"type": "json_object"}
                    )
                    raw_json_str = response.choices[0].message.content
                    res_data = json.loads(raw_json_str)
                    page_listings = res_data.get("listings", [])
                    if isinstance(page_listings, list):
                        for lst in page_listings:
                            if not lst.get("court_room_number"): lst["court_room_number"] = current_court_room
                            if not lst.get("presiding_judge"): lst["presiding_judge"] = current_judges
                            raw_listings.append(lst)
                except Exception as e:
                    logger.error(f"Failed to parse page cause list: {e}")
                    continue
        return raw_listings

    async def _scrape_sc_cause_list(self, advocate_name: str, target_date: date, db: AsyncSession) -> List[Dict[str, Any]]:
        """
        Scrape the Supreme Court of India cause list for target_date.
        """
        import logging
        import json
        import os
        from difflib import SequenceMatcher
        from sqlalchemy import select
        
        logger = logging.getLogger("lexdocx.services.court_api")
        court_code = "SC"
        cache_key = (court_code, target_date)
        
        cache_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "cache")
        os.makedirs(cache_dir, exist_ok=True)
        cache_file = os.path.join(cache_dir, f"sc_parsed_{target_date.isoformat()}.json")

        raw_listings = []
        if cache_key in self._parsed_pdf_cache:
            raw_listings = self._parsed_pdf_cache[cache_key]
            logger.info(f"Retrieved {len(raw_listings)} Supreme Court listings from in-memory cache for {target_date}")
        elif os.path.exists(cache_file):
            try:
                with open(cache_file, "r", encoding="utf-8") as f:
                    raw_listings = json.load(f)
                self._parsed_pdf_cache[cache_key] = raw_listings
                logger.info(f"Retrieved {len(raw_listings)} Supreme Court listings from file cache for {target_date}")
            except Exception as e:
                logger.error(f"Failed to read file cache: {e}")
                raw_listings = []

        if not raw_listings:
            raw_listings = await self._download_and_parse_sc(target_date, cache_file)
            self._parsed_pdf_cache[cache_key] = raw_listings

        # Match listings to matters in database and active advocates
        from models.core import Matter
        stmt = select(Matter)
        res = await db.execute(stmt)
        matters = res.scalars().all()

        def normalize_case_number(case_num: str) -> str:
            if not case_num:
                return ""
            return re.sub(r'\s+', ' ', case_num.strip().upper())

        filtered_listings = []
        for lst in raw_listings:
            adv_name_lower = advocate_name.lower().strip()
            petitioner_lower = lst.get("petitioner", "").lower().strip()
            respondent_lower = lst.get("respondent", "").lower().strip()
            advocate_lower = lst.get("petitioner_advocate", "").lower().strip()
            
            # 1. Check advocate name match (fuzzy match or direct inclusion)
            pet_match = SequenceMatcher(None, petitioner_lower, adv_name_lower).ratio() >= 0.75
            res_match = SequenceMatcher(None, respondent_lower, adv_name_lower).ratio() >= 0.75
            adv_match = adv_name_lower in advocate_lower or (adv_name_lower and advocate_lower and SequenceMatcher(None, advocate_lower, adv_name_lower).ratio() >= 0.75)
            
            is_match = pet_match or res_match or adv_match
            
            # 2. Check if case number or party name matches any Matter in database
            if not is_match:
                for matter in matters:
                    matter_case = getattr(matter, "case_number", None) or getattr(matter, "caseNumber", None) or ""
                    normalized_matter_case = normalize_case_number(matter_case)
                    normalized_list_case = normalize_case_number(lst.get("raw_case_number", ""))
                    
                    if normalized_list_case and normalized_matter_case:
                        if normalized_list_case == normalized_matter_case or normalized_list_case in normalized_matter_case or normalized_matter_case in normalized_list_case:
                            is_match = True
                            break
                            
                    matter_title = getattr(matter, "title", None) or getattr(matter, "name", None) or ""
                    if petitioner_lower and matter_title:
                        if SequenceMatcher(None, petitioner_lower, matter_title.lower().strip()).ratio() >= 0.75:
                            is_match = True
                            break
            
            if is_match:
                # Format listing with any associated IAs in the category description
                ias = lst.get("ias", [])
                category = lst.get("case_category", "")
                if ias:
                    clean_ias = [ia.strip() for ia in ias if ia and ia.strip()]
                    if clean_ias:
                        category = f"{category} | IAs: " + ", ".join(clean_ias)
                
                # Create standard listing dict
                matched_dict = {
                    "serial_number": lst.get("serial_number", 0),
                    "court_room_number": lst.get("court_room_number", "—"),
                    "presiding_judge": lst.get("presiding_judge", "—"),
                    "item_number": lst.get("item_number", "—"),
                    "case_category": category,
                    "petitioner": lst.get("petitioner", "—"),
                    "respondent": lst.get("respondent", "—"),
                    "petitioner_advocate": lst.get("petitioner_advocate", "") or None,
                    "raw_case_number": lst.get("raw_case_number", "—"),
                }
                filtered_listings.append(matched_dict)

        return filtered_listings

    # ──────────────────────────────────────────────────────────────────────
    # DELHI HIGH COURT scraper
    # ──────────────────────────────────────────────────────────────────────
    async def _scrape_dhc_cause_list(self, advocate_name: str, target_date: date) -> List[Dict[str, Any]]:
        """
        Scrape the Delhi High Court cause list for target_date.

        Strategy:
        1. Fetch the DHC PDF cause list index page with a date filter:
           https://delhihighcourt.nic.in/web/cause-lists/cause-list?field_date_value_1=YYYY-MM-DD
        2. Parse the HTML table to find the main cause list PDF link for that date.
        3. Download the PDF.
        4. Parse the PDF and return structured listings.
        """
        court_code = "DHC"
        date_str_ymd = target_date.strftime("%Y-%m-%d")  # 2026-06-20
        date_str_dmy = target_date.strftime("%d-%m-%Y")  # 20-06-2026
        date_str_dmy2 = target_date.strftime("%d.%m.%Y") # 20.06.2026

        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                          "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Referer": "https://delhihighcourt.nic.in/web/cause-lists",
        }

        # Fetch the DHC cause list index filtered by date
        index_url = f"https://delhihighcourt.nic.in/web/cause-lists/cause-list?field_date_value_1={date_str_ymd}"

        try:
            async with httpx.AsyncClient(timeout=self.timeout, follow_redirects=True) as client:
                response = await client.get(index_url, headers=headers)
                if response.status_code != 200:
                    raise ScrapeFallbackError(
                        court_code,
                        f"HTTP {response.status_code} fetching DHC cause list index: {index_url}"
                    )
                html_content = response.text
        except httpx.HTTPError as err:
            raise ScrapeFallbackError(court_code, f"Failed to fetch DHC cause list index: {str(err)}")

        # Parse the table to find PDFs for the target date
        soup = BeautifulSoup(html_content, "html.parser")

        # DHC page has a table with columns: Sr. No. | Cause List | Date | View (PDF link)
        # We look for the "Cause List of Sitting of Benches" PDF (not supplementary, not pronouncement)
        pdf_urls = []
        table = soup.find("table")
        if table:
            rows = table.find_all("tr")
            for row in rows:
                cells = row.find_all(["td", "th"])
                if len(cells) < 3:
                    continue

                # The title cell (2nd column, index 1)
                title_text = cells[1].get_text(strip=True) if len(cells) > 1 else ""
                # The date cell (3rd column, index 2)
                date_text = cells[2].get_text(strip=True) if len(cells) > 2 else ""

                # Match date
                date_match = (date_str_dmy in date_text or date_str_dmy2 in date_text or
                              date_str_ymd in date_text)

                # Priority: "Cause List of Sitting of Benches for DD.MM.YYYY" (main list)
                # Exclude supplementary / pronouncement lists for initial fetch
                is_main_list = (
                    "cause list of sitting" in title_text.lower() and
                    "supplementary" not in title_text.lower() and
                    "pronouncement" not in title_text.lower()
                )

                if date_match:
                    # Find PDF links in this row
                    for a_tag in row.find_all("a", href=True):
                        href = a_tag["href"]
                        if href.lower().endswith(".pdf"):
                            if not href.startswith("http"):
                                href = "https://delhihighcourt.nic.in" + href
                            if is_main_list:
                                pdf_urls.insert(0, href)  # Prioritize main list
                            else:
                                pdf_urls.append(href)

        if not pdf_urls:
            # Also try direct predictable URL pattern used by DHC:
            # /files/YYYY-MM/cause-list/cause_list_for_DD.MM.YYYY.pdf
            year_month = target_date.strftime("%Y-%m")
            fallback_url = (
                f"https://delhihighcourt.nic.in/files/{year_month}/cause-list/"
                f"cause_list_for_{date_str_dmy2}.pdf"
            )
            pdf_urls.append(fallback_url)

        # Download the first working PDF
        pdf_bytes = None
        successful_url = None

        async with httpx.AsyncClient(timeout=self.timeout, follow_redirects=True) as client:
            for pdf_url in pdf_urls[:3]:  # Try at most 3 URLs to avoid excessive requests
                try:
                    pdf_resp = await client.get(pdf_url, headers=headers)
                    if pdf_resp.status_code == 200 and len(pdf_resp.content) > 1024:
                        if pdf_resp.content[:4] == b'%PDF':
                            pdf_bytes = pdf_resp.content
                            successful_url = pdf_url
                            break
                except Exception:
                    continue

        if not pdf_bytes:
            raise ScrapeFallbackError(
                court_code,
                f"Could not download Delhi High Court cause list PDF for {date_str_dmy}. "
                f"Tried URLs: {pdf_urls[:3]}. The cause list may not be published yet."
            )

        # Parse the PDF
        self._save_raw_markdown(pdf_bytes, court_code, target_date)
        listings = self._parse_pdf_bytes(pdf_bytes, court_code)
        if not listings:
            raise ScrapeFallbackError(
                court_code,
                f"Downloaded Delhi High Court cause list PDF for {date_str_dmy} from "
                f"{successful_url} but could not extract any case entries. "
                f"The PDF format may have changed."
            )

        return listings

    # ──────────────────────────────────────────────────────────────────────
    # SCRAPE FALLBACK DISPATCHER
    # ──────────────────────────────────────────────────────────────────────
    async def scrape_fallback(self, court_code: str, advocate_name: str, target_date: date, db: AsyncSession) -> List[Dict[str, Any]]:
        # Query CourtRegistry
        stmt = select(CourtRegistry).where(CourtRegistry.court_code == court_code)
        res = await db.execute(stmt)
        registry = res.scalar_one_or_none()
        if not registry:
            raise ScrapeFallbackError(court_code, f"Court registry entry not found for code '{court_code}'")

        # Route to court-specific scrapers
        if court_code == "SC":
            return await self._scrape_sc_cause_list(advocate_name, target_date, db)

        if court_code == "DHC":
            return await self._scrape_dhc_cause_list(advocate_name, target_date)

        # Generic HTML fallback for other courts
        if not registry.scrape_fallback_url:
            raise ScrapeFallbackError(court_code, f"No scrape fallback URL found for court '{court_code}'")

        url = registry.scrape_fallback_url

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.get(url)
                if response.status_code != 200:
                    raise ScrapeFallbackError(court_code, f"HTTP Error fetching fallback URL: {response.status_code}")
                html_content = response.text

            soup = BeautifulSoup(html_content, "html.parser")
            tables = soup.find_all("table")
            target_table = None
            sr_no_idx = -1
            case_no_idx = -1
            parties_idx = -1
            coram_idx = -1

            for table in tables:
                for tr in table.find_all("tr"):
                    cells = tr.find_all(["th", "td"])
                    texts = [c.get_text(strip=True) for c in cells]
                    lower_texts = [t.lower() for t in texts]

                    has_sr = any("sr" in lt and "no" in lt for lt in lower_texts)
                    has_case = any("case" in lt and "no" in lt for lt in lower_texts)
                    has_parties = any("parties" in lt for lt in lower_texts)
                    has_coram = any("coram" in lt for lt in lower_texts)

                    if has_sr and has_case and has_parties and has_coram:
                        target_table = table
                        for i, lt in enumerate(lower_texts):
                            if "sr" in lt and "no" in lt:
                                sr_no_idx = i
                            elif "case" in lt and "no" in lt:
                                case_no_idx = i
                            elif "parties" in lt:
                                parties_idx = i
                            elif "coram" in lt:
                                coram_idx = i
                        break
                if target_table:
                    break

            if not target_table:
                raise ScrapeFallbackError(court_code, "Could not locate the cause list table in fallback HTML")

            listings = []
            rows = target_table.find_all("tr")
            for row in rows:
                cells = row.find_all(["td", "th"])
                if not cells:
                    continue

                if len(cells) <= max(sr_no_idx, case_no_idx, parties_idx, coram_idx):
                    continue

                if cells[sr_no_idx].get_text(strip=True).lower() in ["sr. no", "sr.no", "sr no", "sr_no"]:
                    continue

                raw_sr_no = cells[sr_no_idx].get_text(strip=True)
                try:
                    serial_number = int(re.sub(r'\D', '', raw_sr_no))
                except ValueError:
                    continue

                raw_case = cells[case_no_idx].get_text(strip=True)
                parties_text = cells[parties_idx].get_text(strip=True)
                coram = cells[coram_idx].get_text(strip=True)

                parts = re.split(r'\s+(?:vs\.?|v/s|v\.?|versus)\s+', parties_text, flags=re.IGNORECASE)
                if len(parts) >= 2:
                    petitioner = parts[0].strip()
                    respondent = parts[1].strip()
                else:
                    petitioner = parties_text
                    respondent = ""

                pet_match = SequenceMatcher(None, petitioner.lower().strip(), advocate_name.lower().strip()).ratio()
                res_match = SequenceMatcher(None, respondent.lower().strip(), advocate_name.lower().strip()).ratio()

                if pet_match >= 0.7 or res_match >= 0.7:
                    listings.append({
                        "serial_number": serial_number,
                        "court_room_number": "N/A",
                        "presiding_judge": coram,
                        "item_number": "N/A",
                        "case_category": "N/A",
                        "petitioner": petitioner,
                        "respondent": respondent,
                        "raw_case_number": raw_case
                    })

            return listings

        except Exception as err:
            raise ScrapeFallbackError(court_code, f"Failed to parse fallback HTML: {str(err)}")

    async def run_sync_pipeline(self, run_id: uuid.UUID, target_date: date, db: Optional[AsyncSession] = None) -> None:
        if db is not None:
            await self._run_sync_with_db(run_id, target_date, db)
        else:
            from models.clm import async_session
            async with async_session() as new_db:
                await self._run_sync_with_db(run_id, target_date, new_db)

    async def _run_sync_with_db(self, run_id: uuid.UUID, target_date: date, db: AsyncSession) -> None:
        from services.case_matcher import CaseMatcherService
        from models.cause_list import FirmAdvocateRegistry

        # 1. Fetch the CauseListSyncRun
        stmt = select(CauseListSyncRun).where(CauseListSyncRun.id == run_id)
        res = await db.execute(stmt)
        sync_run = res.scalar_one_or_none()
        if not sync_run:
            return

        # 2. Get all supported courts
        stmt = select(CourtRegistry).where(CourtRegistry.is_supported == True)
        res = await db.execute(stmt)
        courts = res.scalars().all()
        court_map = {c.court_code: c for c in courts}

        # 3. Get all active advocates
        stmt = select(FirmAdvocateRegistry).where(FirmAdvocateRegistry.is_active == True)
        res = await db.execute(stmt)
        advocates = res.scalars().all()

        courts_attempted = set()
        courts_succeeded = set()
        courts_failed = set()

        # Delete existing DailyCauseListSync rows for this target_date to avoid duplicates on manual re-sync
        from models.cause_list import DailyCauseListSync
        from sqlalchemy import delete
        await db.execute(delete(DailyCauseListSync).where(DailyCauseListSync.sync_date == target_date))
        await db.flush()

        total_listings_fetched = 0
        total_matches_found = 0

        # 4. Iterate over active advocates
        for advocate in advocates:
            for court_code in advocate.court_complexes:
                if court_code not in court_map:
                    continue  # Skip unsupported courts

                courts_attempted.add(court_code)

                # Try API fetch with retry (or PDF scraper for SC)
                try:
                    if court_code == "SC":
                        raw_listings = await self.scrape_fallback(
                            court_code, advocate.full_legal_name, target_date, db
                        )
                    else:
                        raw_listings = await self.fetch_with_retry(
                            court_code, advocate.full_legal_name, target_date, run_id, db
                        )
                        self.save_api_listings_as_markdown(raw_listings, court_code, target_date)
                    courts_succeeded.add(court_code)
                except Exception as err:
                    if court_code != "SC" and isinstance(err, FinalSyncFailure):
                        # API failed completely, try HTML scrape fallback (only for non-SC)
                        try:
                            raw_listings = await self.scrape_fallback(
                                court_code, advocate.full_legal_name, target_date, db
                            )
                            courts_succeeded.add(court_code)
                        except Exception as scrape_err:
                            courts_failed.add(court_code)
                            # Log scrape failure
                            log_entry = {
                                "court_code": court_code,
                                "error": f"Scrape fallback failed: {str(scrape_err)}",
                                "timestamp": datetime.utcnow().isoformat()
                            }
                            if not sync_run.error_log:
                                sync_run.error_log = []
                            sync_run.error_log = list(sync_run.error_log) + [log_entry]
                            await db.commit()
                            continue
                    else:
                        courts_failed.add(court_code)
                        # Log failure for SC or general failure
                        log_entry = {
                            "court_code": court_code,
                            "error": f"Sync failed: {str(err)}",
                            "timestamp": datetime.utcnow().isoformat()
                        }
                        if not sync_run.error_log:
                            sync_run.error_log = []
                        sync_run.error_log = list(sync_run.error_log) + [log_entry]
                        await db.commit()
                        continue

                # 5. Process fetched listings
                for raw in raw_listings:
                    total_listings_fetched += 1

                    # Parse listing
                    listing = self.parse_raw_listing(
                        raw, court_code, advocate.id, run_id, target_date
                    )
                    db.add(listing)
                    await db.flush()  # populate listing.id

                    # Match listing to Matter
                    matter, confidence = await CaseMatcherService.match_listing_to_matter(listing, db)
                    if matter:
                        total_matches_found += 1
                        # Update next hearing date and create/update calendar event
                        await CaseMatcherService.update_matter_hearing_date(
                            matter, target_date, db, listing
                        )

        # 6. Update CauseListSyncRun
        sync_run.courts_attempted = list(courts_attempted)
        sync_run.courts_succeeded = list(courts_succeeded)
        sync_run.courts_failed = list(courts_failed)
        sync_run.total_listings_fetched = total_listings_fetched
        sync_run.total_matches_found = total_matches_found

        # Determine final status
        if len(courts_attempted) == 0:
            sync_run.status = SyncRunStatus.Completed
        elif len(courts_failed) == 0:
            sync_run.status = SyncRunStatus.Completed
        elif len(courts_succeeded) > 0:
            sync_run.status = SyncRunStatus.PartialFailure
        else:
            sync_run.status = SyncRunStatus.Failed

        sync_run.completed_at = datetime.utcnow()

        # Mock email dispatch
        sync_run.email_dispatched = True
        sync_run.email_dispatched_at = datetime.utcnow()

        await db.commit()

    def _save_raw_markdown(self, pdf_bytes: bytes, court_code: str, target_date: date):
        import io
        import os
        
        pdf_text = ""
        try:
            import pdfplumber
            with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
                for idx, page in enumerate(pdf.pages):
                    t = page.extract_text()
                    if t:
                        pdf_text += f"\n\n--- PAGE {idx+1} ---\n\n" + t
        except Exception:
            pdf_text = ""
            
        if not pdf_text:
            try:
                import PyPDF2
                reader = PyPDF2.PdfReader(io.BytesIO(pdf_bytes))
                for idx, page in enumerate(reader.pages):
                    t = page.extract_text()
                    if t:
                        pdf_text += f"\n\n--- PAGE {idx+1} ---\n\n" + t
            except Exception:
                pass
                
        if pdf_text.strip():
            month_str = target_date.strftime("%Y-%m")
            date_str = target_date.strftime("%Y-%m-%d")
            base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            dir_path = os.path.join(base_dir, "data", "cause_lists", month_str)
            os.makedirs(dir_path, exist_ok=True)
            file_path = os.path.join(dir_path, f"{date_str}_{court_code}.md")
            
            md_content = f"# {court_code} Cause List\n**Date:** {date_str}\n\n{pdf_text}"
            with open(file_path, "w", encoding="utf-8") as f:
                f.write(md_content)

    def save_api_listings_as_markdown(self, listings: List[Dict[str, Any]], court_code: str, target_date: date):
        import os
        if not listings:
            return
            
        month_str = target_date.strftime("%Y-%m")
        date_str = target_date.strftime("%Y-%m-%d")
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        dir_path = os.path.join(base_dir, "data", "cause_lists", month_str)
        os.makedirs(dir_path, exist_ok=True)
        file_path = os.path.join(dir_path, f"{date_str}_{court_code}.md")
        
        # Format listings as a markdown table
        md_lines = [
            f"# {court_code} Cause List (API Sync)",
            f"**Date:** {date_str}",
            "",
            "| Item No | Court Room | Presiding Judge | Case Number | Petitioner vs Respondent |",
            "| --- | --- | --- | --- | --- |"
        ]
        
        for item in listings:
            item_no = item.get("item_number") or item.get("serial_number") or "—"
            court_room = item.get("court_room_number") or "—"
            judge = item.get("presiding_judge") or "—"
            case_no = item.get("raw_case_number") or "—"
            petitioner = item.get("petitioner") or "—"
            respondent = item.get("respondent") or "—"
            md_lines.append(f"| {item_no} | {court_room} | {judge} | {case_no} | {petitioner} vs {respondent} |")
            
        md_content = "\n".join(md_lines)
        with open(file_path, "w", encoding="utf-8") as f:
            f.write(md_content)

    def parse_raw_listing(self, raw: dict, court_code: str, advocate_id: uuid.UUID, sync_run_id: uuid.UUID, sync_date: date) -> DailyCauseListSync:
        def normalize_case_number(case_num: str) -> str:
            if not case_num:
                return ""
            return re.sub(r'\s+', ' ', case_num.strip().upper())

        listing = DailyCauseListSync(
            id=uuid.uuid4(),
            sync_date=sync_date,
            advocate_id=advocate_id,
            court_code=court_code,
            serial_number=int(raw.get("serial_number", 0)) if raw.get("serial_number") else None,
            court_room_number=str(raw.get("court_room_number", "")),
            presiding_judge=str(raw.get("presiding_judge", "")),
            item_number=str(raw.get("item_number", "")),
            case_category=str(raw.get("case_category", "")),
            petitioner=str(raw.get("petitioner", "")),
            respondent=str(raw.get("respondent", "")),
            petitioner_advocate=str(raw.get("petitioner_advocate", "")) if raw.get("petitioner_advocate") else None,
            raw_case_number=normalize_case_number(raw.get("raw_case_number", "")),
            sync_run_id=sync_run_id
        )
        return listing
