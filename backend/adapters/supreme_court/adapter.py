import os
import asyncio
from datetime import date
from typing import List

from adapters.base_adapter import BaseCourtAdapter

class SupremeCourtAdapter(BaseCourtAdapter):
    
    async def login(self) -> bool:
        return True  # no login required
    
    async def download_cause_list(self, target_date: date) -> List[str]:
        await self.setup()
        files = []
        try:
            # Navigate to SC cause list
            await self.page.goto(
                "https://main.sci.gov.in/causelist", 
                wait_until="networkidle"
            )
            await asyncio.sleep(self.rate_limit)
            
            # Select date
            date_str = target_date.strftime("%d/%m/%Y")
            date_input = await self.page.query_selector(
                "input[type='date'], #datepicker, [name*='date']"
            )
            if date_input:
                await date_input.fill(date_str)
            
            # Click search/submit
            submit = await self.page.query_selector(
                "button[type='submit'], input[type='submit'], [value='Submit'], [value='Search']"
            )
            if submit:
                await submit.click()
                await self.page.wait_for_load_state("networkidle")
            
            # Find PDF download links
            links = await self.page.query_selector_all(
                "a[href*='.pdf'], a[href*='download'], a[href*='causelist']"
            )
            
            dest = f"/media/court_files/SC/{target_date.isoformat()}"
            os.makedirs(dest, exist_ok=True)
            
            for link in links:
                href = await link.get_attribute("href")
                if href and (".pdf" in href.lower() or "download" in href.lower()):
                    full_url = href if href.startswith("http") else f"https://main.sci.gov.in{href}"
                    dl = await self.download_file(full_url, dest, "SC", "CauseList")
                    if dl:
                        files.append(dl.file_path)
            
            return files
        finally:
            await self.teardown()
    
    async def search_case(self, case_number: str) -> dict:
        await self.setup()
        try:
            await self.page.goto("https://sci.gov.in/case-status")
            # Fill case number field and submit
            await self.page.fill("#case_no, [name='case_no']", case_number)
            await self.page.click("button[type='submit']")
            await self.page.wait_for_load_state("networkidle")
            # Parse result
            content = await self.page.content()
            return {"raw_html": content, "case_number": case_number}
        finally:
            await self.teardown()
    
    async def download_orders(self, case_number: str, from_date: date) -> List[str]:
        return []  # SC orders via separate mechanism
