import re
import unicodedata
import ftfy
import logging

logger = logging.getLogger("lexdocx.pipeline.document_normalizer")

class DocumentNormalizer:
    
    def normalize(self, raw_text: str, source_type: str) -> str:
        """
        Cleans and normalizes the raw text extracted from court documents.
        """
        if not raw_text:
            return ""

        # a) Fix encoding
        text = ftfy.fix_text(raw_text)

        # b) Normalize unicode
        text = unicodedata.normalize("NFKC", text)

        # c) Remove null bytes and control characters
        text = "".join(ch for ch in text if unicodedata.category(ch)[0] != "C" or ch in ("\n", "\r", "\t"))

        # d) Remove page artifacts
        # Page X of Y
        text = re.sub(r'(?i)page\s*\d+\s*of\s*\d+', '', text)
        # Lone page numbers on their own lines
        text = re.sub(r'(?m)^\s*\d+\s*$', '', text)
        # Hyphenated page numbers, e.g. - 12 -
        text = re.sub(r'(?m)^\s*-\s*\d+\s*-\s*$', '', text)
        # Line dividers
        text = re.sub(r'_{4,}', '\n', text)
        text = re.sub(r'={4,}', '\n', text)

        # e) Fix hyphenated line breaks
        text = re.sub(r'(\w+)-\n\s*(\w+)', r'\1\2', text)

        # f) Normalize Indian legal case number formats
        # W.P. (C) or W.P.(C) -> WP(C)
        text = re.sub(r'(?i)W\.?\s*P\.?\s*\(\s*C\s*\)\s*', 'WP(C) ', text)
        # ARB. P. or ARB.P. -> ARB.P.
        text = re.sub(r'(?i)ARB\.?\s*P\.?\s*', 'ARB.P. ', text)
        # C.S. or C. S. -> CS
        text = re.sub(r'(?i)C\.?\s*S\.?\s*', 'CS ', text)
        # CRL. A. or CRL.A. -> CRL.A.
        text = re.sub(r'(?i)CRL\.?\s*A\.?\s*', 'CRL.A. ', text)

        # g) Collapse whitespace (3+ newlines -> double newline)
        text = re.sub(r'\n{3,}', '\n\n', text)
        
        # h) Identify table structure patterns (like repeating rows of case info)
        # We can add custom markings or structure preservation
        text = self._preserve_table_blocks(text)

        return text.strip()

    def _preserve_table_blocks(self, text: str) -> str:
        """
        Identifies and marks potential table rows or structured case listing blocks.
        """
        lines = text.split("\n")
        output = []
        for line in lines:
            trimmed = line.strip()
            # If line matches serial/item number followed by a case type or case number
            # we can mark it as a structured listing boundary for cleaner processing
            if re.match(r'^\d+\s*[\.\-/]\s*(?:WP\(C\)|ARB\.P\.|CS|CRL\.A\.|[A-Z]{2,})', trimmed, re.I):
                output.append(f"\n[LISTING_START]\n{trimmed}")
            elif re.search(r'\s+V/S\s+|\s+VS\s+|\s+VERSUS\s+', trimmed, re.I):
                output.append(f"{trimmed} [PARTY_ROW]")
            else:
                output.append(trimmed)
        
        # Re-merge and collapse newlines again
        result = "\n".join(output)
        return re.sub(r'\n{3,}', '\n\n', result)
