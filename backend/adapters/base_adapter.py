import os
import asyncio
import hashlib
import importlib
import logging
from abc import ABC, abstractmethod
from datetime import date
from typing import List, Dict, Any, Optional

import httpx
import aiofiles
from playwright.async_api import async_playwright
from sqlalchemy import select

from models.clm import async_session
from models.cause_list import AdapterConfig, DownloadedFile

logger = logging.getLogger("lexdocx.adapters")

class BaseCourtAdapter(ABC):
    """
    Every court adapter inherits this class.
    The pipeline never knows which court it is dealing with.
    Only this class's interface is called by the pipeline.
    """
    
    def __init__(self, config: AdapterConfig):
        self.config = config
        self.court_code = config.court_code
        self.base_url = config.base_url
        self.rate_limit = config.rate_limit_seconds
        self.browser = None
        self.page = None
    
    async def setup(self):
        """Initialize Playwright browser"""
        self.playwright = await async_playwright().start()
        self.browser = await self.playwright.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"]
        )
        context = await self.browser.new_context(
            user_agent="Mozilla/5.0 (compatible; LexDOCX/1.0)",
            viewport={"width": 1920, "height": 1080}
        )
        self.page = await context.new_page()
        
        if self.config.requires_login:
            await self.login()
    
    async def teardown(self):
        if self.browser:
            await self.browser.close()
        if hasattr(self, 'playwright') and self.playwright:
            await self.playwright.stop()
    
    @abstractmethod
    async def login(self) -> bool:
        """Login if required. Return True on success."""
        pass
    
    @abstractmethod
    async def download_cause_list(self, target_date: date) -> List[str]:
        """Download cause list for given date.
           Return list of local file paths downloaded."""
        pass
    
    @abstractmethod
    async def search_case(self, case_number: str) -> dict:
        """Search for a specific case.
           Return case metadata dict."""
        pass
    
    @abstractmethod
    async def download_orders(self, case_number: str, from_date: date) -> List[str]:
        """Download orders for a case from given date.
           Return list of local file paths."""
        pass
    
    async def download_file(self, url: str,
                             dest_dir: str,
                             court_code: str,
                             file_type: str,
                             sync_run_id = None) -> Optional[DownloadedFile]:
        """
        Download a file with retry, checksum, and duplicate detection.
        Shared implementation — all adapters use this.
        """
        async with httpx.AsyncClient(timeout=60, verify=False) as client:
            for attempt in range(3):
                try:
                    response = await client.get(url, follow_redirects=True)
                    response.raise_for_status()
                    
                    content = response.content
                    sha256 = hashlib.sha256(content).hexdigest()
                    
                    async with async_session() as db:
                        stmt = select(DownloadedFile).where(DownloadedFile.sha256_hash == sha256)
                        res = await db.execute(stmt)
                        existing = res.scalar_one_or_none()
                        if existing:
                            logger.info(f"Duplicate file detected: {url} (SHA256: {sha256})")
                            return existing
                        
                        # Normalize filename
                        date_str = date.today().strftime("%Y_%m_%d")
                        ext = url.split(".")[-1].split("?")[0].lower()
                        if not ext or len(ext) > 5 or "/" in ext:
                            ext = "pdf"
                        normalized = f"{date_str}_{court_code}_{file_type}.{ext}"
                        
                        os.makedirs(dest_dir, exist_ok=True)
                        filepath = os.path.join(dest_dir, normalized)
                        
                        async with aiofiles.open(filepath, "wb") as f:
                            await f.write(content)
                        
                        dl = DownloadedFile(
                            sync_run_id=sync_run_id,
                            court_code=court_code,
                            source_url=url,
                            original_filename=url.split("/")[-1].split("?")[0],
                            normalized_filename=normalized,
                            file_path=os.path.abspath(filepath),
                            file_size_bytes=len(content),
                            sha256_hash=sha256,
                            file_type=ext.upper(),
                            download_status="Complete",
                            downloaded_at=date.today()
                        )
                        db.add(dl)
                        await db.commit()
                        await db.refresh(dl)
                        return dl
                except Exception as e:
                    logger.warning(f"Download attempt {attempt+1} failed for {url}: {e}")
                    if attempt == 2:
                        logger.error(f"Download failed after 3 attempts for {url}: {e}")
                        raise
                    await asyncio.sleep(2 ** attempt)
        return None
    
    async def handle_captcha(self) -> str:
        """
        Screenshot captcha, use AI to solve.
        Returns captcha text.
        """
        captcha_element = await self.page.query_selector(
            "[id*='captcha'], [class*='captcha'], img[src*='captcha']"
        )
        if not captcha_element:
            return ""
        
        screenshot = await captcha_element.screenshot()
        # manual captcha solving not implemented — flag for admin attention
        return ""

ADAPTER_REGISTRY = {
    "SC":   "adapters.supreme_court.adapter.SupremeCourtAdapter",
    "DHC":  "adapters.delhi_hc.adapter.DelhiHCAdapter",
    "BHC":  "adapters.bombay_hc.adapter.BombayHCAdapter",
    "CHC":  "adapters.calcutta_hc.adapter.CalcuttaHCAdapter",
    "MHC":  "adapters.madras_hc.adapter.MadrasHCAdapter",
    "NCLT": "adapters.nclt.adapter.NCLTAdapter",
    "NCLAT":"adapters.nclat.adapter.NCLATAdapter",
}

def get_adapter(court_code: str, config: AdapterConfig) -> BaseCourtAdapter:
    class_path = ADAPTER_REGISTRY.get(court_code)
    if not class_path:
        raise ValueError(f"No adapter for court: {court_code}")
    module_path, class_name = class_path.rsplit(".", 1)
    
    # Check if absolute path (e.g. backend.adapters) or relative (adapters) is needed
    try:
        module = importlib.import_module(module_path)
    except ModuleNotFoundError:
        module = importlib.import_module(f"backend.{module_path}")
        
    return getattr(module, class_name)(config)
