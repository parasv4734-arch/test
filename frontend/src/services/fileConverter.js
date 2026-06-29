import mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';

// Load PDFJS from CDN to bypass Node.js environment dependencies of pdf-parse in the browser
async function loadPdfJS() {
  if (window.pdfjsLib) return window.pdfjsLib;
  
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js';
    script.onload = () => {
      resolve(window.pdfjsLib);
    };
    script.onerror = (err) => reject(err);
    document.head.appendChild(script);
  });
}

/**
 * Browser-safe mock/implementation of pdf-parse
 */
async function pdfParse(arrayBuffer) {
  const pdfjsLib = await loadPdfJS();
  
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
  }

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  
  let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items.map(item => item.str);
    text += strings.join(' ') + '\n';
  }
  
  return { text };
}

/**
 * Strips all HTML tags using regex.
 * @param {string} html 
 * @returns {string}
 */
function stripHtmlTags(html) {
  if (!html) return '';
  return html.replace(/<[^>]*>/g, '');
}

/**
 * Cleans the raw markdown string according to specifications:
 * - Remove sequences of 3+ newlines → single newline
 * - Remove page number artifacts (e.g. "Page 1 of 23", "- 4 -")
 * - Strip decorative dividers (----, ====)
 * - Normalize unicode quotes → straight quotes
 * - Return clean string
 * @param {string} raw 
 * @returns {string}
 */
export function cleanMarkdown(raw) {
  if (!raw) return '';
  let text = raw;

  // Normalize unicode quotes → straight quotes
  text = text.replace(/[\u201C\u201D]/g, '"');
  text = text.replace(/[\u2018\u2019]/g, "'");

  // Remove page number artifacts (e.g. "Page 1 of 23", "- 4 -")
  text = text.replace(/Page\s+\d+\s+of\s+\d+/gi, '');
  text = text.replace(/-\s*\d+\s*-/g, '');

  // Strip decorative dividers (----, ====)
  text = text.replace(/-{3,}/g, '');
  text = text.replace(/={3,}/g, '');

  // Remove sequences of 3+ newlines → single newline
  text = text.replace(/(\r?\n\s*){3,}/g, '\n');

  // Normalize multiple spaces/tabs to a single space
  text = text.replace(/[ \t]+/g, ' ');

  return text.trim();
}

/**
 * Converts a document file (.docx or .pdf) to a clean Markdown string.
 * @param {File} file 
 * @returns {Promise<string>}
 */
export async function convertToMarkdown(file) {
  const ext = file.name.split('.').pop().toLowerCase();

  if (ext === 'docx') {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.convertToHtml({ arrayBuffer });
    const cleanText = stripHtmlTags(result.value);
    return cleanMarkdown(cleanText);
  }

  if (ext === 'pdf') {
    const arrayBuffer = await file.arrayBuffer();
    let extractedText = '';

    try {
      // Attempt pdf-parse
      const data = await pdfParse(arrayBuffer);
      extractedText = data.text || '';
    } catch (err) {
      console.error("pdf-parse failed:", err);
      extractedText = '';
    }

    if (extractedText.trim().length > 100) {
      // Treat as digital PDF, return text as markdown
      return cleanMarkdown(extractedText);
    } else {
      // Treat as scanned PDF, run Tesseract.js OCR
      const worker = await createWorker('eng');
      const ret = await worker.recognize(file);
      await worker.terminate();
      return cleanMarkdown(ret.data.text);
    }
  }

  throw new Error(`Unsupported file type: ${ext}`);
}
