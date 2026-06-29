"use client";

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store/authStore';
import HeaderStopwatch from "@/components/HeaderStopwatch";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import { useUIStore } from "@/lib/store/uiStore";
import { useToast } from "@/components/Toast";
import { 
  FileText, ArrowRight, ArrowLeft, Loader2, Download, 
  Send, CheckCircle, HelpCircle, FileCheck, Layers, ChevronRight, Upload
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const SEEDED_MATTERS = [
  { id: "case-0892", name: "Lexington vs. Allied Tech (Civil Litigation)" },
  { id: "case-1102", name: "State of NY vs. Harrison (Criminal Defense)" },
  { id: "case-0441", name: "Matter of G&S Merger (Corporate M&A)" }
];

const PRESET_CLAUSES = [
  {
    key: "duties",
    label: "Duties & Scope of Services (DUTIES)",
    description: "Scope of work, obligations, and key personnel roles",
    text: "1. DUTIES.\nA. CONSULTANT agrees to exercise special skill to accomplish the following results in a manner reasonably satisfactory to COMMISSION: {{scope_obligations}}, as specified in Exhibit A: Scope of Services, which by this reference is incorporated herein.\nB. CONSULTANT shall provide key personnel to perform the above-specified services. Principal in Charge: {{principal_in_charge}}, Project Manager: {{project_manager}}.\nC. No key person shall be removed or replaced without the prior written consent of COMMISSION.\nD. CONSULTANT shall submit written progress reports with each invoice sufficiently detailed to determine if the CONSULTANT is on schedule.",
    variables: [
      { key: "scope_obligations", label: "Scope Obligations", type: "text", placeholder: "e.g., transportation master plan design" },
      { key: "principal_in_charge", label: "Principal in Charge", type: "text", placeholder: "e.g., Marcus Thorne" },
      { key: "project_manager", label: "Project Manager", type: "text", placeholder: "e.g., Arthur Harrison" }
    ]
  },
  {
    key: "compensation",
    label: "Compensation & Payment (COMPENSATION)",
    description: "Maximum compensation amount and invoicing/payment terms",
    text: "2. COMPENSATION.\nIn consideration for CONSULTANT accomplishing said result, COMMISSION agrees to pay CONSULTANT as follows:\nA. Total payment is not to exceed ${{payment_amount}} for time and materials at the rates and conditions set forth in Exhibit B: Fee Schedule.\nB. In no event will the CONSULTANT be reimbursed for overhead costs exceeding the rate set forth in the Fee Schedule.\nC. Reimbursable expenses will be billed by CONSULTANT upon approval of the Contract Manager.\nD. Progress payments will be made monthly in arrears based on satisfactory services provided.\nE. Invoices shall be submitted no later than 45 calendar days after the performance of work to: {{invoice_mailing_address}}.",
    variables: [
      { key: "payment_amount", label: "Total Payment Limit ($)", type: "text", placeholder: "e.g., 100,000" },
      { key: "invoice_mailing_address", label: "Invoice Mailing Address", type: "text", placeholder: "e.g., SCCRTC, 1523 Pacific Ave, Santa Cruz, CA, 95060" }
    ]
  },
  {
    key: "term",
    label: "Term & Duration (TERM)",
    description: "Effective commencement and contract expiration dates",
    text: "3. TERM.\nThis Agreement shall take effect on {{commencement_date}}; contingent upon prior approval by the COMMISSION governing board, and the CONSULTANT shall commence work after notification to proceed by the COMMISSION’S Contract Manager. The Agreement shall end on {{term_end_date}}, unless earlier terminated or extended by contract amendment.",
    variables: [
      { key: "commencement_date", label: "Commencement Date", type: "text", placeholder: "e.g. June 12, 2026" },
      { key: "term_end_date", label: "Term End Date", type: "text", placeholder: "e.g. June 12, 2027" }
    ]
  },
  {
    key: "termination",
    label: "Early Termination (EARLY TERMINATION)",
    description: "Termination notice periods for convenience or default",
    text: "4. EARLY TERMINATION.\nA. COMMISSION may terminate this Agreement for its convenience any time, in whole or part, by giving CONSULTANT {{termination_notice_days}} days written notice thereof.\nB. COMMISSION may terminate this Agreement for CONSULTANT's default if proceeding for the relief of debtors is undertaken by or against CONSULTANT, or if CONSULTANT breaches any term and does not cure within 10 days.\nC. CONSULTANT may terminate this Agreement by giving the COMMISSION at least {{consultant_notice_days}} days advance written notice.",
    variables: [
      { key: "termination_notice_days", label: "Commission Notice Period (Days)", type: "text", placeholder: "e.g., 30" },
      { key: "consultant_notice_days", label: "Consultant Notice Period (Days)", type: "text", placeholder: "e.g., 120" }
    ]
  },
  {
    key: "notification",
    label: "Formal Notices & Contact Info (NOTIFICATION)",
    description: "Addresses and representatives for official communications",
    text: "23. NOTIFICATION.\nAll notices hereunder and communications regarding interpretation of the terms of this Agreement and changes thereto, shall be effected by the mailing thereof by registered or certified mail, return receipt requested, postage prepaid, and addressed as follows:\nCONSULTANT:\n{{consultant_company_name}}\nAttn: {{consultant_contact_name}}, Project Manager\n{{consultant_address}}\n\nCOMMISSION:\nSanta Cruz County Regional Transportation Commission (SCCRTC)\nLuis Mendez, Contract Manager\n1523 Pacific Ave, Santa Cruz, CA 95060",
    variables: [
      { key: "consultant_company_name", label: "Consultant Company Name", type: "text", placeholder: "e.g., Allied Tech" },
      { key: "consultant_contact_name", label: "Consultant Contact Name", type: "text", placeholder: "e.g., Arthur Harrison" },
    ]
  }
];

const getPresetClauses = (category: string) => {
  const catUpper = (category || "").toUpperCase();
  if (catUpper === "NDA") {
    return [
      {
        key: "scope",
        label: "Scope of Confidential Information",
        description: "Definition of what constitutes confidential information",
        titlePattern: "SCOPE OF CONFIDENTIAL INFORMATION",
        text: "1. SCOPE OF CONFIDENTIAL INFORMATION.\nRecipient shall keep confidential all proprietary and confidential information disclosed by Disclosing Party, including but not limited to {{confidential_info_scope}}.",
        variables: [
          { key: "confidential_info_scope", label: "Confidential Scope Description", type: "text", placeholder: "e.g., software source code, business plans" }
        ]
      },
      {
        key: "exclusions",
        label: "Exclusions from Confidentiality",
        description: "Standard exclusions from confidential obligations",
        titlePattern: "EXCLUSIONS",
        text: "2. EXCLUSIONS.\nConfidential Information does not include information that: (a) is or becomes publicly known through no breach of this Agreement; (b) was already in Recipient's possession prior to disclosure; or (c) is {{exclusions_description}}.",
        variables: [
          { key: "exclusions_description", label: "Additional Exclusions", type: "text", placeholder: "e.g., independently developed without reference to the information" }
        ]
      },
      {
        key: "term",
        label: "Term / Non-Disclosure Period",
        description: "Duration of confidentiality obligations",
        titlePattern: "TERM & DURATION",
        text: "3. TERM & DURATION.\nThe obligations of non-disclosure and non-use under this Agreement shall survive and continue for a period of {{nda_term_years}} years from the Effective Date.",
        variables: [
          { key: "nda_term_years", label: "Confidentiality Duration (Years)", type: "text", placeholder: "e.g., 5" }
        ]
      },
      {
        key: "return",
        label: "Return of Materials",
        description: "Obligation to return or destroy information upon request",
        titlePattern: "RETURN OF MATERIALS",
        text: "4. RETURN OF MATERIALS.\nWithin {{return_days}} days of receiving a written request from Disclosing Party, Recipient shall return or destroy all physical and electronic copies of Confidential Information.",
        variables: [
          { key: "return_days", label: "Return Grace Period (Days)", type: "text", placeholder: "e.g., 10" }
        ]
      },
      {
        key: "remedies",
        label: "Equitable Relief",
        description: "Injunctive relief remedies in case of breach",
        titlePattern: "EQUITABLE RELIEF",
        text: "5. EQUITABLE RELIEF.\nRecipient agrees that any breach of this Agreement may cause irreparable harm, and Disclosing Party shall be entitled to seek injunctive relief in the courts of {{injunctive_relief_jurisdiction}}.",
        variables: [
          { key: "injunctive_relief_jurisdiction", label: "Court Jurisdiction", type: "text", placeholder: "e.g., the State of Delaware" }
        ]
      },
      {
        key: "governing_law",
        label: "Governing Law & Jurisdiction",
        description: "Governing law and court jurisdiction for dispute resolution",
        titlePattern: "GOVERNING LAW",
        text: "6. GOVERNING LAW & JURISDICTION.\nThis Agreement shall be governed by, and construed in accordance with, the laws of {{governing_law_state}}, without regard to its conflict of laws principles. Any legal suit, action, or proceeding arising out of or related to this Agreement shall be instituted exclusively in the courts of {{governing_jurisdiction_location}}.",
        variables: [
          { key: "governing_law_state", label: "Governing Law State/Country", type: "text", placeholder: "e.g., the State of Delaware" },
          { key: "governing_jurisdiction_location", label: "Court Jurisdiction Location", type: "text", placeholder: "e.g., Wilmington, Delaware" }
        ]
      }
    ];
  }

  if (catUpper === "SLA") {
    return [
      {
        key: "uptime",
        label: "Service Level Commitment (Uptime)",
        description: "Guaranteed monthly service uptime percentage",
        titlePattern: "SERVICE LEVEL COMMITMENT",
        text: "1. SERVICE LEVEL COMMITMENT.\nProvider guarantees a monthly service uptime of {{sla_uptime_percent}}%, excluding scheduled maintenance windows.",
        variables: [
          { key: "sla_uptime_percent", label: "Uptime SLA (%)", type: "text", placeholder: "e.g., 99.9" }
        ]
      },
      {
        key: "support",
        label: "Support Hours & Response Times",
        description: "Hours of technical support and response time SLA",
        titlePattern: "SUPPORT & RESPONSE",
        text: "2. SUPPORT & RESPONSE.\nProvider shall provide technical support during {{support_hours}}, with an initial response time not to exceed {{response_time_hours}} hours for critical issues.",
        variables: [
          { key: "support_hours", label: "Support Coverage Hours", type: "text", placeholder: "e.g., 9 AM to 5 PM EST" },
          { key: "response_time_hours", label: "Max Response Time (Hours)", type: "text", placeholder: "e.g., 4" }
        ]
      },
      {
        key: "maintenance",
        label: "Scheduled Maintenance",
        description: "Maintenance windows and advance notice period",
        titlePattern: "MAINTENANCE WINDOWS",
        text: "3. MAINTENANCE WINDOWS.\nScheduled maintenance shall occur only during off-peak hours. Provider shall give Client at least {{maintenance_notice_hours}} hours prior written notice of any planned outage.",
        variables: [
          { key: "maintenance_notice_hours", label: "Advance Notice (Hours)", type: "text", placeholder: "e.g., 48" }
        ]
      },
      {
        key: "credits",
        label: "Service Credits",
        description: "Compensation structure for SLA downtime",
        titlePattern: "SERVICE CREDITS",
        text: "4. SERVICE CREDITS.\nIn the event of a failure to meet the Uptime SLA, Client's sole remedy shall be service credits calculated as {{service_credit_formula}}.",
        variables: [
          { key: "service_credit_formula", label: "Credit Calculation Formula", type: "text", placeholder: "e.g., 5% of monthly fee per 1 hour of downtime" }
        ]
      },
      {
        key: "termination_sla",
        label: "Termination for SLA Breach",
        description: "Right to terminate contract for persistent SLA failures",
        titlePattern: "TERMINATION FOR SLA BREACH",
        text: "5. TERMINATION FOR SLA BREACH.\nClient may terminate this Agreement without penalty if Uptime SLA falls below {{uptime_trigger_percent}}% in any three consecutive billing cycles.",
        variables: [
          { key: "uptime_trigger_percent", label: "Termination Uptime Threshold (%)", type: "text", placeholder: "e.g., 95.0" }
        ]
      }
    ];
  }

  // PSA / Fallback template clauses matching Sample_Contract.pdf
  return [
    {
      key: "duties",
      label: "Duties & Scope of Services (DUTIES)",
      description: "Scope of work, obligations, and key personnel roles",
      titlePattern: "DUTIES",
      text: "1. DUTIES.\nA. CONSULTANT agrees to exercise special skill to accomplish the following results in a manner reasonably satisfactory to COMMISSION: {{scope_obligations}}, as specified in Exhibit A: Scope of Services, which by this reference is incorporated herein.\nB. CONSULTANT shall provide key personnel to perform the above-specified services. Principal in Charge: {{principal_in_charge}}, Project Manager: {{project_manager}}.\nC. No key person shall be removed or replaced without the prior written consent of COMMISSION.\nD. CONSULTANT shall submit written progress reports with each invoice sufficiently detailed to determine if the CONSULTANT is on schedule.",
      variables: [
        { key: "scope_obligations", label: "Scope Obligations", type: "text", placeholder: "e.g., transportation master plan design" },
        { key: "principal_in_charge", label: "Principal in Charge", type: "text", placeholder: "e.g., Marcus Thorne" },
        { key: "project_manager", label: "Project Manager", type: "text", placeholder: "e.g., Arthur Harrison" }
      ]
    },
    {
      key: "compensation",
      label: "Compensation & Payment (COMPENSATION)",
      description: "Maximum compensation amount and invoicing/payment terms",
      titlePattern: "COMPENSATION",
      text: "2. COMPENSATION.\nIn consideration for CONSULTANT accomplishing said result, COMMISSION agrees to pay CONSULTANT as follows:\nA. Total payment is not to exceed ${{payment_amount}} for time and materials at the rates and conditions set forth in Exhibit B: Fee Schedule.\nB. In no event will the CONSULTANT be reimbursed for overhead costs exceeding the rate set forth in the Fee Schedule.\nC. Reimbursable expenses will be billed by CONSULTANT upon approval of the Contract Manager.\nD. Progress payments will be made monthly in arrears based on satisfactory services provided.\nE. Invoices shall be submitted no later than 45 calendar days after the performance of work to: {{invoice_mailing_address}}.",
      variables: [
        { key: "payment_amount", label: "Total Payment Limit ($)", type: "text", placeholder: "e.g., 100,000" },
        { key: "invoice_mailing_address", label: "Invoice Mailing Address", type: "text", placeholder: "e.g., SCCRTC, 1523 Pacific Ave, Santa Cruz, CA, 95060" }
      ]
    },
    {
      key: "term",
      label: "Term & Duration (TERM)",
      description: "Effective commencement and contract expiration dates",
      titlePattern: "TERM",
      text: "3. TERM.\nThis Agreement shall take effect on {{commencement_date}}; contingent upon prior approval by the COMMISSION governing board, and the CONSULTANT shall commence work after notification to proceed by the COMMISSION’S Contract Manager. The Agreement shall end on {{term_end_date}}, unless earlier terminated or extended by contract amendment.",
      variables: [
        { key: "commencement_date", label: "Commencement Date", type: "text", placeholder: "e.g. June 12, 2026" },
        { key: "term_end_date", label: "Term End Date", type: "text", placeholder: "e.g. June 12, 2027" }
      ]
    },
    {
      key: "termination",
      label: "Early Termination (EARLY TERMINATION)",
      description: "Termination notice periods for convenience or default",
      titlePattern: "EARLY TERMINATION",
      text: "4. EARLY TERMINATION.\nA. COMMISSION may terminate this Agreement for its convenience any time, in whole or part, by giving CONSULTANT {{termination_notice_days}} days written notice thereof.\nB. COMMISSION may terminate this Agreement for CONSULTANT's default if proceeding for the relief of debtors is undertaken by or against CONSULTANT, or if CONSULTANT breaches any term and does not cure within 10 days.\nC. CONSULTANT may terminate this Agreement by giving the COMMISSION at least {{consultant_notice_days}} days advance written notice.",
      variables: [
        { key: "termination_notice_days", label: "Commission Notice Period (Days)", type: "text", placeholder: "e.g., 30" },
        { key: "consultant_notice_days", label: "Consultant Notice Period (Days)", type: "text", placeholder: "e.g., 120" }
      ]
    },
    {
      key: "notification",
      label: "Formal Notices & Contact Info (NOTIFICATION)",
      description: "Addresses and representatives for official communications",
      titlePattern: "NOTIFICATION",
      text: "23. NOTIFICATION.\nAll notices hereunder and communications regarding interpretation of the terms of this Agreement and changes thereto, shall be effected by the mailing thereof by registered or certified mail, return receipt requested, postage prepaid, and addressed as follows:\nCONSULTANT:\n{{consultant_company_name}}\nAttn: {{consultant_contact_name}}, Project Manager\n{{consultant_address}}\n\nCOMMISSION:\nSanta Cruz County Regional Transportation Commission (SCCRTC)\nLuis Mendez, Contract Manager\n1523 Pacific Ave, Santa Cruz, CA 95060",
      variables: [
        { key: "consultant_company_name", label: "Consultant Company Name", type: "text", placeholder: "e.g., Allied Tech" },
        { key: "consultant_contact_name", label: "Consultant Contact Name", type: "text", placeholder: "e.g., Arthur Harrison" },
        { key: "consultant_address", label: "Consultant Address", type: "text", placeholder: "e.g., 452 Flatbush Avenue, Brooklyn, NY 11238" }
      ]
    }
  ];
};

const renumberBodyText = (text: string) => {
  if (!text) return "";
  let clauseIndex = 1;
  const lines = text.split("\n");
  
  const processedLines = lines.map(line => {
    const match = line.match(/^(\s*)(?:SECTION\s+|ARTICLE\s+)?\d+\.\s+(.*)$/i);
    if (match) {
      const indent = match[1];
      const rest = match[2];
      
      let prefix = "";
      if (line.match(/^\s*SECTION/i)) prefix = "SECTION ";
      else if (line.match(/^\s*ARTICLE/i)) prefix = "ARTICLE ";
      
      const newline = `${indent}${prefix}${clauseIndex}. ${rest}`;
      clauseIndex++;
      return newline;
    }
    return line;
  });
  
  return processedLines.join("\n");
};

const ensureHtml = (text: string): string => {
  if (!text) return "";
  if (text.includes("<") && text.includes(">")) {
    return text;
  }
  return text
    .split("\n")
    .map(line => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      const isHeader = trimmed.startsWith("SECTION") || trimmed.startsWith("ARTICLE") || (trimmed.length < 60 && trimmed.endsWith(":"));
      if (isHeader) {
        return `<h3>${trimmed}</h3>`;
      }
      return `<p>${trimmed}</p>`;
    })
    .filter(line => line !== "")
    .join("");
};

const htmlToText = (html: string): string => {
  if (!html) return "";
  let text = html
    .replace(/<\/h[1-6]>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
};

const parseVariables = (text: string) => {
  const regex = /{{\s*([a-zA-Z0-9_]+)\s*}}/g;
  const vars: any[] = [];
  const keys = new Set<string>();
  let match;
  while ((match = regex.exec(text)) !== null) {
    const key = match[1];
    if (!keys.has(key)) {
      keys.add(key);
      const label = key
        .split('_')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
      vars.push({
        key,
        label,
        type: "text",
        placeholder: `Enter ${label.toLowerCase()}`
      });
    }
  }
  return vars;
};

interface RichTextEditorProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}

const RichTextEditor: React.FC<RichTextEditorProps> = ({ value, onChange, placeholder, className }) => {
  const editorRef = React.useRef<HTMLDivElement>(null);
  const [activeFormats, setActiveFormats] = React.useState<string[]>([]);
  const [currentFont, setCurrentFont] = React.useState("Arial");
  const [currentSize, setCurrentSize] = React.useState("11pt");
  const [currentColor, setCurrentColor] = React.useState("#4B5563");

  React.useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || `<p><br></p>`;
    }
  }, [value]);

  const handleInput = () => {
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const executeCommand = (command: string, value: string = "") => {
    document.execCommand(command, false, value);
    handleInput();
    updateActiveFormats();
  };

  const applyInlineStyle = (styleName: 'font-family' | 'font-size' | 'color', styleValue: string) => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    
    document.execCommand('styleWithCSS', false, 'true');
    
    if (styleName === 'font-family') {
      document.execCommand('fontName', false, styleValue);
      setCurrentFont(styleValue);
    } else if (styleName === 'font-size') {
      const range = selection.getRangeAt(0);
      if (range.collapsed) {
        document.execCommand('fontSize', false, '3');
      } else {
        const span = document.createElement('span');
        span.style.fontSize = styleValue;
        range.surroundContents(span);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setCurrentSize(styleValue);
    } else if (styleName === 'color') {
      document.execCommand('foreColor', false, styleValue);
      setCurrentColor(styleValue);
    }
    
    handleInput();
  };

  const updateActiveFormats = () => {
    const formats = [];
    if (document.queryCommandState('bold')) formats.push('bold');
    if (document.queryCommandState('italic')) formats.push('italic');
    if (document.queryCommandState('underline')) formats.push('underline');
    
    if (document.queryCommandState('justifyCenter')) formats.push('align-center');
    else if (document.queryCommandState('justifyRight')) formats.push('align-right');
    else if (document.queryCommandState('justifyFull')) formats.push('align-justify');
    else formats.push('align-left');
    
    setActiveFormats(formats);
  };

  const handleHeadingChange = (tag: string) => {
    executeCommand('formatBlock', tag);
  };

  return (
    <div className={`border border-outline-variant rounded-xl overflow-hidden bg-surface flex flex-col ${className}`}>
      <div className="bg-surface-container-low border-b border-outline-variant p-2 flex flex-wrap gap-1.5 items-center text-on-surface-variant">
        <select 
          value={currentFont}
          onChange={(e) => applyInlineStyle('font-family', e.target.value)}
          className="bg-surface border border-outline-variant text-[10px] rounded px-1.5 py-0.5 focus:outline-none text-on-surface"
        >
          <option value="Arial">Arial</option>
          <option value="Georgia">Georgia</option>
          <option value="Times New Roman">Times New Roman</option>
          <option value="Courier New">Courier New</option>
          <option value="Verdana">Verdana</option>
          <option value="Trebuchet MS">Trebuchet MS</option>
        </select>

        <select 
          value={currentSize}
          onChange={(e) => applyInlineStyle('font-size', e.target.value)}
          className="bg-surface border border-outline-variant text-[10px] rounded px-1.5 py-0.5 focus:outline-none text-on-surface"
        >
          <option value="9pt">9pt</option>
          <option value="10pt">10pt</option>
          <option value="11pt">11pt</option>
          <option value="12pt">12pt</option>
          <option value="14pt">14pt</option>
          <option value="16pt">16pt</option>
          <option value="18pt">18pt</option>
          <option value="24pt">24pt</option>
        </select>

        <select 
          onChange={(e) => handleHeadingChange(e.target.value)}
          defaultValue="p"
          className="bg-surface border border-outline-variant text-[10px] rounded px-1.5 py-0.5 focus:outline-none text-on-surface"
        >
          <option value="p">Normal Text</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
        </select>

        <div className="h-4 w-px bg-outline-variant mx-0.5"></div>

        <button
          type="button"
          onClick={() => executeCommand('bold')}
          className={`p-1 rounded hover:bg-surface-container-high transition text-[10px] font-bold ${activeFormats.includes('bold') ? 'bg-primary-container text-on-primary-container font-extrabold' : 'text-on-surface-variant'}`}
          title="Bold"
        >
          B
        </button>
        <button
          type="button"
          onClick={() => executeCommand('italic')}
          className={`p-1 rounded hover:bg-surface-container-high transition text-[10px] italic ${activeFormats.includes('italic') ? 'bg-primary-container text-on-primary-container font-extrabold' : 'text-on-surface-variant'}`}
          title="Italic"
        >
          I
        </button>
        <button
          type="button"
          onClick={() => executeCommand('underline')}
          className={`p-1 rounded hover:bg-surface-container-high transition text-[10px] underline ${activeFormats.includes('underline') ? 'bg-primary-container text-on-primary-container font-extrabold' : 'text-on-surface-variant'}`}
          title="Underline"
        >
          U
        </button>

        <div className="h-4 w-px bg-outline-variant mx-0.5"></div>

        <button
          type="button"
          onClick={() => executeCommand('justifyLeft')}
          className={`p-1 rounded hover:bg-surface-container-high transition text-[9px] ${activeFormats.includes('align-left') ? 'bg-primary-container text-on-primary-container font-extrabold' : 'text-on-surface-variant'}`}
          title="Align Left"
        >
          Left
        </button>
        <button
          type="button"
          onClick={() => executeCommand('justifyCenter')}
          className={`p-1 rounded hover:bg-surface-container-high transition text-[9px] ${activeFormats.includes('align-center') ? 'bg-primary-container text-on-primary-container font-extrabold' : 'text-on-surface-variant'}`}
          title="Align Center"
        >
          Center
        </button>
        <button
          type="button"
          onClick={() => executeCommand('justifyRight')}
          className={`p-1 rounded hover:bg-surface-container-high transition text-[9px] ${activeFormats.includes('align-right') ? 'bg-primary-container text-on-primary-container font-extrabold' : 'text-on-surface-variant'}`}
          title="Align Right"
        >
          Right
        </button>
        <button
          type="button"
          onClick={() => executeCommand('justifyFull')}
          className={`p-1 rounded hover:bg-surface-container-high transition text-[9px] ${activeFormats.includes('align-justify') ? 'bg-primary-container text-on-primary-container font-extrabold' : 'text-on-surface-variant'}`}
          title="Justified"
        >
          Justify
        </button>

        <div className="h-4 w-px bg-outline-variant mx-0.5"></div>

        <div className="flex items-center gap-1 relative group">
          <span className="text-[9px]">Color:</span>
          <div className="flex gap-0.5">
            {['#031635', '#4B5563', '#DC2626', '#16A34A', '#BD8A12', '#7C3AED'].map(color => (
              <button
                key={color}
                type="button"
                onClick={() => applyInlineStyle('color', color)}
                className="w-3.5 h-3.5 rounded-full border border-outline-variant transition hover:scale-110"
                style={{ backgroundColor: color }}
                title={color}
              />
            ))}
          </div>
        </div>
      </div>

      <div 
        ref={editorRef}
        contentEditable
        onInput={handleInput}
        onKeyUp={updateActiveFormats}
        onMouseUp={updateActiveFormats}
        className="flex-1 p-4 overflow-y-auto text-xs text-on-surface bg-surface focus:outline-none min-h-[280px] leading-relaxed select-text"
        data-placeholder={placeholder}
      />
    </div>
  );
};

function DraftWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const matterParamId = searchParams.get('matter');
  const contractIdParam = searchParams ? (searchParams.get('contractId') || searchParams.get('id')) : null;

  const { token, initialized } = useAuthStore();
  const { showToast } = useToast();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  // Load existing contract if editing/continuing drafting
  useEffect(() => {
    if (!token || !contractIdParam) return;

    async function loadExistingContract() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/clm/contracts/${contractIdParam}`, {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (!res.ok) throw new Error("Failed to load existing contract draft.");
        const contract = await res.json();

        // 1. Initialize contract details
        setContractDetails({
          title: contract.title || "",
          matter_id: contract.matter_id || "",
          counterparty_name: contract.counterparty_name || "",
          counterparty_email: contract.counterparty_email || ""
        });

        // 2. Set variables form
        const vars = contract.filled_variables || {};
        setVariablesForm(vars);

        // 3. Set body override text
        setBodyOverrideText(ensureHtml(vars._template_body_override || contract.body_template || ""));

        // 4. Initialize selected template
        if (contract.template_id) {
          setSelectedTemplate({
            id: contract.template_id,
            name: contract.template_name || "Linked Template",
            category: contract.template_category || "",
            body_template: contract.body_template || "",
            variables: contract.variables || []
          });
          setTemplateFields(contract.variables || []);
        } else {
          setSelectedTemplate({
            id: 'custom',
            name: 'Custom Draft',
            description: 'Create a custom contract completely from scratch without using a pre-defined template.'
          });
          const rawText = htmlToText(vars._template_body_override || contract.body_template || "");
          const parsedVars = parseVariables(rawText);
          const fields = parsedVars.map((v: any) => ({
            id: v.key,
            token_name: v.key,
            display_label: v.label,
            field_type: "text",
            is_required: false,
            default_value: ""
          }));
          setTemplateFields(fields);
        }

        // Save reference to contract being drafted
        setDraftingContract(contract);

        // 5. Move directly to step 2 (Variables Form & Editor)
        setStep(2);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadExistingContract();
  }, [token, contractIdParam]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  const [step, setStep] = useState(1);
  const [templates, setTemplates] = useState<any[]>([]);
  const [matters, setMatters] = useState<any[]>(SEEDED_MATTERS);
  const [selectedTemplate, setSelectedTemplate] = useState<any>(null);
  const [templateFields, setTemplateFields] = useState<any[]>([]);
  
  const [contractDetails, setContractDetails] = useState({
    title: "",
    matter_id: matterParamId || SEEDED_MATTERS[0].id,
    counterparty_name: "",
    counterparty_email: ""
  });

  const [variablesForm, setVariablesForm] = useState<any>({});
  const [formErrors, setFormErrors] = useState<any>({});

  const [loading, setLoading] = useState(false);
  const [draftingContract, setDraftingContract] = useState<any>(null);
  const [submittedForApproval, setSubmittedForApproval] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Custom template saving states
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [newTemplateDesc, setNewTemplateDesc] = useState("");
  const [saveTemplateLoading, setSaveTemplateLoading] = useState(false);
  const [saveTemplateSuccess, setSaveTemplateSuccess] = useState(false);

  // Revisions & clauses state
  const [bodyOverrideText, setBodyOverrideText] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [customClauses, setCustomClauses] = useState<any[]>([]);
  const [clauseSearchQuery, setClauseSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Custom clause modal form state
  const [clauseModalOpen, setClauseModalOpen] = useState(false);
  const [customClauseForm, setCustomClauseForm] = useState({ keyword: "", bodyText: "" });
  const [editingCustomClause, setEditingCustomClause] = useState<any | null>(null);
  const [letterheadInfo, setLetterheadInfo] = useState<{ exists: boolean; url: string | null }>({ exists: false, url: null });

  const fetchLetterhead = async () => {
    try {
      const res = await fetch("/api/clm/settings/letterhead");
      if (res.ok) {
        const data = await res.json();
        setLetterheadInfo(data);
      }
    } catch (err) {
      console.error("Failed to fetch letterhead info:", err);
    }
  };

  const activePresetClauses = getPresetClauses(selectedTemplate?.category || "");
  const allAvailableClauses = [...activePresetClauses, ...customClauses];

  const filteredClauses = allAvailableClauses.filter(clause =>
    clause.label.toLowerCase().includes(clauseSearchQuery.toLowerCase()) ||
    (clause.description && clause.description.toLowerCase().includes(clauseSearchQuery.toLowerCase())) ||
    (clause.text && clause.text.toLowerCase().includes(clauseSearchQuery.toLowerCase()))
  );


  // Auth redirection
  useEffect(() => {
    if (initialized && !token) {
      router.push("/login");
    }
  }, [initialized, token, router]);

  // Load custom clauses from localStorage
  useEffect(() => {
    const stored = localStorage.getItem("lexdocx_custom_clauses");
    if (stored) {
      try {
        setCustomClauses(JSON.parse(stored));
      } catch (err) {
        console.error("Failed to parse custom clauses:", err);
      }
    }
  }, []);

  // Load letterhead status
  useEffect(() => {
    fetchLetterhead();
  }, []);

  // Dynamic template variables sync for custom drafts
  useEffect(() => {
    if (selectedTemplate?.id === 'custom') {
      const rawText = htmlToText(bodyOverrideText);
      const parsedVars = parseVariables(rawText);
      
      const currentKeys = templateFields.map((f: any) => f.token_name || f.key).join(',');
      const newKeys = parsedVars.map((f: any) => f.key).join(',');
      
      if (currentKeys !== newKeys) {
        const fields = parsedVars.map((v: any) => ({
          id: v.key,
          token_name: v.key,
          display_label: v.label,
          field_type: "text",
          is_required: false,
          default_value: ""
        }));
        setTemplateFields(fields);
      }
    }
  }, [bodyOverrideText, selectedTemplate, templateFields]);


  useEffect(() => {
    if (!token) return;

    // Fetch templates from our Next.js CLM API (reads from shared SQLite)
    async function fetchTemplates() {
      try {
        const res = await fetch('/api/clm/templates', {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (!res.ok) throw new Error("Failed to load templates.");
        const data = await res.json();
        setTemplates(data);
      } catch (err: any) {
        setError(err.message);
      }
    }

    // Fetch matters from Next.js API (with auth token — required)
    async function fetchMatters() {
      try {
        const res = await fetch('/api/cases', {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            setMatters(data.map((c: any) => ({
              id: c.id,
              name: `[${c.caseNumber}] ${c.name} — ${c.practiceArea}`
            })));
            // If a ?matter= param is provided, set it as the default
            if (matterParamId && data.some((c: any) => c.id === matterParamId)) {
              setContractDetails(prev => ({ ...prev, matter_id: matterParamId }));
            } else if (!matterParamId && data.length > 0) {
              setContractDetails(prev => ({ ...prev, matter_id: data[0].id }));
            }
          }
        }
      } catch {
        // keep fallback SEEDED_MATTERS already set
      }
    }

    fetchTemplates();
    fetchMatters();
  }, [token, matterParamId]);

  const handleSelectTemplate = async (template: any) => {
    setSelectedTemplate(template);
    if (template.id === 'custom') {
      setBodyOverrideText("");
      setSelectedKeys([]);
      setTemplateFields([]);
      setVariablesForm({ _template_body_override: "" });
      setStep(2);
      return;
    }
    setBodyOverrideText(ensureHtml(template.body_template || ""));
    setSelectedKeys([]);
    setLoading(true);
    setError(null);
    try {
      // Use variables already embedded in the template object (from /api/clm/templates)
      const fields = template.variables || [];
      setTemplateFields(fields);

      const initialVars: any = {};
      fields.forEach((f: any) => {
        initialVars[f.token_name] = f.default_value || "";
      });
      setVariablesForm(initialVars);
      setStep(2);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDetailsChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setContractDetails(prev => ({ ...prev, [name]: value }));
  };

  const handleVariableChange = (tokenName: string, value: string) => {
    setVariablesForm((prev: any) => ({ ...prev, [tokenName]: value }));
    if (formErrors[tokenName]) {
      setFormErrors((prev: any) => ({ ...prev, [tokenName]: null }));
    }
  };

  const handleAddClause = (clauseKey: string) => {
    if (selectedKeys.includes(clauseKey)) return;
    
    const clause = allAvailableClauses.find(c => c.key === clauseKey);
    if (!clause) return;

    setSelectedKeys(prev => [...prev, clauseKey]);
    
    if (clause.variables) {
      setVariablesForm((prev: any) => {
        const updated = { ...prev };
        clause.variables.forEach((v: any) => {
          if (updated[v.key] === undefined) {
            updated[v.key] = "";
          }
        });
        return updated;
      });
    }

    setBodyOverrideText(currentBody => {
      const plainBody = htmlToText(currentBody);
      const delimiter = plainBody.trim() ? "\n\n" : "";
      const newBody = plainBody + delimiter + clause.text;
      return ensureHtml(renumberBodyText(newBody));
    });
  };

  const handleRemoveClause = (clauseKey: string) => {
    setSelectedKeys(prev => prev.filter(k => k !== clauseKey));
    
    const clause = allAvailableClauses.find(c => c.key === clauseKey);
    if (!clause) return;

    setBodyOverrideText(currentBody => {
      const plainBody = htmlToText(currentBody);
      const pattern = clause.titlePattern || (clause.label || clause.key);
      const escapedPattern = pattern.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      const regex = new RegExp(`(?:\\n\\n)?(?:SECTION\\s+|ARTICLE\\s+)?\\d+\\.\\s+${escapedPattern}[\\s\\S]*?(?=(?:\\n*(?:SECTION\\s+|ARTICLE\\s+)?\\d+\\.)|$)`, 'i');
      const newBody = plainBody.replace(regex, "").trim();
      return ensureHtml(renumberBodyText(newBody));
    });
  };

  const handleSaveCustomClause = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customClauseForm.keyword.trim() || !customClauseForm.bodyText.trim()) return;

    const keyword = customClauseForm.keyword.trim();
    const bodyText = customClauseForm.bodyText;
    const variables = parseVariables(bodyText);
    const formattedText = `99. ${keyword.toUpperCase()}.\n${bodyText}`;

    if (editingCustomClause) {
      const key = editingCustomClause.key;
      const updatedClause = {
        ...editingCustomClause,
        label: `${keyword} (Custom)`,
        titlePattern: keyword.toUpperCase(),
        text: formattedText,
        keyword,
        bodyTextOnly: bodyText,
        variables
      };

      const updatedClauses = customClauses.map(c => c.key === key ? updatedClause : c);
      setCustomClauses(updatedClauses);
      localStorage.setItem("lexdocx_custom_clauses", JSON.stringify(updatedClauses));

      if (selectedKeys.includes(key)) {
        setBodyOverrideText(currentBody => {
          const plainBody = htmlToText(currentBody);
          const pattern = editingCustomClause.titlePattern || (editingCustomClause.label || key);
          const escapedPattern = pattern.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          const regex = new RegExp(`(?:SECTION\\s+|ARTICLE\\s+)?\\d+\\.\\s+${escapedPattern}[\\s\\S]*?(?=(?:\\n*(?:SECTION\\s+|ARTICLE\\s+)?\\d+\\.)|$)`, 'i');
          
          let newBody = plainBody;
          if (regex.test(plainBody)) {
            newBody = plainBody.replace(regex, updatedClause.text.trim());
          } else {
            newBody = plainBody + "\n\n" + updatedClause.text;
          }
          return ensureHtml(renumberBodyText(newBody));
        });
      }
    } else {
      const key = `custom_${Date.now()}`;
      const newClause = {
        key,
        label: `${keyword} (Custom)`,
        description: "User-defined custom clause",
        titlePattern: keyword.toUpperCase(),
        text: formattedText,
        isCustom: true,
        keyword,
        bodyTextOnly: bodyText,
        variables
      };

      const updatedClauses = [...customClauses, newClause];
      setCustomClauses(updatedClauses);
      localStorage.setItem("lexdocx_custom_clauses", JSON.stringify(updatedClauses));
      
      handleAddClause(key);
    }

    setClauseModalOpen(false);
    setCustomClauseForm({ keyword: "", bodyText: "" });
    setEditingCustomClause(null);
  };

  const compilePreviewText = (bodyText: string, variables: any) => {
    if (!bodyText) return "";
    let compiled = bodyText;
    
    for (const [key, value] of Object.entries(variables)) {
      const valStr = String(value || "").trim();
      const replacement = valStr || `[${key}]`;
      const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'g');
      compiled = compiled.replace(regex, replacement);
    }
    
    const details = {
      title: contractDetails.title,
      counterparty_name: contractDetails.counterparty_name,
      counterparty_email: contractDetails.counterparty_email
    };
    for (const [key, value] of Object.entries(details)) {
      const valStr = String(value || "").trim();
      const replacement = valStr || `[${key.toUpperCase()}]`;
      const regex = new RegExp(`{{\\s*${key.toUpperCase()}\\s*}}`, 'g');
      compiled = compiled.replace(regex, replacement);
    }
    
    return compiled;
  };

  const validateForm = () => {
    const errors: any = {};
    
    if (!contractDetails.title.trim()) errors.title = "Contract title is required";
    if (!contractDetails.counterparty_name.trim()) errors.counterparty_name = "Counterparty name is required";
    if (!contractDetails.counterparty_email.trim()) {
      errors.counterparty_email = "Counterparty email is required";
    } else if (!/\S+@\S+\.\S+/.test(contractDetails.counterparty_email)) {
      errors.counterparty_email = "Invalid email format";
    }

    if (selectedTemplate?.id === 'custom') {
      if (!htmlToText(bodyOverrideText).trim()) {
        errors.bodyOverrideText = "Contract body text is required for a custom draft";
      }
    }
    templateFields.forEach(field => {
      if (field.is_required && !String(variablesForm[field.token_name] || "").trim()) {
        errors[field.token_name] = `${field.display_label} is required`;
      }
    });

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleGenerateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setLoading(true);
    setError(null);

    try {
      // Step 1: Create or Update the contract record via our Next.js API
      let contractData;
      if (contractIdParam) {
        const updatePayload = {
          templateId: selectedTemplate?.id === 'custom' ? null : (selectedTemplate?.id || null),
          matterId: contractDetails.matter_id,
          title: contractDetails.title,
          counterpartyName: contractDetails.counterparty_name,
          counterpartyEmail: contractDetails.counterparty_email,
          variables: {
            ...variablesForm,
            _template_body_override: bodyOverrideText
          }
        };

        const updateRes = await fetch(`/api/clm/contracts/${contractIdParam}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify(updatePayload)
        });

        if (!updateRes.ok) {
          const errData = await updateRes.json();
          throw new Error(errData.error || "Failed to update contract draft.");
        }

        contractData = await updateRes.json();
      } else {
        const createPayload = {
          templateId: selectedTemplate?.id === 'custom' ? null : (selectedTemplate?.id || null),
          matterId: contractDetails.matter_id,
          title: contractDetails.title,
          counterpartyName: contractDetails.counterparty_name,
          counterpartyEmail: contractDetails.counterparty_email,
          variables: {
            ...variablesForm,
            _template_body_override: bodyOverrideText
          }
        };

        const createRes = await fetch('/api/clm/contracts', {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify(createPayload)
        });

        if (!createRes.ok) {
          const errData = await createRes.json();
          throw new Error(errData.error || "Failed to create contract.");
        }

        contractData = await createRes.json();
      }

      // Step 2: Generate the .docx document
      const genRes = await fetch(`/api/clm/contracts/${contractData.id}/generate`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (!genRes.ok) {
        const errData = await genRes.json();
        // Non-fatal: contract is created even if docx fails
        console.warn("Docx generation warning:", errData.error);
      } else {
        const genData = await genRes.json();
        contractData.document_path = genData.documentPath;
        contractData.download_url = genData.documentPath;
      }

      setDraftingContract(contractData);
      setStep(3);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitApproval = async () => {
    if (!draftingContract) return;
    setLoading(true);
    setError(null);
    try {
      // Mark contract as submitted (status -> Pending_Partner_Approval via PATCH)
      const res = await fetch(`/api/clm/contracts/${draftingContract.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ status: "Pending_Partner_Approval", isLocked: true })
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Approval submission failed.");
      }
      setSubmittedForApproval(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAsTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTemplateName.trim()) return;

    setSaveTemplateLoading(true);
    setError(null);

    const payload = {
      name: newTemplateName,
      description: newTemplateDesc || "Custom template created from wizard.",
      body_template: htmlToText(bodyOverrideText) || "",
      category: "Custom",
      variables: []
    };

    try {
      const response = await fetch(`${API_BASE}/templates/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "Failed to save template.");
      }

      const newTpl = await response.json();
      setTemplates(prev => [
        {
          id: newTpl.id,
          name: newTemplateName,
          description: newTemplateDesc || "Custom template created from wizard.",
          category: "Custom",
          is_active: true,
          variables: []
        },
        ...prev
      ]);

      setSaveTemplateSuccess(true);
      showToast("Template saved successfully.");
      setTimeout(() => {
        setShowSaveTemplateModal(false);
        setSaveTemplateSuccess(false);
        setNewTemplateName("");
        setNewTemplateDesc("");
      }, 2000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaveTemplateLoading(false);
    }
  };

  const renderStepper = () => {
    const steps = [
      { num: 1, label: "Template Selection" },
      { num: 2, label: "Variable Form" },
      { num: 3, label: "Generate & Review" }
    ];

    return (
      <div className="flex items-center justify-between max-w-3xl mx-auto mb-10">
        {steps.map((s, idx) => (
          <React.Fragment key={s.num}>
            <div className="flex items-center gap-3">
              <div 
                className={`w-10 h-10 rounded-full flex items-center justify-center font-bold border transition ${
                  step === s.num 
                    ? "bg-primary border-primary text-on-primary shadow-sm" 
                    : step > s.num 
                      ? "bg-primary-container border-primary-container text-on-primary-container" 
                      : "bg-surface-container-high border-outline text-on-surface-variant"
                }`}
              >
                {step > s.num ? "✓" : s.num}
              </div>
              <span className={`text-sm font-semibold hidden sm:inline ${
                step === s.num ? "text-on-surface font-bold" : "text-on-surface-variant"
              }`}>
                {s.label}
              </span>
            </div>
            {idx < steps.length - 1 && (
              <div className={`flex-1 h-[2px] mx-4 ${
                step > s.num ? "bg-primary" : "bg-outline-variant"
              }`} />
            )}
          </React.Fragment>
        ))}
      </div>
    );
  };

  return (
    <>
      <header className={`fixed top-0 right-0 h-16 bg-surface border-b border-outline-variant flex justify-between items-center px-gutter z-40 shadow-sm transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">Draft Wizard</h2>
        </div>
        <div className="flex items-center gap-md">
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      <main className={`mt-16 min-h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar flex flex-col bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        <div className="p-gutter flex flex-col gap-md max-w-7xl mx-auto w-full">
          
          <div className="border-b border-outline-variant pb-6 mb-4 flex items-center justify-between">
            <div>
              {/* Breadcrumb */}
              <div className="flex items-center gap-1.5 text-xs text-on-surface-variant mb-2">
                <Link href="/firm/contracts" className="hover:text-primary transition no-underline text-on-surface-variant">Contracts CLM</Link>
                <ChevronRight size={12} />
                <span className="text-on-surface font-semibold">Draft Wizard</span>
              </div>
              <h1 className="text-3xl font-extrabold text-primary tracking-tight">
                Contract Drafting Wizard
              </h1>
              <p className="text-on-surface-variant text-sm mt-1">
                Generate customized compliance-approved legal drafts in minutes.
              </p>
            </div>
            <HelpCircle className="text-on-surface-variant cursor-pointer hover:text-on-surface transition" />
          </div>

          {error && (
            <div className="bg-error-container text-on-error-container border border-error/20 p-4 rounded-xl mb-4 shadow-sm flex items-center justify-between">
              <span>{error}</span>
              <button onClick={() => setError(null)} className="bg-transparent border-none text-on-error-container hover:opacity-85 font-bold cursor-pointer">✕</button>
            </div>
          )}

          {renderStepper()}

          {/* STEP 1: TEMPLATE SELECTION */}
          {step === 1 && (
            <div className="flex flex-col gap-6">
              <h2 className="text-xl font-bold text-primary flex items-center gap-2">
                <Layers className="text-primary" />
                Select a Contract Template
              </h2>
              
              {loading ? (
                <div className="flex justify-center items-center py-20">
                  <Loader2 className="text-primary animate-spin" size={40} />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {/* Custom Draft Card */}
                  <div 
                    onClick={() => handleSelectTemplate({
                      id: 'custom',
                      name: 'Custom Draft',
                      description: 'Create a custom contract completely from scratch without using a pre-defined template.'
                    })}
                    className="bg-surface border border-outline-variant hover:border-indigo-500 hover:bg-surface-container-low cursor-pointer rounded-2xl p-6 transition flex flex-col justify-between hover:shadow-md group"
                  >
                    <div>
                      <div className="flex justify-between items-start mb-4">
                        <span className="bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                          Custom
                        </span>
                        <Layers className="text-on-surface-variant group-hover:text-indigo-600 transition" />
                      </div>
                      <h3 className="text-lg font-bold text-on-surface mb-2">Custom Draft</h3>
                      <p className="text-on-surface-variant text-sm leading-relaxed">Start from scratch and write a custom contract text tailored to your exact needs.</p>
                    </div>
                    
                    <div className="flex items-center gap-1.5 text-indigo-600 text-sm font-semibold mt-6 group-hover:translate-x-1 transition-transform self-start">
                      Start Custom Draft <ArrowRight size={16} />
                    </div>
                  </div>

                  {templates.length > 0 && (
                    templates.map((tpl) => (
                      <div 
                        key={tpl.id}
                        onClick={() => handleSelectTemplate(tpl)}
                        className="bg-surface border border-outline-variant hover:border-primary/50 hover:bg-surface-container-low cursor-pointer rounded-2xl p-6 transition flex flex-col justify-between hover:shadow-md group"
                      >
                        <div>
                          <div className="flex justify-between items-start mb-4">
                            <span className="bg-primary-container text-on-primary-container px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                              {tpl.category}
                            </span>
                            <FileText className="text-on-surface-variant group-hover:text-primary transition" />
                          </div>
                          <h3 className="text-lg font-bold text-on-surface mb-2">{tpl.name}</h3>
                          <p className="text-on-surface-variant text-sm leading-relaxed">{tpl.description || "No description provided."}</p>
                        </div>
                        
                        <div className="flex items-center gap-1.5 text-primary text-sm font-semibold mt-6 group-hover:translate-x-1 transition-transform self-start">
                          Select Template <ArrowRight size={16} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
      {/* STEP 2: VARIABLE FORM & PREVIEW */}
      {step === 2 && selectedTemplate && (
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left panel: Form, Clauses, and Custom editor */}
          <div className="lg:col-span-7 bg-surface border border-outline-variant rounded-2xl p-6 md:p-8 flex flex-col gap-6 shadow-sm">
            <div className="flex items-center gap-3 border-b border-outline-variant pb-4">
              <button 
                onClick={() => setStep(1)} 
                className="p-2 hover:bg-surface-container-high rounded-lg text-on-surface-variant hover:text-on-surface transition bg-transparent border-none cursor-pointer flex items-center justify-center"
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <h2 className="text-xl font-bold text-primary">{selectedTemplate.name}</h2>
                <p className="text-xs text-on-surface-variant">Configure variables, add clauses, and review the live draft</p>
              </div>
            </div>

            <form onSubmit={handleGenerateDraft} className="flex flex-col gap-6">
              
              {/* General Contract Fields */}
              <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col gap-4">
                <h3 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider">1. Contract General Details</h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-on-surface-variant">
                      Contract Title <span className="text-error">*</span>
                    </label>
                    <input 
                      type="text" 
                      name="title"
                      value={contractDetails.title}
                      onChange={handleDetailsChange}
                      placeholder="e.g. Lexington Consulting SLA"
                      className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                    />
                    {formErrors.title && <span className="text-xs text-error">{formErrors.title}</span>}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-on-surface-variant">
                      Linked Practice Matter <span className="text-error">*</span>
                    </label>
                    <select 
                      name="matter_id"
                      value={contractDetails.matter_id}
                      onChange={handleDetailsChange}
                      className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                    >
                      {matters.map(m => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-on-surface-variant">
                      Counterparty Signer Name <span className="text-error">*</span>
                    </label>
                    <input 
                      type="text" 
                      name="counterparty_name"
                      value={contractDetails.counterparty_name}
                      onChange={handleDetailsChange}
                      placeholder="e.g. Arthur Harrison"
                      className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                    />
                    {formErrors.counterparty_name && <span className="text-xs text-error">{formErrors.counterparty_name}</span>}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-on-surface-variant">
                      Counterparty Email <span className="text-error">*</span>
                    </label>
                    <input 
                      type="email" 
                      name="counterparty_email"
                      value={contractDetails.counterparty_email}
                      onChange={handleDetailsChange}
                      placeholder="e.g. arthur.harrison@gmail.com"
                      className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                    />
                    {formErrors.counterparty_email && <span className="text-xs text-error">{formErrors.counterparty_email}</span>}
                  </div>
                </div>
              </div>

              {/* Dynamic Variable Template Fields */}
              {(selectedTemplate.id !== 'custom' || templateFields.length > 0) && (
                <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col gap-4">
                  <h3 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider">2. Template Variables</h3>
                
                {templateFields.length > 0 ? (
                  <div className="grid grid-cols-1 gap-4">
                    {templateFields.map(field => {
                      const isRequired = field.is_required;
                      return (
                        <div key={field.id} className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold text-on-surface-variant">
                            {field.display_label} {isRequired && <span className="text-error">*</span>}
                          </label>
                          
                          {field.field_type === 'select' ? (
                            <select
                              value={variablesForm[field.token_name] || ""}
                              onChange={(e) => handleVariableChange(field.token_name, e.target.value)}
                              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                            >
                              <option value="">Select option...</option>
                              {field.options_json && field.options_json.options && field.options_json.options.map((opt: string) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : (
                            <input 
                              type={field.field_type} 
                              value={variablesForm[field.token_name] || ""}
                              onChange={(e) => handleVariableChange(field.token_name, e.target.value)}
                              placeholder={`Enter ${field.display_label.toLowerCase()}`}
                              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                            />
                          )}

                          {formErrors[field.token_name] && (
                            <span className="text-xs text-error">{formErrors[field.token_name]}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-on-surface-variant/70">No custom token parameters required for this draft template.</p>
                )}
              </div>
              )}

              {/* Add Clauses & Custom Clauses */}
              <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col gap-5">
                <div>
                  <h3 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider">3. Add Clauses & Custom Clauses</h3>
                  <p className="text-[11px] text-on-surface-variant/75 mt-1 leading-snug">
                    Search and select standard clauses to append to the agreement body, or create your own custom clauses to reuse across all templates.
                  </p>
                </div>

                {/* Dropdown Select Search Input */}
                <div className="relative">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        placeholder="Search standard and custom clauses (e.g. Term, Duties)..."
                        value={clauseSearchQuery}
                        onChange={(e) => {
                          setClauseSearchQuery(e.target.value);
                          setDropdownOpen(true);
                        }}
                        onFocus={() => setDropdownOpen(true)}
                        className="w-full bg-surface border border-outline-variant rounded-lg p-2.5 pr-12 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition placeholder-on-surface-variant/50"
                      />
                      {clauseSearchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setClauseSearchQuery("");
                            setDropdownOpen(false);
                          }}
                          className="absolute right-3 top-2.5 text-on-surface-variant hover:text-on-surface bg-transparent border-none cursor-pointer text-xs"
                        >
                          ✕
                        </button>
                      )}
                      
                      {dropdownOpen && (
                        <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-60 overflow-y-auto bg-surface border border-outline-variant rounded-lg shadow-2xl p-2 flex flex-col gap-1">
                          <div className="flex justify-between items-center px-2 py-1 border-b border-outline-variant mb-1">
                            <span className="text-[9px] text-on-surface-variant uppercase font-bold tracking-wider">Select Clause to Add</span>
                            <button 
                              type="button" 
                              onClick={() => setDropdownOpen(false)} 
                              className="text-[9px] text-primary hover:opacity-80 font-bold uppercase tracking-wider bg-transparent border-none cursor-pointer"
                            >
                              Done
                            </button>
                          </div>
                          
                          {filteredClauses.length > 0 ? (
                            filteredClauses.map((clause) => {
                              const isSelected = selectedKeys.includes(clause.key);
                              return (
                                <button
                                  key={clause.key}
                                  type="button"
                                  onClick={() => {
                                    if (!isSelected) handleAddClause(clause.key);
                                    setClauseSearchQuery("");
                                    setDropdownOpen(false);
                                  }}
                                  disabled={isSelected}
                                  className={`w-full text-left p-2 rounded-md transition text-xs flex justify-between items-center border-none cursor-pointer ${
                                    isSelected 
                                      ? 'bg-surface-container text-on-surface-variant/40 cursor-not-allowed' 
                                      : 'hover:bg-surface-container-low text-on-surface bg-transparent'
                                  }`}
                                >
                                  <div className="truncate pr-4">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-semibold block truncate">{clause.label}</span>
                                      {clause.isCustom && (
                                        <span className="bg-primary-container text-on-primary-container border border-primary-container/20 px-1 py-0.2 rounded text-[8px] uppercase tracking-wider font-bold">
                                          Custom
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] text-on-surface-variant block truncate max-w-[320px] mt-0.5">
                                      {clause.description || clause.text.split('\n')[1] || clause.text}
                                    </span>
                                  </div>
                                  {isSelected && (
                                    <span className="text-[9px] bg-primary-container text-on-primary-container border border-primary-container/20 px-2 py-0.5 rounded-full font-bold uppercase shrink-0">
                                      Added
                                    </span>
                                  )}
                                </button>
                              );
                            })
                          ) : (
                            <div className="text-center py-4 text-on-surface-variant/70 text-xs">
                              No matching clauses found.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCustomClause(null);
                        setCustomClauseForm({ keyword: "", bodyText: "" });
                        setClauseModalOpen(true);
                      }}
                      className="bg-primary-container/20 hover:bg-primary-container/40 border border-primary/30 hover:border-primary text-primary font-semibold text-xs px-4 rounded-lg transition shrink-0 cursor-pointer"
                    >
                      + Create Custom Clause
                    </button>
                  </div>
                </div>

                {/* Selected Clauses Checkboxes / Variable Inputs */}
                <div className="flex flex-col gap-3">
                  <span className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider">
                    Selected Clauses ({selectedKeys.length})
                  </span>

                  {selectedKeys.length > 0 ? (
                    <div className="flex flex-col gap-3">
                      {selectedKeys.map((key) => {
                        const clause = allAvailableClauses.find(c => c.key === key);
                        if (!clause) return null;
                        
                        return (
                          <div 
                            key={key} 
                            className="bg-surface border border-outline-variant rounded-xl p-4 transition hover:border-primary/30"
                          >
                            <div className="flex justify-between items-start">
                              <div className="truncate pr-4">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-on-surface block truncate">{clause.label}</span>
                                  {clause.isCustom ? (
                                    <span className="bg-primary-container text-on-primary-container border border-primary-container/20 px-2 py-0.5 rounded text-[8px] uppercase tracking-wider font-bold">
                                      Custom Clause
                                    </span>
                                  ) : (
                                    <span className="bg-surface-container text-on-surface-variant px-2 py-0.5 rounded text-[8px] uppercase tracking-wider font-semibold">
                                      Standard
                                    </span>
                                  )}
                                </div>
                                {clause.description && (
                                  <p className="text-[10px] text-on-surface-variant mt-1 truncate max-w-[350px]">{clause.description}</p>
                                )}
                              </div>
                              
                              <div className="flex gap-2.5 items-center">
                                {clause.isCustom && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCustomClause(clause);
                                      setCustomClauseForm({
                                        keyword: clause.keyword || "",
                                        bodyText: clause.bodyTextOnly || ""
                                      });
                                      setClauseModalOpen(true);
                                    }}
                                    className="text-[10px] font-bold uppercase tracking-wider text-primary hover:opacity-85 transition bg-transparent border-none cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveClause(key)}
                                  className="text-[10px] font-bold uppercase tracking-wider text-error hover:opacity-85 transition bg-transparent border-none cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                            
                            {/* Clause variables */}
                            {clause.variables && clause.variables.length > 0 && (
                              <div className="mt-4 pt-3 border-t border-outline-variant grid grid-cols-1 md:grid-cols-2 gap-3">
                                {clause.variables.map((v: any) => (
                                  <div key={v.key} className="flex flex-col gap-1">
                                    <label className="text-[10px] font-semibold text-on-surface-variant">
                                      {v.label}
                                    </label>
                                    <input 
                                      type={v.type}
                                      value={variablesForm[v.key] || ""}
                                      onChange={(e) => handleVariableChange(v.key, e.target.value)}
                                      placeholder={v.placeholder}
                                      className="bg-surface border border-outline-variant rounded-lg p-2 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition w-full placeholder-on-surface-variant/40"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center py-6 border border-dashed border-outline-variant rounded-xl text-on-surface-variant/60 text-xs">
                      No clauses selected. Search and add clauses from the dropdown above.
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5 mt-3">
                  <label className="text-xs font-semibold text-on-surface-variant">
                    Agreement Draft Body (Manual Editing Allowed)
                  </label>
                  <RichTextEditor
                    value={bodyOverrideText}
                    onChange={setBodyOverrideText}
                    placeholder="Enter manual clauses or customise template content here..."
                  />
                  {formErrors.bodyOverrideText && (
                    <span className="text-xs text-error mt-1">{formErrors.bodyOverrideText}</span>
                  )}
                </div>
              </div>

              {/* Global Letterhead Upload Card */}
              <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col gap-4">
                <div>
                  <h3 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider">4. Global Letterhead Settings</h3>
                  <p className="text-[11px] text-on-surface-variant/75 mt-1 leading-snug">
                    Upload a custom letterhead logo image to be embedded at the top of all generated documents and previews.
                  </p>
                </div>
                
                <div className="flex flex-col md:flex-row items-center gap-4">
                  {letterheadInfo.exists ? (
                    <div className="flex flex-col items-center gap-2 bg-surface p-4 rounded-xl border border-outline-variant w-full md:w-auto">
                      <img 
                        src={letterheadInfo.url || ""} 
                        alt="Letterhead Logo" 
                        className="max-h-16 max-w-[200px] object-contain rounded" 
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirm("Are you sure you want to remove the custom letterhead?")) {
                            const res = await fetch("/api/clm/settings/letterhead", { method: "DELETE" });
                            if (res.ok) {
                              setLetterheadInfo({ exists: false, url: null });
                            }
                          }
                        }}
                        className="text-[10px] text-error hover:text-error/80 font-semibold underline mt-1 bg-transparent border-none cursor-pointer"
                      >
                        Remove Logo
                      </button>
                    </div>
                  ) : (
                    <div className="w-full">
                      <input 
                        type="file" 
                        accept="image/*"
                        id="letterhead-file-input"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          
                          const formData = new FormData();
                          formData.append("file", file);
                          
                          try {
                            const res = await fetch("/api/clm/settings/letterhead", {
                              method: "POST",
                              body: formData
                            });
                            if (res.ok) {
                              const data = await res.json();
                              setLetterheadInfo(data);
                            } else {
                              alert("Failed to upload letterhead logo.");
                            }
                          } catch (err) {
                            console.error(err);
                            alert("Upload error.");
                          }
                        }}
                      />
                      <label 
                        htmlFor="letterhead-file-input"
                        className="border border-dashed border-outline-variant hover:border-primary/50 rounded-xl p-6 flex flex-col items-center justify-center cursor-pointer hover:bg-surface-container-low transition w-full"
                      >
                        <Upload size={18} className="text-on-surface-variant mb-2" />
                        <span className="text-xs text-on-surface font-medium">Select logo image to upload</span>
                        <span className="text-[10px] text-on-surface-variant/60 mt-1">Supports PNG, JPG (Recommended width: ~300px)</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="bg-primary text-on-primary font-semibold py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition hover:opacity-90 disabled:opacity-50 shadow-md mt-4 w-full border-none cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Generating Draft...
                  </>
                ) : (
                  <>
                    Generate Draft
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Right panel: Live Preview */}
          <div className="lg:col-span-5 bg-surface border border-outline-variant rounded-2xl p-6 flex flex-col gap-4 sticky top-6 h-[85vh] shadow-sm">
            <div>
              <h2 className="text-md font-bold text-primary flex items-center gap-2">
                <FileText className="text-primary shrink-0" size={18} />
                Live Draft Preview
              </h2>
              <p className="text-[11px] text-on-surface-variant mt-1 leading-snug">
                Real-time preview of the customized contract layout. Mimics final Word & PDF styles.
              </p>
            </div>

            <div className="flex-1 bg-white border border-slate-200 rounded-xl p-8 overflow-y-auto font-sans text-xs leading-relaxed text-slate-800 select-text selection:bg-primary/10 shadow-md relative">
              {/* Letterhead Logo Header */}
              {letterheadInfo.exists ? (
                <div className="flex flex-col items-center mb-2">
                  <img 
                    src={letterheadInfo.url || ""} 
                    alt="Letterhead Logo" 
                    className="max-h-16 max-w-[240px] object-contain" 
                  />
                  <p className="text-[9px] text-slate-400 font-mono mt-2">
                    Date Generated: {new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                  </p>
                </div>
              ) : (
                <div className="text-center mb-2 flex flex-col gap-1">
                  <div className="font-extrabold text-[12px] text-[#031635] tracking-wide uppercase">
                    LEXDOCX ENTERPRISE LEGAL ARCHITECTURE
                  </div>
                  <div className="italic text-[9px] text-[#bd8a12] font-semibold">
                    FIRM LETTERHEAD & LEGAL PRECEDE
                  </div>
                  <div className="text-[8px] text-slate-500">
                    Date Generated: {new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                  </div>
                </div>
              )}
              
              {/* Divider line */}
              <div className="border-b border-2 border-[#bd8a12] mb-6 mx-auto w-full"></div>

              {/* Title */}
              <div className="text-center font-bold text-[13px] uppercase text-[#031635] tracking-wider mb-6">
                {contractDetails.title || "UNRESOLVED DRAFT TITLE"}
              </div>

              {(() => {
                const previewHtml = compilePreviewText(bodyOverrideText, variablesForm);
                if (previewHtml.includes("<") && previewHtml.includes(">")) {
                  return (
                    <div 
                      className="flex flex-col gap-4 font-serif text-[11px] leading-relaxed text-slate-800"
                      dangerouslySetInnerHTML={{ __html: previewHtml }}
                    />
                  );
                } else {
                  return (
                    <div className="flex flex-col gap-4 font-serif text-[11px] leading-relaxed text-slate-800 whitespace-pre-wrap">
                      {previewHtml.split("\n").map((line, index) => {
                        const lineStr = line.trim();
                        if (!lineStr) return null;
                        const isHeader = lineStr.startsWith("SECTION") || lineStr.startsWith("ARTICLE") || (lineStr.length < 60 && lineStr.endsWith(":"));
                        return (
                          <p key={index} className={isHeader ? "font-bold text-[#031635] text-[11px] mt-2 font-sans" : "indent-4"}>
                            {lineStr}
                          </p>
                        );
                      })}
                    </div>
                  );
                }
              })()}

              {/* Signature block */}
              <div className="mt-12 pt-6 border-t border-slate-200">
                <p className="font-bold text-[10px] text-slate-800 mb-4 font-sans">
                  IN WITNESS WHEREOF, the parties hereto have executed this Agreement:
                </p>
                <div className="grid grid-cols-2 gap-8 text-[9px] text-slate-700 font-sans">
                  <div>
                    <p className="font-bold text-slate-800">PARTY A (LexDocx Firm Representative):</p>
                    <p className="mt-6 border-b border-slate-300 pb-1 italic text-slate-400">Signature: __________________________</p>
                    <p className="mt-2 font-medium">Name: Marcus Thorne</p>
                    <p className="mt-1 border-b border-slate-300 pb-1 italic text-slate-400">Date: ____________________</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-800">PARTY B (Counterparty / Client):</p>
                    <p className="mt-6 border-b border-slate-300 pb-1 italic text-slate-400">Signature: __________________________</p>
                    <p className="mt-2 font-medium">Name: {contractDetails.counterparty_name || "[Counterparty Name]"}</p>
                    <p className="mt-1 border-b border-slate-300 pb-1 italic text-slate-400">Date: ____________________</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: GENERATE & REVIEW */}
      {step === 3 && draftingContract && (
        <div className="max-w-3xl mx-auto bg-surface border border-outline-variant rounded-2xl p-8 flex flex-col gap-8 shadow-md">
          
          <div className="border-b border-outline-variant pb-4">
            <h2 className="text-2xl font-bold text-primary flex items-center gap-2">
              <FileCheck className="text-primary" />
              Draft Document Generated
            </h2>
            <p className="text-sm text-on-surface-variant mt-1">Review the metadata profile and file generated by the CLM engine.</p>
          </div>

          {submittedForApproval ? (
            <div className="bg-green-50 border border-green-200 text-green-800 p-6 rounded-xl flex items-start gap-4">
              <CheckCircle size={24} className="text-green-600 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-lg mb-1">Draft Locked & Dispatched</h3>
                <p className="text-sm text-green-700 leading-relaxed">
                  The generated contract draft has been locked against modifications and dispatched to the Lead Partner for formal review and signing approval.
                </p>
                <div className="mt-4 flex gap-4">
                  <Link 
                    href="/firm/contracts" 
                    className="bg-green-600 hover:bg-green-700 text-white text-xs font-semibold py-2 px-4 rounded border-none transition text-decoration-none"
                  >
                    View All Contracts
                  </Link>
                  <button 
                    onClick={() => {
                      setStep(1);
                      setSubmittedForApproval(false);
                      setDraftingContract(null);
                      setSelectedKeys([]);
                      setContractDetails({
                        title: "",
                        matter_id: matters[0]?.id || SEEDED_MATTERS[0].id,
                        counterparty_name: "",
                        counterparty_email: ""
                      });
                    }}
                    className="text-xs text-green-600 hover:text-green-700 font-semibold transition bg-transparent border-none cursor-pointer"
                  >
                    Draft Another Document
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-surface-container-low/50 border border-outline-variant p-6 rounded-xl">
                <div>
                  <h3 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider mb-3">Matter Details</h3>
                  <div className="flex flex-col gap-2">
                    <div>
                      <p className="text-xs text-on-surface-variant">Document Title</p>
                      <p className="text-sm font-semibold text-on-surface">{draftingContract.title}</p>
                    </div>
                    <div>
                      <p className="text-xs text-on-surface-variant">Linked Case / Matter ID</p>
                      <p className="text-sm font-semibold text-on-surface">{contractDetails.matter_id}</p>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider mb-3">Counterparty Signer</h3>
                  <div className="flex flex-col gap-2">
                    <div>
                      <p className="text-xs text-on-surface-variant">Name</p>
                      <p className="text-sm font-semibold text-on-surface">{draftingContract.counterparty_name || contractDetails.counterparty_name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-on-surface-variant">Email Address</p>
                      <p className="text-sm font-semibold text-on-surface">{draftingContract.counterparty_email || contractDetails.counterparty_email}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 border-t border-outline-variant pt-6">
                {/* Download — use document_path stored in the contract */}
                {(draftingContract.document_path || draftingContract.download_url) ? (
                  <a 
                    href={`/api/clm/contracts/${draftingContract.id}/download?token=${token}`}
                    className="bg-surface hover:bg-surface-container-low text-on-surface border border-outline-variant font-semibold py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition no-underline shadow-sm"
                    download
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Download size={18} />
                    Download Generated .docx
                  </a>
                ) : (
                  <span className="text-xs text-on-surface-variant italic self-center">Document generation in progress…</span>
                )}

                {selectedTemplate?.id === 'custom' && (
                  <button
                    type="button"
                    onClick={() => setShowSaveTemplateModal(true)}
                    className="bg-surface hover:bg-surface-container-low text-primary border border-outline-variant font-semibold py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
                  >
                    <Layers size={18} />
                    Save as Template
                  </button>
                )}

                <button
                  onClick={handleSubmitApproval}
                  disabled={loading}
                  className="bg-primary text-on-primary font-semibold py-3 px-6 rounded-xl flex-1 flex items-center justify-center gap-2 transition hover:opacity-90 disabled:opacity-50 shadow-md border-none cursor-pointer"
                >
                  {loading ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <>
                      <Send size={18} />
                      Submit for Approval
                    </>
                  )}
                </button>
              </div>
            </>
          )}

        </div>
      )}

      {/* Save Template Modal */}
      {showSaveTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-surface border border-outline-variant rounded-2xl p-6 w-full max-w-lg shadow-2xl flex flex-col gap-4 animate-in fade-in zoom-in duration-200">
            <div>
              <h3 className="text-lg font-bold text-primary flex items-center gap-2">
                <Layers className="text-primary" size={20} />
                Save Contract as Template
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Save this custom draft as a reusable template. It will be saved under the "Custom" category with the current body text.
              </p>
            </div>

            {saveTemplateSuccess ? (
              <div className="bg-green-50 border border-green-200 text-green-800 p-4 rounded-xl flex items-center gap-3">
                <CheckCircle size={20} className="text-green-600 shrink-0" />
                <span className="text-xs font-semibold">Template saved successfully!</span>
              </div>
            ) : (
              <form onSubmit={handleSaveAsTemplate} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-on-surface-variant">Template Name <span className="text-error">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Standard NDA (Custom)"
                    value={newTemplateName}
                    onChange={(e) => setNewTemplateName(e.target.value)}
                    className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition placeholder-on-surface-variant/40"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-on-surface-variant">Description</label>
                  <textarea
                    rows={3}
                    placeholder="Provide a brief description of what this template is for..."
                    value={newTemplateDesc}
                    onChange={(e) => setNewTemplateDesc(e.target.value)}
                    className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition leading-relaxed placeholder-on-surface-variant/40"
                  />
                </div>

                <div className="flex justify-end gap-3 mt-2 border-t border-outline-variant pt-4">
                  <button
                    type="button"
                    disabled={saveTemplateLoading}
                    onClick={() => {
                      setShowSaveTemplateModal(false);
                      setNewTemplateName("");
                      setNewTemplateDesc("");
                    }}
                    className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant font-semibold text-xs py-2 px-4 rounded-lg border border-outline-variant transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saveTemplateLoading}
                    className="bg-primary text-on-primary font-semibold text-xs py-2 px-4 rounded-lg border-none transition cursor-pointer flex items-center gap-1.5"
                  >
                    {saveTemplateLoading ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        Saving...
                      </>
                    ) : (
                      "Save Template"
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Custom Clause Modal */}
      {clauseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-surface border border-outline-variant rounded-2xl p-6 w-full max-w-lg shadow-2xl flex flex-col gap-4 animate-in fade-in zoom-in duration-200">
            <div>
              <h3 className="text-lg font-bold text-primary">
                {editingCustomClause ? "Edit Custom Clause" : "Create Custom Clause"}
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Define standard language and keywords. Any tokens wrapped in double curly braces (e.g. <code>{"{{variable_name}}"}</code>) will automatically become dynamic input fields in the wizard.
              </p>
            </div>

            <form onSubmit={handleSaveCustomClause} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-on-surface-variant">Keyword / Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Governing Law"
                  value={customClauseForm.keyword}
                  onChange={(e) => setCustomClauseForm(prev => ({ ...prev, keyword: e.target.value }))}
                  className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition placeholder-on-surface-variant/40"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-on-surface-variant">Clause Body Text</label>
                <textarea
                  required
                  rows={6}
                  placeholder="e.g. This agreement shall be governed by and construed in accordance with the laws of the State of {{governing_state}} without giving effect to any choice of law principles."
                  value={customClauseForm.bodyText}
                  onChange={(e) => setCustomClauseForm(prev => ({ ...prev, bodyText: e.target.value }))}
                  className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs font-mono text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition leading-relaxed placeholder-on-surface-variant/40"
                />
              </div>

              <div className="flex justify-end gap-3 mt-2 border-t border-outline-variant pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setClauseModalOpen(false);
                    setEditingCustomClause(null);
                    setCustomClauseForm({ keyword: "", bodyText: "" });
                  }}
                  className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant font-semibold text-xs py-2 px-4 rounded-lg border border-outline-variant transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-primary text-on-primary font-semibold text-xs py-2 px-4 rounded-lg border-none transition cursor-pointer"
                >
                  {editingCustomClause ? "Save Changes" : "Create Clause"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  </main>
</>
  );
}

export default function DraftWizardPage() {
  return (
    <React.Suspense fallback={
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <Loader2 size={40} className="text-primary animate-spin" />
      </div>
    }>
      <DraftWizard />
    </React.Suspense>
  );
}
