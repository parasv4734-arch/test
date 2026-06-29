"use client";

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/lib/store/authStore';
import HeaderStopwatch from "@/components/HeaderStopwatch";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import { useUIStore } from "@/lib/store/uiStore";
import { useToast } from "@/components/Toast";
import {
  FileText, Plus, Search, Filter, RefreshCw,
  Clock, CheckCircle, AlertTriangle, Archive,
  Send, Eye, Download, ShieldAlert,
  FileCheck, Loader2, X, Trash2, ChevronRight, Upload
} from 'lucide-react';

// ─── CONSTANTS ───────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode; bg: string }> = {
  Drafting: {
    label: "Drafting",
    color: "text-blue-700",
    bg: "bg-blue-50 border-blue-200",
    icon: <FileText size={13} className="text-blue-600" />,
  },
  Pending_Partner_Approval: {
    label: "Pending Approval",
    color: "text-amber-700",
    bg: "bg-amber-50 border-amber-200",
    icon: <Clock size={13} className="text-amber-600" />,
  },
  Dispatched_For_Esign: {
    label: "Sent for Signing",
    color: "text-purple-700",
    bg: "bg-purple-50 border-purple-200",
    icon: <Send size={13} className="text-purple-600" />,
  },
  Reviewed: {
    label: "Reviewed (Suggested Changes)",
    color: "text-rose-700",
    bg: "bg-rose-50 border-rose-200",
    icon: <AlertTriangle size={13} className="text-rose-600" />,
  },
  Executed: {
    label: "Executed",
    color: "text-green-700",
    bg: "bg-green-50 border-green-200",
    icon: <CheckCircle size={13} className="text-green-600" />,
  },
  Archived: {
    label: "Archived",
    color: "text-slate-600",
    bg: "bg-slate-50 border-slate-200",
    icon: <Archive size={13} className="text-slate-500" />,
  },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? {
    label: status,
    color: "text-slate-400",
    bg: "bg-slate-900 border-slate-700",
    icon: <FileText size={13} />,
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${cfg.bg} ${cfg.color}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

function ContractCard({
  contract, onApprove, onDelete, onAgree, onDisagree, isAdmin, approving, deleting, loadingAgreeFetch
}: {
  contract: any;
  onApprove: (id: string) => void;
  onDelete: (id: string) => void;
  onAgree: (contract: any) => void;
  onDisagree: (contract: any) => void;
  isAdmin: boolean;
  approving: string | null;
  deleting: string | null;
  loadingAgreeFetch: string | null;
}) {
  const { token } = useAuthStore();
  const createdDate = contract.created_at
    ? new Date(contract.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "—";

  const matterName = contract.matter_name || contract.matter_id;
  const caseNumber = contract.matter_case_number || "";
  const templateName = contract.template_name || "Custom Draft";

  return (
    <div className="group bg-surface border border-outline-variant hover:border-primary/50 rounded-2xl p-5 md:p-6 transition-all duration-200 hover:shadow-md flex flex-col gap-4 justify-between min-h-[250px] relative">
      <div>
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <FileCheck size={16} className="text-primary shrink-0" />
              <h3 className="font-bold text-primary text-sm truncate">{contract.title}</h3>
            </div>
            <p className="text-xs text-on-surface-variant">
              ID: <span className="font-mono text-on-surface-variant/80">{String(contract.id).slice(0, 8)}…</span>
            </p>
          </div>
          <StatusBadge status={contract.status} />
        </div>

        {/* Meta grid */}
        <div className="grid grid-cols-2 gap-3 bg-surface-container-lowest rounded-xl p-3 border border-outline-variant">
          <div>
            <p className="text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold mb-0.5">Counterparty</p>
            <p className="text-xs font-semibold text-on-surface truncate">{contract.counterparty_name}</p>
          </div>
          <div>
            <p className="text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold mb-0.5">Created</p>
            <p className="text-xs font-semibold text-on-surface">{createdDate}</p>
          </div>
          <div>
            <p className="text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold mb-0.5">Template</p>
            <p className="text-xs font-semibold text-on-surface-variant truncate">{templateName}</p>
          </div>
          <div>
            <p className="text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold mb-0.5">Matter</p>
            <p className="text-xs font-semibold text-on-surface-variant truncate">
              {caseNumber ? `[${caseNumber}] ` : ""}{matterName}
            </p>
          </div>
        </div>

        {/* Suggested Changes display for Reviewed status */}
        {contract.status === "Reviewed" && contract.suggested_changes && (
          <div className="bg-error-container/20 border border-error-container/40 rounded-xl p-3.5 text-xs flex flex-col gap-1.5 w-full mt-3">
            <span className="font-bold text-error uppercase tracking-wider text-[10px] flex items-center gap-1.5">
              <AlertTriangle size={12} className="text-error animate-pulse" /> Client Suggested Changes:
            </span>
            <p className="text-on-surface leading-relaxed font-mono whitespace-pre-wrap">{contract.suggested_changes}</p>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-outline-variant mt-4">
        {/* View / Redline Review */}
        <Link
          href={`/firm/review/${contract.id}`}
          className="flex items-center gap-1.5 text-xs font-semibold text-on-primary-container hover:text-white bg-primary-container hover:bg-primary border border-outline px-3 py-1.5 rounded-lg transition"
        >
          <Eye size={13} />
          Review
        </Link>

        {contract.status === "Drafting" && (
          <Link
            href={`/firm/draft?contractId=${contract.id}`}
            className="flex items-center gap-1.5 text-xs font-semibold text-on-secondary-container hover:text-white bg-secondary-container hover:bg-secondary border border-outline px-3 py-1.5 rounded-lg transition"
          >
            <FileText size={13} />
            Continue Drafting
          </Link>
        )}

        {/* Approve (Admin, pending only) */}
        {isAdmin && contract.status === "Pending_Partner_Approval" && (
          <button
            onClick={() => onApprove(contract.id)}
            disabled={approving === contract.id}
            className="flex items-center gap-1.5 text-xs font-semibold text-amber-750 hover:text-white bg-amber-50 hover:bg-amber-600 border border-amber-200 px-3 py-1.5 rounded-lg transition disabled:opacity-50 cursor-pointer"
          >
            {approving === contract.id ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
            Approve
          </button>
        )}

        {/* Agree / Decline for Reviewed status */}
        {contract.status === "Reviewed" && (
          <div className="flex gap-2">
            <button
              onClick={() => onAgree(contract)}
              disabled={loadingAgreeFetch === contract.id}
              className="flex items-center gap-1.5 text-xs font-semibold text-green-700 hover:text-white bg-green-50 hover:bg-green-600 border border-green-200 px-3 py-1.5 rounded-lg transition disabled:opacity-50 cursor-pointer"
            >
              {loadingAgreeFetch === contract.id ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <CheckCircle size={13} />
              )}
              Agree & Edit
            </button>
            <button
              onClick={() => onDisagree(contract)}
              className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200 px-3 py-1.5 rounded-lg transition cursor-pointer"
            >
              <X size={13} />
              Decline
            </button>
          </div>
        )}

        {/* Download */}
        {contract.document_path && (
          <a
            href={`/api/clm/contracts/${contract.id}/download?token=${token}`}
            download
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant hover:text-on-surface bg-surface border border-outline-variant px-3 py-1.5 rounded-lg transition no-underline"
          >
            <Download size={13} />
            Download
          </a>
        )}

        {/* Delete (Admin or owner, drafting only) */}
        {(isAdmin || contract.status === "Drafting") && (
          <button
            onClick={() => onDelete(contract.id)}
            disabled={deleting === contract.id}
            className="flex items-center gap-1.5 text-xs font-semibold text-error hover:bg-error-container/20 border border-outline-variant px-3 py-1.5 rounded-lg transition disabled:opacity-50 ml-auto cursor-pointer"
          >
            {deleting === contract.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
          </button>
        )}
      </div>
    </div>
  );
}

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

function ContractsList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const matterParam = searchParams ? searchParams.get("matter") : null;

  const { token, role, initialized } = useAuthStore();
  const [contracts, setContracts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [approving, setApproving] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Revisions feedback state
  const [agreeContract, setAgreeContract] = useState<any | null>(null);
  const [editedBodyTemplate, setEditedBodyTemplate] = useState('');

  // Upload own draft states
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [matters, setMatters] = useState<any[]>([]);
  const [uploadForm, setUploadForm] = useState({
    title: "",
    matter_id: "",
    counterparty_name: "",
    counterparty_email: "",
    file: null as File | null
  });

  // Fetch matters/cases for the dropdown
  useEffect(() => {
    if (!token) return;
    async function fetchMatters() {
      try {
        const res = await fetch('/api/cases', {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            setMatters(data.map((c: any) => ({
              id: c.id,
              name: `[${c.caseNumber}] ${c.name}`
            })));
            if (data.length > 0) {
              setUploadForm(prev => ({ ...prev, matter_id: data[0].id }));
            }
          }
        }
      } catch (err) {
        console.error("Failed to fetch cases:", err);
      }
    }
    fetchMatters();
  }, [token]);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadForm.title.trim() || !uploadForm.matter_id || !uploadForm.counterparty_name.trim() || !uploadForm.counterparty_email.trim() || !uploadForm.file) {
      showToast("Please fill in all fields and select a file.", "error");
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("title", uploadForm.title);
      formData.append("matter_id", uploadForm.matter_id);
      formData.append("counterparty_name", uploadForm.counterparty_name);
      formData.append("counterparty_email", uploadForm.counterparty_email);
      formData.append("file", uploadForm.file);

      const res = await fetch("/api/clm/contracts/upload-draft", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Upload failed");
      }

      const contract = await res.json();
      showToast("Custom draft uploaded and parsed successfully.", "success");
      setShowUploadModal(false);
      
      // Reset form
      setUploadForm({
        title: "",
        matter_id: matters[0]?.id || "",
        counterparty_name: "",
        counterparty_email: "",
        file: null
      });

      // Redirect to Draft Wizard to edit
      router.push(`/firm/draft?contractId=${contract.id}`);
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setUploading(false);
    }
  };
  const [loadingAgreeFetch, setLoadingAgreeFetch] = useState<string | null>(null);
  const [submittingAgree, setSubmittingAgree] = useState(false);

  const { showToast: showGlobalToast } = useToast();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    showGlobalToast(msg, type === "success" ? "check_circle" : "error", type);
  };

  const fetchContracts = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const url = matterParam 
        ? `/api/clm/contracts?matter_id=${matterParam}` 
        : "/api/clm/contracts";
        
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to load contracts");
      }
      const data = await res.json();
      setContracts(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, matterParam]);

  // Auth Guard
  useEffect(() => {
    if (initialized) {
      if (!token) {
        router.push("/login");
      } else {
        setIsAdmin(role === "ADMIN");
      }
    }
  }, [initialized, token, role, router]);

  // Initial Fetch
  useEffect(() => {
    if (token) {
      fetchContracts();
    }
  }, [fetchContracts, token]);

  const handleApprove = async (contractId: string) => {
    setApproving(contractId);
    try {
      const res = await fetch(`/api/clm/contracts/${contractId}/approve`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Approval failed");
      }
      showToast("Contract approved & dispatched for e-signing.", "success");
      fetchContracts();
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setApproving(null);
    }
  };

  const handleAgreeClick = async (contract: any) => {
    setLoadingAgreeFetch(contract.id);
    try {
      const res = await fetch(`/api/clm/contracts/${contract.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to fetch contract details");
      const fullContract = await res.json();
      
      const bodyText = fullContract.filled_variables_json?._template_body_override || fullContract.body_template || "";
      
      setAgreeContract(fullContract);
      setEditedBodyTemplate(ensureHtml(bodyText));
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setLoadingAgreeFetch(null);
    }
  };

  const handleAgreeSubmit = async () => {
    if (!agreeContract) return;
    setSubmittingAgree(true);
    try {
      const res = await fetch(`/api/clm/contracts/${agreeContract.id}/agree`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ updated_body_template: editedBodyTemplate }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update contract");
      }
      showToast("Draft updated and sent for signing.", "success");
      setAgreeContract(null);
      fetchContracts();
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setSubmittingAgree(false);
    }
  };

  const handleDisagreeClick = async (contract: any) => {
    if (!confirm(`Are you sure you want to decline changes for "${contract.title}" and send a meeting request to the client?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/clm/contracts/${contract.id}/disagree`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to decline changes");
      }
      showToast("Suggestions declined. Meeting request sent to client.", "success");
      fetchContracts();
    } catch (err: any) {
      showToast(err.message, "error");
    }
  };

  const handleDelete = async (contractId: string) => {
    if (!confirm("Are you sure you want to delete this contract?")) return;
    setDeleting(contractId);
    try {
      const res = await fetch(`/api/clm/contracts/${contractId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Deletion failed");
      }
      showToast("Contract deleted.", "success");
      setContracts(prev => prev.filter(c => c.id !== contractId));
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setDeleting(null);
    }
  };

  const filtered = contracts.filter((c) => {
    const matchSearch =
      !search ||
      c.title?.toLowerCase().includes(search.toLowerCase()) ||
      c.counterparty_name?.toLowerCase().includes(search.toLowerCase()) ||
      c.matter_name?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "All" || c.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const statuses = ["All", ...Object.keys(STATUS_CONFIG)];
  const stats = {
    total: contracts.length,
    drafting: contracts.filter((c) => c.status === "Drafting").length,
    pending: contracts.filter((c) => c.status === "Pending_Partner_Approval").length,
    executed: contracts.filter((c) => c.status === "Executed").length,
  };

  if (!initialized || !token) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center text-primary">
        <Loader2 size={40} className="text-primary animate-spin mb-4" />
        <p className="font-semibold">Loading Contracts Database...</p>
      </div>
    );
  }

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
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">Contracts CLM</h2>
        </div>
        <div className="flex items-center gap-md">
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      <main className={`mt-16 min-h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar flex flex-col bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        <div className="p-gutter flex flex-col gap-md">
          {/* Stats Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: "Total Contracts", value: stats.total, color: "text-primary", bg: "border-outline-variant" },
              { label: "In Drafting", value: stats.drafting, color: "text-blue-600", bg: "border-blue-200" },
              { label: "Pending Approval", value: stats.pending, color: "text-amber-600", bg: "border-amber-200" },
              { label: "Executed", value: stats.executed, color: "text-green-600", bg: "border-green-200" },
            ].map((s) => (
              <div key={s.label} className={`bg-surface border ${s.bg} rounded-xl p-4 text-center shadow-sm`}>
                <p className={`text-3xl font-extrabold ${s.color}`}>{s.value}</p>
                <p className="text-xs text-on-surface-variant mt-1 font-semibold uppercase tracking-wider">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Title / Action bar */}
          <div className="flex justify-between items-end">
            <div>
              <h3 className="font-headline-md text-headline-md text-primary">Contracts Matrix</h3>
              <p className="font-body-sm text-on-surface-variant">View and manage all active, pending, and drafted legal agreements.</p>
            </div>
            <div className="flex items-center gap-xs">
              <button
                onClick={fetchContracts}
                className="bg-surface border border-outline-variant text-on-surface-variant hover:bg-surface-container-low p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center"
                title="Refresh"
              >
                <RefreshCw size={16} />
              </button>
              
              <button
                onClick={() => setShowUploadModal(true)}
                className="bg-surface border border-outline-variant text-on-surface-variant hover:bg-surface-container-low px-md py-xs rounded flex items-center gap-xs font-label-md transition-all shadow-sm border-none cursor-pointer"
              >
                <Upload size={16} /> Upload Draft
              </button>

              <Link
                href={matterParam ? `/firm/draft?matter=${matterParam}` : "/firm/draft"}
                className="bg-primary text-on-primary px-md py-xs rounded flex items-center gap-xs font-label-md hover:opacity-90 transition-all shadow-sm border-none cursor-pointer text-decoration-none"
              >
                <Plus size={16} /> New Contract
              </Link>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by title, counterparty, or matter..."
                className="w-full bg-surface border border-outline-variant rounded-xl pl-9 pr-4 py-2.5 text-sm text-on-surface placeholder-on-surface-variant/50 focus:ring-2 focus:ring-primary/20 outline-none transition"
              />
              {search && (
                <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {statuses.map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                    statusFilter === s
                      ? "bg-primary text-on-primary border-none shadow-sm"
                      : "bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container-low"
                  }`}
                >
                  {s === "All" ? "All" : STATUS_CONFIG[s]?.label ?? s}
                </button>
              ))}
            </div>
          </div>

          {/* Active Matter Filter Alert Banner */}
          {matterParam && (
            <div className="bg-primary-container text-on-primary-container border border-outline/30 p-4 rounded-xl flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-2">
                <Filter size={15} className="text-on-primary-container" />
                <span className="text-sm font-semibold">
                  Filtering by linked case:{" "}
                  <span className="font-bold">
                    {contracts.length > 0
                      ? `${contracts[0].matter_case_number ? `[${contracts[0].matter_case_number}] ` : ""}${contracts[0].matter_name || matterParam}`
                      : `Matter ID ${matterParam}`
                    }
                  </span>
                </span>
              </div>
              <button
                onClick={() => router.push("/firm/contracts")}
                className="text-xs font-bold text-on-primary-container hover:text-white hover:underline transition bg-transparent border-none cursor-pointer"
              >
                Show All Contracts
              </button>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="bg-error-container text-on-error-container border border-error/20 p-4 rounded-xl flex items-center gap-3 shadow-sm">
              <AlertTriangle size={18} className="text-error" />
              <span className="font-medium">{error}</span>
              <button onClick={() => setError(null)} className="ml-auto text-on-error-container hover:opacity-85"><X size={16} /></button>
            </div>
          )}

          {/* Content */}
          {loading ? (
            <div className="flex justify-center items-center py-28 bg-surface border border-outline-variant rounded-2xl shadow-sm">
              <Loader2 size={40} className="text-primary animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-28 text-on-surface-variant border border-dashed border-outline-variant rounded-2xl bg-surface/50">
              <FileText size={48} className="mb-4 text-on-surface-variant/40" />
              <p className="font-semibold text-on-surface mb-1">
                {contracts.length === 0 ? "No contracts yet" : "No contracts match your filters"}
              </p>
              <p className="text-sm text-on-surface-variant mb-5 max-w-xs text-center">
                {contracts.length === 0
                  ? "Draft your first contract using a firm-approved template."
                  : "Try adjusting your search or status filter."}
              </p>
              {contracts.length === 0 && (
                <Link
                  href="/firm/draft"
                  className="flex items-center gap-2 bg-primary text-on-primary font-semibold text-sm px-5 py-2.5 rounded-xl transition hover:opacity-95 text-decoration-none shadow-sm"
                >
                  <Plus size={15} />
                  Draft First Contract
                </Link>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filtered.map((contract) => (
                <ContractCard
                  key={contract.id}
                  contract={contract}
                  onApprove={handleApprove}
                  onDelete={handleDelete}
                  onAgree={handleAgreeClick}
                  onDisagree={handleDisagreeClick}
                  isAdmin={isAdmin}
                  approving={approving}
                  deleting={deleting}
                  loadingAgreeFetch={loadingAgreeFetch}
                />
              ))}
            </div>
          )}

          {/* Edit Modal for Agreeing to Changes */}
          {agreeContract && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
              <div className="bg-surface border border-outline-variant rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-fade-in text-on-surface">
                {/* Modal Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant bg-surface-container-low">
                  <div>
                    <h3 className="font-bold text-primary text-lg">Agree to Revisions & Edit Draft</h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Modifying: <span className="font-semibold text-on-surface">{agreeContract.title}</span>
                    </p>
                  </div>
                  <button
                    onClick={() => setAgreeContract(null)}
                    className="text-on-surface-variant hover:text-on-surface transition bg-transparent border-none cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>
                
                {/* Modal Content */}
                <div className="p-6 overflow-y-auto flex flex-col gap-4 bg-surface">
                  {agreeContract.suggested_changes && (
                    <div className="bg-error-container/20 border border-error-container/40 p-3.5 rounded-xl text-xs flex flex-col gap-1.5">
                      <span className="font-bold text-error uppercase tracking-wider text-[10px]">Client Revisions Request:</span>
                      <p className="text-on-surface leading-relaxed font-mono whitespace-pre-wrap">{agreeContract.suggested_changes}</p>
                    </div>
                  )}
                  
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Contract Body Template</label>
                    <RichTextEditor
                      value={editedBodyTemplate}
                      onChange={setEditedBodyTemplate}
                      placeholder="Edit agreement body..."
                    />
                  </div>
                </div>
                
                {/* Modal Footer */}
                <div className="flex justify-end gap-3 px-6 py-4 border-t border-outline-variant bg-surface-container-low">
                  <button
                    onClick={() => setAgreeContract(null)}
                    className="text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container px-4 py-2 rounded-xl transition bg-surface border border-outline-variant cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAgreeSubmit}
                    disabled={submittingAgree}
                    className="bg-primary hover:opacity-90 text-on-primary font-bold text-xs px-5 py-2.5 rounded-xl flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer border-none"
                  >
                    {submittingAgree ? (
                      <>
                        <Loader2 size={13} className="animate-spin" />
                        Saving & Re-dispatching...
                      </>
                    ) : (
                      "Accept Revisions & Re-Send"
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Upload Own Draft Modal */}
          {showUploadModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
              <div className="bg-surface border border-outline-variant rounded-2xl w-full max-w-lg flex flex-col shadow-2xl overflow-hidden animate-fade-in text-on-surface">
                {/* Modal Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant bg-surface-container-low">
                  <div>
                    <h3 className="font-bold text-primary text-lg">Upload Draft Contract</h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Upload your own contract draft (.docx or .pdf) to edit and review.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowUploadModal(false)}
                    className="text-on-surface-variant hover:text-on-surface transition bg-transparent border-none cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>
                
                {/* Modal Form */}
                <form onSubmit={handleUploadSubmit}>
                  <div className="p-6 flex flex-col gap-4 bg-surface">
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Contract Title</label>
                      <input
                        type="text"
                        required
                        value={uploadForm.title}
                        onChange={e => setUploadForm(prev => ({ ...prev, title: e.target.value }))}
                        placeholder="e.g. Allied Tech Partnership Agreement"
                        className="bg-surface border border-outline-variant text-xs rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-primary/20 text-on-surface"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Linked Case / Matter</label>
                      <select
                        required
                        value={uploadForm.matter_id}
                        onChange={e => setUploadForm(prev => ({ ...prev, matter_id: e.target.value }))}
                        className="bg-surface border border-outline-variant text-xs rounded-lg p-2.5 focus:outline-none text-on-surface"
                      >
                        {matters.map(m => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex flex-col gap-1">
                        <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Counterparty Name</label>
                        <input
                          type="text"
                          required
                          value={uploadForm.counterparty_name}
                          onChange={e => setUploadForm(prev => ({ ...prev, counterparty_name: e.target.value }))}
                          placeholder="e.g. Allied Tech Inc."
                          className="bg-surface border border-outline-variant text-xs rounded-lg p-2.5 focus:outline-none text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Counterparty Email</label>
                        <input
                          type="email"
                          required
                          value={uploadForm.counterparty_email}
                          onChange={e => setUploadForm(prev => ({ ...prev, counterparty_email: e.target.value }))}
                          placeholder="e.g. legal@alliedtech.com"
                          className="bg-surface border border-outline-variant text-xs rounded-lg p-2.5 focus:outline-none text-on-surface"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Draft File (.docx or .pdf)</label>
                      <input
                        type="file"
                        required
                        accept=".docx,.pdf"
                        onChange={e => setUploadForm(prev => ({ ...prev, file: e.target.files?.[0] || null }))}
                        className="text-xs text-on-surface-variant border border-dashed border-outline-variant rounded-lg p-4 cursor-pointer hover:bg-surface-container-low transition"
                      />
                    </div>
                  </div>
                  
                  {/* Modal Footer */}
                  <div className="flex justify-end gap-3 px-6 py-4 border-t border-outline-variant bg-surface-container-low">
                    <button
                      type="button"
                      onClick={() => setShowUploadModal(false)}
                      className="text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container px-4 py-2 rounded-xl transition bg-surface border border-outline-variant cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={uploading}
                      className="bg-primary hover:opacity-90 text-on-primary font-bold text-xs px-5 py-2.5 rounded-xl flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer border-none"
                    >
                      {uploading ? (
                        <>
                          <Loader2 size={13} className="animate-spin" />
                          Uploading & Parsing...
                        </>
                      ) : (
                        <>
                          <Upload size={13} />
                          Upload & Create
                        </>
                      )}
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

export default function ContractsPage() {
  return (
    <React.Suspense fallback={
      <div className="min-h-screen bg-surface flex items-center justify-center text-primary">
        <Loader2 size={40} className="text-primary animate-spin" />
      </div>
    }>
      <ContractsList />
    </React.Suspense>
  );
}
