import os
import asyncio
from datetime import date
from typing import List

from adapters.base_adapter import BaseCourtAdapter

class DelhiHCAdapter(BaseCourtAdapter):
    
    async def login(self) -> bool:
        return True
    
    async def download_cause_list(self, target_date: date) -> List[str]:
        await self.setup()
        files = []
        try:
            await self.page.goto(
                "https://delhihighcourt.nic.in/causeList.asp",
                wait_until="networkidle"
            )
            await asyncio.sleep(self.rate_limit)
            
            # Select bench from dropdown
            bench_select = await self.page.query_selector("select[name*='bench']")
            if bench_select:
                options = await self.page.query_selector_all("select[name*='bench'] option")
                for option in options:
                    value = await option.get_attribute("value")
                    if value and value != "":
                        await bench_select.select_option(value)
                        # We also try to select the target date if there's a date input
                        date_input = await self.page.query_selector("input[type='date'], #datepicker, [name*='date']")
                        if date_input:
                            await date_input.fill(target_date.strftime("%Y-%m-%d"))
                        
                        submit = await self.page.query_selector("input[type='submit'], button[type='submit']")
                        if submit:
                            await submit.click()
                            await self.page.wait_for_load_state("networkidle")
                        
                        dest = f"/media/court_files/DHC/{target_date.isoformat()}"
                        os.makedirs(dest, exist_ok=True)
                        
                        links = await self.page.query_selector_all("a[href*='.pdf']")
                        for link in links:
                            href = await link.get_attribute("href")
                            if href:
                                full_url = href if href.startswith("http") else f"https://delhihighcourt.nic.in/{href}"
                                dl = await self.download_file(full_url, dest, "DHC", f"CauseList_Bench")
                                if dl:
                                    files.append(dl.file_path)
                        
                        await asyncio.sleep(self.rate_limit)
            
            return files
        finally:
            await self.teardown()
    
    async def search_case(self, case_number: str) -> dict:
        await self.setup()
        try:
            await self.page.goto("https://delhihighcourt.nic.in/case_status_new.asp")
            await self.page.fill("input[name*='case']", case_number)
            await self.page.click("input[type='submit']")
            await self.page.wait_for_load_state("networkidle")
            content = await self.page.content()
            return {"raw_html": content, "case_number": case_number}
        finally:
            await self.teardown()
    
    async def download_orders(self, case_number: str, from_date: date) -> List[str]:
        return []
