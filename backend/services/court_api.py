import os
import asyncio
import uuid
import re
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
    def _parse_pdf_bytes(self, pdf_bytes: bytes, court_code: str) -> List[Dict[str, Any]]:
        """
        Parse a court cause-list PDF and extract case listings.
        Returns a list of dicts with keys matching DailyCauseListSync fields.
        Never returns hallucinated/default data – only what is actually found.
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

        pdf_text = ""

        # Prefer pdfplumber for better text extraction
        if HAS_PDFPLUMBER:
            try:
                import pdfplumber
                with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
                    for page in pdf.pages:
                        t = page.extract_text()
                        if t:
                            pdf_text += t + "\n"
            except Exception:
                pdf_text = ""

        # Fallback to PyPDF2
        if not pdf_text and HAS_PYPDF2:
            try:
                import PyPDF2
                reader = PyPDF2.PdfReader(io.BytesIO(pdf_bytes))
                for page in reader.pages:
                    t = page.extract_text()
                    if t:
                        pdf_text += t + "\n"
            except Exception:
                pdf_text = ""

        if not pdf_text.strip():
            return []

        listings = []
        lines = [l for l in pdf_text.split("\n") if l.strip()]

        # Detect court room / bench number
        court_room = "N/A"
        presiding_judge = "N/A"
        judges = []

        for line in lines:
            line_upper = line.strip().upper()
            # Court number patterns like "COURT NO.: 1", "COURT NO. 1", "BENCH - 1"
            m = re.search(r'COURT\s*NO\.?\s*[:.\s]\s*(\d+)', line_upper)
            if m:
                court_room = m.group(1)
            m2 = re.search(r'BENCH\s*[-:]\s*(\d+)', line_upper)
            if m2 and court_room == "N/A":
                court_room = m2.group(1)
            if "HON'BLE" in line_upper or "HONBLE" in line_upper:
                clean = re.sub(r'\s+', ' ', line.strip())
                judges.append(clean)

        if judges:
            presiding_judge = ", ".join(judges)

        # Parse case entries
        # Pattern: a line starting with a serial number (1 or more digits) followed by case information
        # Common patterns:
        #   "1  WP(C) 1234/2024  STATE v UNION OF INDIA"
        #   "1. WRIT PETITION (CIVIL) NO. 123/2024"
        i = 0
        current_case: Optional[Dict[str, Any]] = None

        while i < len(lines):
            line = lines[i].strip()

            # Detect a new serial-number line
            # Matches: "1", "1.", "1 WP...", "1. WP..." at beginning of line
            sno_match = re.match(r'^(\d+)\.?\s+(.*)$', line)
            if sno_match:
                sno_str = sno_match.group(1)
                rest = sno_match.group(2).strip()

                try:
                    sno = int(sno_str)
                except ValueError:
                    i += 1
                    continue

                # Save previous case
                if current_case is not None:
                    listings.append(self._finalize_case_entry(current_case, court_room, presiding_judge))

                current_case = {
                    "sno": sno,
                    "lines": [rest] if rest else []
                }
            elif current_case is not None:
                # Continuation of current case
                # Stop accumulating if we hit a page header / footer signal
                if any(kw in line.upper() for kw in ["SUPREME COURT OF INDIA", "HIGH COURT OF DELHI",
                                                        "CAUSE LIST", "PAGE NO", "DATE:", "BENCH:"]):
                    # This is likely a header/footer line, skip
                    i += 1
                    continue
                current_case["lines"].append(line)
            i += 1

        # Don't forget the last case
        if current_case is not None:
            listings.append(self._finalize_case_entry(current_case, court_room, presiding_judge))

        return listings

    def _finalize_case_entry(self, case_data: Dict[str, Any], court_room: str, presiding_judge: str) -> Dict[str, Any]:
        """
        Convert accumulated raw lines for a case entry into a structured dict.
        Splits into case number, petitioner, respondent.
        """
        sno = case_data["sno"]
        all_lines = case_data["lines"]

        if not all_lines:
            return {
                "serial_number": sno,
                "court_room_number": court_room,
                "presiding_judge": presiding_judge,
                "item_number": str(sno),
                "case_category": "N/A",
                "petitioner": "",
                "respondent": "",
                "raw_case_number": ""
            }

        full_text = " ".join(all_lines)

        # Try to find the case number – typical patterns:
        # "W.P.(C) No. 1234/2024", "SLP(C) No. 5678/2025", "CRL.A. 123/2020"
        case_no_match = re.search(
            r'([A-Z][A-Z.()\s]*?(?:No|NO|no)\.?\s*\d+\s*/\s*\d{4})',
            full_text
        )
        if case_no_match:
            raw_case_number = re.sub(r'\s+', ' ', case_no_match.group(1).strip())
            # Determine case category (type before "No.")
            case_category_match = re.match(r'^([A-Z][A-Z.()\s]*?)(?:\s+No\.?|\s*$)', raw_case_number)
            case_category = case_category_match.group(1).strip() if case_category_match else "Others"
        else:
            # Fallback: first line is case number
            raw_case_number = re.sub(r'\s+', ' ', all_lines[0].strip())
            case_category = "Others"

        # Find "versus" / "v/s" / "vs" to split petitioner and respondent
        versus_pattern = re.split(r'\s+(?:VERSUS|V/S|VS\.?|V\.)\s+', full_text, maxsplit=1, flags=re.IGNORECASE)
        if len(versus_pattern) >= 2:
            before_vs = versus_pattern[0].strip()
            after_vs = versus_pattern[1].strip()
            # Petitioner is typically the last part before "vs" (after the case number)
            if raw_case_number in before_vs:
                petitioner = before_vs[len(raw_case_number):].strip()
            else:
                petitioner = before_vs
            # Respondent is the first entity after "vs" (stop at brackets/annotations)
            respondent_match = re.match(r'^([^{(\[]+)', after_vs)
            respondent = respondent_match.group(1).strip() if respondent_match else after_vs
        else:
            petitioner = ""
            respondent = ""

        # Clean up whitespace
        petitioner = re.sub(r'\s+', ' ', petitioner).strip()
        respondent = re.sub(r'\s+', ' ', respondent).strip()
        raw_case_number = re.sub(r'\s+', ' ', raw_case_number).strip()

        return {
            "serial_number": sno,
            "court_room_number": court_room,
            "presiding_judge": presiding_judge,
            "item_number": str(sno),
            "case_category": case_category,
            "petitioner": petitioner,
            "respondent": respondent,
            "raw_case_number": raw_case_number
        }

    # ──────────────────────────────────────────────────────────────────────
    # SUPREME COURT OF INDIA scraper
    # ──────────────────────────────────────────────────────────────────────
    async def _scrape_sc_cause_list(self, advocate_name: str, target_date: date) -> List[Dict[str, Any]]:
        """
        Scrape the Supreme Court of India cause list for target_date.

        Strategy:
        1. Fetch https://www.sci.gov.in/cause-list/ and look for any links to cause-list PDF
           files matching today's date.
        2. Try predictable PDF URL patterns used by SCI.
        3. Download and parse the PDF.
        4. Return only entries that actually match the advocate_name (or return all if
           advocate_name filtering is not reliable from PDF).
        """
        court_code = "SC"
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                          "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }

        date_str_dmy = target_date.strftime("%d-%m-%Y")     # 20-06-2026
        date_str_dmy2 = target_date.strftime("%d.%m.%Y")    # 20.06.2026
        date_str_ymd = target_date.strftime("%Y-%m-%d")      # 2026-06-20

        # SCI typically serves PDFs at URLs like:
        #   https://www.sci.gov.in/pdf/causelist/20062026_causelist.pdf
        #   https://www.sci.gov.in/pdf/causelist/cl20062026.pdf
        #   https://sci.gov.in/uploads/cause_list/...
        date_compact = target_date.strftime("%d%m%Y")         # 20062026
        date_ymd_compact = target_date.strftime("%Y%m%d")     # 20260620

        # Predictable URL patterns to try (SCI has used multiple patterns over the years)
        candidate_pdf_urls = [
            f"https://www.sci.gov.in/pdf/causelist/{date_compact}_causelist.pdf",
            f"https://www.sci.gov.in/pdf/causelist/cl{date_compact}.pdf",
            f"https://www.sci.gov.in/pdf/causelist/{date_ymd_compact}.pdf",
            f"https://sci.gov.in/uploads/cause_list/cl_{date_str_dmy}.pdf",
            f"https://sci.gov.in/uploads/cause_list/{date_compact}.pdf",
            f"https://www.sci.gov.in/cause-list-pdfs/{date_compact}.pdf",
        ]

        pdf_bytes = None

        # First, try to scrape the SCI cause list index page for the actual PDF URL
        try:
            async with httpx.AsyncClient(timeout=self.timeout, verify=False, follow_redirects=True) as client:
                response = await client.get("https://www.sci.gov.in/cause-list/", headers=headers)
                if response.status_code == 200:
                    soup = BeautifulSoup(response.text, "html.parser")
                    # Look for any link containing the date in various formats
                    for a_tag in soup.find_all("a", href=True):
                        href = a_tag["href"]
                        if (date_str_dmy in href or date_str_dmy2 in href or
                                date_compact in href or date_ymd_compact in href):
                            if href.lower().endswith(".pdf"):
                                if not href.startswith("http"):
                                    href = "https://www.sci.gov.in" + href
                                candidate_pdf_urls.insert(0, href)  # Prioritize discovered URL
        except Exception:
            # If the index page fetch fails, we fall through to try candidate URLs
            pass

        # Try each candidate PDF URL
        async with httpx.AsyncClient(timeout=self.timeout, verify=False, follow_redirects=True) as client:
            for pdf_url in candidate_pdf_urls:
                try:
                    pdf_resp = await client.get(pdf_url, headers=headers)
                    if pdf_resp.status_code == 200 and len(pdf_resp.content) > 1024:
                        # Validate it's a PDF (check magic bytes)
                        if pdf_resp.content[:4] == b'%PDF':
                            pdf_bytes = pdf_resp.content
                            break
                except Exception:
                    continue

        if not pdf_bytes:
            raise ScrapeFallbackError(
                court_code,
                f"Could not download Supreme Court cause list PDF for {date_str_dmy}. "
                f"Tried {len(candidate_pdf_urls)} URL patterns. The cause list may not be "
                f"published yet or the URL format has changed."
            )

        # Parse the PDF
        listings = self._parse_pdf_bytes(pdf_bytes, court_code)
        if not listings:
            raise ScrapeFallbackError(
                court_code,
                f"Downloaded Supreme Court cause list PDF for {date_str_dmy} but could not "
                f"extract any case entries. The PDF format may have changed."
            )

        return listings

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
            return await self._scrape_sc_cause_list(advocate_name, target_date)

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
        except httpx.HTTPError as err:
            raise ScrapeFallbackError(court_code, f"HTTP request to fallback URL failed: {str(err)}")

        try:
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
            if isinstance(err, ScrapeFallbackError):
                raise err
            raise ScrapeFallbackError(court_code, f"Failed to parse fallback HTML: {str(err)}")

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
            serial_number=int(raw.get("serial_number", 0)),
            court_room_number=str(raw.get("court_room_number", "")),
            presiding_judge=str(raw.get("presiding_judge", "")),
            item_number=str(raw.get("item_number", "")),
            case_category=str(raw.get("case_category", "")),
            petitioner=str(raw.get("petitioner", "")),
            respondent=str(raw.get("respondent", "")),
            raw_case_number=normalize_case_number(raw.get("raw_case_number", "")),
            sync_run_id=sync_run_id
        )
        return listing

    async def run_sync_pipeline(self, run_id: uuid.UUID, target_date: date) -> None:
        from models.clm import async_session
        from services.case_matcher import CaseMatcherService
        from models.cause_list import FirmAdvocateRegistry

        async with async_session() as db:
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

            total_listings_fetched = 0
            total_matches_found = 0

            # 4. Iterate over active advocates
            for advocate in advocates:
                for court_code in advocate.court_complexes:
                    if court_code not in court_map:
                        continue  # Skip unsupported courts

                    courts_attempted.add(court_code)

                    # Try API fetch with retry
                    try:
                        raw_listings = await self.fetch_with_retry(
                            court_code, advocate.full_legal_name, target_date, run_id, db
                        )
                        courts_succeeded.add(court_code)
                    except FinalSyncFailure as err:
                        # API failed completely, try HTML scrape fallback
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
                    except Exception as general_err:
                        courts_failed.add(court_code)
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
