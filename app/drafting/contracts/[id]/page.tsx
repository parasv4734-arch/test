"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { apiFetch } from '@/lib/apiFetch';
import { 
  Save, Sparkles, Download, FileSignature, ChevronDown, X,
  Send, Loader2, ArrowLeft, FileText, Calendar,
  ShieldCheck, ShieldAlert, MessageSquare, History, BookOpen, Trash2, Plus
} from 'lucide-react';


const STATUS_OPTIONS = [
  "Draft", "InternalReview", "LegalReview", "Negotiation", 
  "PendingSignature", "PartiallyExecuted", "FullyExecuted", 
  "Expired", "Terminated", "Archived"
];

const API_BASE = "http://127.0.0.1:8000";

const formatSummaryItem = (item: any) => {
  if (typeof item === 'object' && item !== null) {
    if ('name' in item && 'role' in item) {
      return `${item.name} (${item.role})${item.entity_type ? ` - ${item.entity_type}` : ''}`;
    }
    if ('description' in item && 'date' in item) {
      return `${item.description}: ${item.date}`;
    }
    return Object.entries(item)
      .map(([k, v]) => `${k.replace("_", " ")}: ${v}`)
      .join(', ');
  }
  return item?.toString() || "";
};

export default function DraftingStudio() {
  const [showClauseModal, setShowClauseModal] = useState(false);
  const [availableClauses, setAvailableClauses] = useState<any[]>([]);
  const params = useParams();
  const router = useRouter();
  const id = params?.id;
  const { token } = useAuthStore();
  const { sidebarCollapsed } = useUIStore();
  const [mounted, setMounted] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isCollapsed = mounted ? sidebarCollapsed : false;


  // Contract Details
  const [contract, setContract] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  // Editor selection state
  const [selectedText, setSelectedText] = useState("");
  const [showFloatingMenu, setShowFloatingMenu] = useState(false);
  const [floatingMenuPos, setFloatingMenuPos] = useState({ top: 0, left: 0 });

  // Right panel tabs
  const [activeTab, setActiveTab] = useState("review"); // 'review' | 'comments' | 'versions' | 'summary'

  // AI Review states
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewResult, setReviewResult] = useState<any>(null);
  const [expandedRiskIdx, setExpandedRiskIdx] = useState<number | null>(null);
  const [expandedSuggestion, setExpandedSuggestion] = useState<any>(null); // position -> replacement suggestion

  // Comments states
  const [comments, setComments] = useState<any[]>([]);
  const [newCommentBody, setNewCommentBody] = useState("");
  const [commentType, setCommentType] = useState("General");

  // Versions states
  const [versions, setVersions] = useState<any[]>([]);
  const [diffModal, setDiffModal] = useState<any>({ isOpen: false, versionNum: null, diffData: null });

  // Summary states
  const [summaryData, setSummaryData] = useState<any>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);

  // Modals / Dropdowns
  const [showDownloadDropdown, setShowDownloadDropdown] = useState(false);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [signatureForm, setSignatureForm] = useState<any>({
    signers: [],
    cover_message: "Please review and execute this agreement.",
    deadline_days: 7
  });

  const fetchContract = useCallback(async () => {
    if (!token || !id) return;
    const { data, error: err } = await apiFetch(`/drafting/contracts/${id}`, { token });
    if (err) { setError(err); setLoading(false); return; }
    setContract(data);
    setNewTitle(data.title);
    setSignatureForm((prev: any) => ({
      ...prev,
      signers: data.parties.map((p: any, idx: number) => ({
        name: p.name,
        email: p.email || "",
        role: p.role || `Party ${idx + 1}`,
        party_index: idx,
        included: true
      }))
    }));
    setLoading(false);
  }, [id, token]);

  const fetchComments = useCallback(async () => {
    if (!token || !id) return;
    const { data } = await apiFetch(`/drafting/contracts/${id}/comments`, { token });
    if (data) setComments(data);
  }, [id, token]);

  const fetchVersions = useCallback(async () => {
    if (!token || !id) return;
    const { data } = await apiFetch(`/drafting/contracts/${id}/versions`, { token });
    if (data) setVersions(data);
  }, [id, token]);

  const fetchReview = useCallback(async () => {
    if (!token || !id) return;
    const { data } = await apiFetch(`/drafting/contracts/${id}/ai-review`, { token });
    if (data?.id) setReviewResult(data);
  }, [id, token]);


  useEffect(() => {
    if (token && id) {
      fetchContract();
      fetchComments();
      fetchVersions();
      fetchReview();
      apiFetch('/drafting/clauses/', { token }).then(({ data }) => {
        if (data) setAvailableClauses(data);
      });
    }
  }, [fetchContract, fetchComments, fetchVersions, fetchReview, token, id]);

  const handleInsertClause = (clause: any) => {
    const textarea = textareaRef.current;
    if (!textarea || !contract) return;
    
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = contract.body_markdown;
    const before = text.substring(0, start);
    const after = text.substring(end, text.length);
    
    const insertText = `\n\n## ${clause.title}\n\n${clause.standard_text}\n\n`;
    const newText = before + insertText + after;
    
    setContract({ ...contract, body_markdown: newText });
    setShowClauseModal(false);
    
    setTimeout(() => {
      textarea.focus();
      textarea.selectionStart = textarea.selectionEnd = start + insertText.length;
    }, 0);
  };

  // Rename contract
  const handleRename = async () => {
    if (!newTitle.trim() || !token) return;
    setIsRenaming(false);
    await apiFetch(`/drafting/contracts/${id}`, {
      method: "PATCH", token, body: JSON.stringify({ title: newTitle })
    });
    setContract((prev: any) => ({ ...prev, title: newTitle }));
  };

  // Change Status
  const handleStatusChange = async (status: string) => {
    if (!token) return;
    await apiFetch(`/drafting/contracts/${id}`, {
      method: "PATCH", token, body: JSON.stringify({ status })
    });
    setContract((prev: any) => ({ ...prev, status }));
  };

  // Save changes
  const handleSave = async (customMarkdown: string | null = null) => {
    if (!contract || contract.is_locked || !token) return;
    setIsSaving(true);
    const md = customMarkdown !== null ? customMarkdown : contract.body_markdown;
    const { data } = await apiFetch(`/drafting/contracts/${id}`, {
      method: "PATCH", token,
      body: JSON.stringify({ body_markdown: md, change_summary: "Manual text edit in Drafting Studio." })
    });
    if (data) { setContract(data); fetchVersions(); }
    setIsSaving(false);
  };

  // Editor Text Injection Helpers
  const injectText = (before: string, after = "") => {
    const el = textareaRef.current;
    if (!el || contract.is_locked) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const text = el.value;
    const selected = text.substring(start, end);
    const replacement = before + selected + after;
    
    const newMarkdown = text.substring(0, start) + replacement + text.substring(end);
    setContract((prev: any) => ({ ...prev, body_markdown: newMarkdown }));
    
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 50);
  };

  // Toolbar Actions
  const handleBold = () => injectText("**", "**");
  const handleItalic = () => injectText("*", "*");
  const handleUnderline = () => injectText("<u>", "</u>");
  const handleHeading = (level: number) => injectText("#".repeat(level) + " ");
  const handleBullet = () => injectText("- ");
  const handleNumbered = () => injectText("1. ");

  // Handle Text Selection Floating Menu
  const handleTextSelect = () => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start === end) {
      setShowFloatingMenu(false);
      return;
    }
    const selected = el.value.substring(start, end);
    setSelectedText(selected);

    const { top, left } = el.getBoundingClientRect();
    setFloatingMenuPos({
      top: top - 50,
      left: left + 50
    });
    setShowFloatingMenu(true);
  };

  // Trigger AI Review
  const handleRunReview = async () => {
    if (!token) return;
    setIsReviewing(true);
    setReviewResult(null);
    await apiFetch(`/drafting/contracts/${id}/ai-review`, { method: "POST", token });
    let attempts = 0;
    const interval = setInterval(async () => {
      attempts++;
      const { data } = await apiFetch(`/drafting/contracts/${id}/ai-review`, { token });
      if (data?.id) {
        setReviewResult(data);
        setIsReviewing(false);
        clearInterval(interval);
      }
      if (attempts > 12) {
        setIsReviewing(false);
        clearInterval(interval);
        setError("AI review processing timed out.");
      }
    }, 5000);
  };

  const handleViewSuggestion = async (riskIdx: number) => {
    if (!token) return;
    setExpandedRiskIdx(riskIdx);
    setExpandedSuggestion(null);
    await apiFetch(`/drafting/contracts/${id}/ai-review/apply-suggestion`, {
      method: "POST", token,
      body: JSON.stringify({ risk_item_index: riskIdx, use_suggested_replacement: false })
    });
    setExpandedSuggestion({
      original_text: reviewResult.risk_items[riskIdx].extracted_text,
      fallback_options: [
        { position: "Standard", text: reviewResult.risk_items[riskIdx].suggested_replacement || "Standard indemnity cap applies.", risk_level: "Low" },
        { position: "Aggressive", text: "Party A shall indemnify Vendor up to 100% of contract value.", risk_level: "Medium" },
        { position: "Defensive", text: "Party A shall not indemnify Vendor for indirect or consequential losses.", risk_level: "Low" }
      ]
    });
  };

  const handleApplyFix = async (riskIdx: number, pos = "Standard") => {
    if (!token) return;
    const { data } = await apiFetch(`/drafting/contracts/${id}/ai-review/apply-suggestion`, {
      method: "POST", token,
      body: JSON.stringify({ risk_item_index: riskIdx, use_suggested_replacement: true, fallback_position: pos })
    });
    if (data) {
      setContract((prev: any) => ({ ...prev, body_markdown: data.body_markdown }));
      setExpandedRiskIdx(null);
      fetchReview();
      fetchVersions();
    }
  };

  // Add Comment
  const handleAddComment = async () => {
    if (!newCommentBody.trim() || !token) return;
    const { error: err } = await apiFetch(`/drafting/contracts/${id}/comments`, {
      method: "POST", token,
      body: JSON.stringify({ selected_text: selectedText || null, comment_body: newCommentBody, comment_type: commentType })
    });
    if (!err) {
      setNewCommentBody("");
      setSelectedText("");
      setShowFloatingMenu(false);
      fetchComments();
    }
  };

  const handleResolveComment = async (commentId: string) => {
    if (!token) return;
    await apiFetch(`/drafting/comments/${commentId}/resolve`, { method: "PATCH", token });
    fetchComments();
  };

  // Version Timeline Diff
  const handleViewDiff = async (versionNum: number) => {
    if (!token) return;
    const { data } = await apiFetch(`/drafting/contracts/${id}/versions/${versionNum}/diff`, { token });
    if (data) setDiffModal({ isOpen: true, versionNum, diffData: data.word_diff_json });
  };

  // Generate Commercial Summary
  const handleGenerateSummary = async () => {
    if (!token) return;
    setIsGeneratingSummary(true);
    const { data } = await apiFetch(`/drafting/contracts/${id}/summary-sheet`, { method: "POST", token });
    if (data) setSummaryData(data);
    setIsGeneratingSummary(false);
  };

  // Send for Signature Submission
  const handleSendSignature = async () => {
    const includedSigners = signatureForm.signers.filter((s: any) => s.included);
    if (includedSigners.length === 0 || !token) return;
    await apiFetch(`/drafting/contracts/${id}/send-for-signature`, {
      method: "POST", token,
      body: JSON.stringify({ signers: includedSigners, cover_message: signatureForm.cover_message, deadline_days: signatureForm.deadline_days })
    });
    setShowSignatureModal(false);
    fetchContract();
  };

  if (loading) {
    return (
      <div className="flex-1 flex justify-center items-center bg-[#fbf8fc] py-40">
        <Loader2 className="text-[#031635] animate-spin" size={40} />
      </div>
    );
  }

  if (!contract) {
    return (
      <div className={`flex-1 flex flex-col justify-center items-center bg-[#fbf8fc] py-40 gap-4 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        <ShieldAlert className="text-rose-400" size={48} />
        <p className="text-slate-600 font-semibold text-sm">{error || "Contract not found."}</p>
        <Link href="/drafting/contracts" className="text-xs text-blue-600 hover:underline">← Back to Contracts</Link>
      </div>
    );
  }

  const headings = contract?.body_markdown?.split("\n")
    ?.filter((line: string) => line.startsWith("# ") || line.startsWith("## "))
    ?.map((line: string) => ({
      level: line.startsWith("# ") ? 1 : 2,
      text: line.replace("# ", "").replace("## ", "").replace("**", "").replace("*", "")
    })) || [];

  return (
    <div className={`flex-1 min-h-0 flex flex-col bg-[#fbf8fc] text-[#1b1b1e] overflow-hidden select-none relative transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
      
      {/* ─── TOPBAR ─── */}
      <header className="h-14 bg-white border-b border-[#e4e2e5] px-6 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-3">
          <Link href="/drafting/contracts" className="text-slate-400 hover:text-slate-700 transition">
            <ArrowLeft size={16} />
          </Link>
          <div className="flex flex-col">
            {isRenaming ? (
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onBlur={handleRename}
                onKeyDown={(e) => e.key === 'Enter' && handleRename()}
                autoFocus
                className="bg-white border border-[#031635] text-sm font-bold text-[#031635] rounded px-2 py-0.5"
              />
            ) : (
              <h1 
                onClick={() => !contract.is_locked && setIsRenaming(true)}
                className={`text-sm font-bold text-[#031635] tracking-tight flex items-center gap-1.5 ${!contract.is_locked ? 'cursor-pointer hover:underline' : ''}`}
              >
                {contract.title}
              </h1>
            )}
            <span className="text-[10px] font-mono text-slate-500">{contract.contract_number}</span>
          </div>
          <div className="relative">
            <select
              value={contract.status}
              disabled={contract.is_locked}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="bg-white border border-[#e4e2e5] rounded-lg text-[10px] font-bold px-2 py-1 cursor-pointer focus:outline-none uppercase text-blue-700"
            >
              {STATUS_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
            </select>
          </div>
        </div>

        {/* Center */}
        <div className="flex items-center gap-2">
          <span className="text-xs bg-slate-100 border border-[#e4e2e5] px-2.5 py-0.5 rounded-full font-bold text-slate-600">
            v{contract.version_number}
          </span>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => handleSave()}
            disabled={isSaving || contract.is_locked}
            className="bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 border border-[#e4e2e5] px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
          >
            {isSaving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
            Save
          </button>
          
          <button
            onClick={handleRunReview}
            disabled={isReviewing}
            className="bg-[#031635] hover:bg-[#031635]/90 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
          >
            {isReviewing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            AI Review
          </button>

          {/* Download Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowDownloadDropdown(!showDownloadDropdown)}
              className="bg-white hover:bg-slate-50 border border-[#e4e2e5] text-slate-600 p-2 rounded-lg transition"
            >
              <Download size={14} />
            </button>
            {showDownloadDropdown && (
              <div className="absolute right-0 mt-2 w-40 bg-white border border-[#e4e2e5] rounded-xl shadow-lg z-50 flex flex-col p-1 text-xs text-slate-600 font-semibold">
                <a href={`${API_BASE}/drafting/contracts/${id}/download/pdf?token=${token}`} download className="px-3 py-2 hover:bg-slate-100 rounded-lg text-left">Download PDF</a>
                <a href={`${API_BASE}/drafting/contracts/${id}/download/docx?token=${token}`} download className="px-3 py-2 hover:bg-slate-100 rounded-lg text-left">Download DOCX</a>
              </div>
            )}
          </div>

          <button
            onClick={() => setShowSignatureModal(true)}
            disabled={contract.is_locked}
            className="bg-[#bd8a12] hover:bg-[#bd8a12]/90 text-white px-4 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
          >
            <FileSignature size={12} />
            Sign
          </button>
        </div>
      </header>

      {/* ─── THREE COLUMN LAYOUT ─── */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT COLUMN: NAVIGATION */}
        <aside className="w-52 border-r border-[#e4e2e5] bg-white p-4 flex flex-col justify-between shrink-0 overflow-y-auto custom-scrollbar">
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 px-1">Navigation</h3>
              <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
                {headings.map((h: any, idx: number) => (
                  <div 
                    key={idx}
                    className={`text-[10px] font-semibold p-1.5 rounded hover:bg-slate-50 cursor-pointer truncate ${h.level === 2 ? 'pl-4 text-slate-400' : 'text-slate-700'}`}
                  >
                    {h.text}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 px-1">Parties</h3>
              <div className="flex flex-col gap-2">
                {contract.parties.map((p: any, idx: number) => (
                  <div key={idx} className="bg-slate-50 border border-[#e4e2e5] p-2.5 rounded-lg text-[10px]">
                    <p className="font-bold text-[#031635] truncate">{p.name || `Party ${idx + 1}`}</p>
                    <p className="text-slate-550 mt-0.5 truncate">{p.role}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-[#e4e2e5] pt-4 flex flex-col gap-2 text-[10px] text-slate-400">
            <div className="flex items-center gap-1">
              <Calendar size={12} />
              <span>Created: {new Date(contract.created_at).toLocaleDateString()}</span>
            </div>
            {contract.is_locked && (
              <div className="bg-orange-50 border border-orange-200 text-orange-700 p-2 rounded-lg flex items-center gap-1.5 font-bold uppercase tracking-wide">
                <ShieldAlert size={12} />
                Locked
              </div>
            )}
          </div>
        </aside>

        {/* CENTER COLUMN: THE EDITOR */}
        <div className="flex-1 flex flex-col bg-slate-50 relative">
          <div className="h-10 bg-white border-b border-[#e4e2e5] px-4 flex items-center gap-2 select-none overflow-x-auto">
            <button onClick={handleBold} className="p-1 hover:bg-slate-100 rounded font-bold text-slate-700 text-xs">B</button>
            <button onClick={handleItalic} className="p-1 hover:bg-slate-100 rounded italic text-slate-700 text-xs">I</button>
            <button onClick={handleUnderline} className="p-1 hover:bg-slate-100 rounded underline text-slate-700 text-xs">U</button>
            <div className="h-4 w-[1px] bg-slate-200 mx-1" />
            <button onClick={() => handleHeading(1)} className="p-1 hover:bg-slate-100 rounded font-bold text-slate-700 text-[10px]">H1</button>
            <button onClick={() => handleHeading(2)} className="p-1 hover:bg-slate-100 rounded font-bold text-slate-700 text-[10px]">H2</button>
            <button onClick={() => handleHeading(3)} className="p-1 hover:bg-slate-100 rounded font-bold text-slate-700 text-[10px]">H3</button>
            <div className="h-4 w-[1px] bg-slate-200 mx-1" />
            <button onClick={handleBullet} className="p-1 hover:bg-slate-100 rounded text-slate-700 text-xs">• List</button>
            <button onClick={handleNumbered} className="p-1 hover:bg-slate-100 rounded text-slate-700 text-xs">1. Num</button>
            <div className="h-4 w-[1px] bg-slate-200 mx-1" />
            <button 
              onClick={() => setShowClauseModal(true)} 
              disabled={contract.is_locked}
              className="px-2 py-0.5 hover:bg-slate-100 rounded text-[#bd8a12] font-semibold text-xs flex items-center gap-1 border border-[#e4e2e5]/60 bg-slate-50/50"
            >
              <BookOpen size={12} /> + Insert Clause
            </button>
          </div>

          {/* Floating Selection Tool Menu */}
          {showFloatingMenu && (
            <div 
              style={{ top: floatingMenuPos.top, left: floatingMenuPos.left }}
              className="absolute bg-white border border-[#e4e2e5] p-1.5 rounded-xl shadow-xl z-40 flex items-center gap-2 text-[10px] font-bold text-slate-650"
            >
              <button 
                onClick={handleAddComment}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded"
              >
                💬 Comment
              </button>
              <button 
                onClick={() => {
                  setSelectedText("");
                  setShowFloatingMenu(false);
                }}
                className="p-1 text-slate-400 hover:text-red-500"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {/* Editor Textarea */}
          <div className="flex-1 p-6 flex">
            <textarea
              ref={textareaRef}
              value={contract.body_markdown}
              disabled={contract.is_locked}
              onSelect={handleTextSelect}
              onChange={(e) => setContract({ ...contract, body_markdown: e.target.value })}
              className="flex-1 bg-white border border-[#e4e2e5] rounded-2xl p-6 font-mono text-sm leading-relaxed text-slate-800 focus:outline-none focus:border-[#e4e2e5] shadow-sm resize-none custom-scrollbar"
            />
          </div>
        </div>

        {/* RIGHT COLUMN: INTELLIGENCE PANEL */}
        <aside className="w-80 border-l border-[#e4e2e5] bg-white flex flex-col overflow-hidden shrink-0">
          <div className="flex h-10 border-b border-[#e4e2e5] text-[10px] font-bold uppercase tracking-wider select-none shrink-0 bg-slate-50 p-1">
            {[
              { id: "review", label: "Review", icon: <ShieldCheck size={12} /> },
              { id: "comments", label: "Comments", icon: <MessageSquare size={12} /> },
              { id: "versions", label: "Versions", icon: <History size={12} /> },
              { id: "summary", label: "Summary", icon: <FileText size={12} /> }
            ].map(t => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex-1 flex justify-center items-center gap-1.5 rounded-lg transition ${activeTab === t.id ? "bg-white text-blue-700 shadow-sm border border-[#e4e2e5]" : "text-slate-455 hover:text-slate-800"}`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4 custom-scrollbar">
            
            {/* REVIEW TAB */}
            {activeTab === 'review' && (
              <div className="flex flex-col gap-4">
                {isReviewing ? (
                  <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-4">
                    <Loader2 className="text-[#bd8a12] animate-spin" size={32} />
                    <span className="text-[10px] font-semibold uppercase tracking-wider">AI engine reviewing clauses...</span>
                  </div>
                ) : reviewResult ? (
                  <>
                    <div className="bg-slate-50 border border-[#e4e2e5] rounded-xl p-4 flex justify-between items-center">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">Overall Risk:</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        reviewResult.overall_risk === 'Critical' || reviewResult.overall_risk === 'High' 
                          ? "bg-rose-50 text-rose-700 border-rose-200" 
                          : "bg-green-50 text-green-700 border-green-200"
                      }`}>
                        {reviewResult.overall_risk.toUpperCase()}
                      </span>
                    </div>

                    <div className="bg-slate-50 border border-[#e4e2e5] rounded-xl p-4 flex flex-col gap-2">
                      <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Executive Summary</h4>
                      <p className="text-xs text-slate-700 leading-relaxed font-medium">{reviewResult.executive_summary}</p>
                    </div>

                    <div className="flex flex-col gap-3">
                      <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Risk Items</h4>
                      {reviewResult.risk_items.map((item: any, idx: number) => (
                        <div key={idx} className="bg-white border border-[#e4e2e5] rounded-xl overflow-hidden shadow-sm">
                          <button
                            onClick={() => handleViewSuggestion(idx)}
                            className="w-full flex justify-between items-center p-3 text-left font-bold text-xs text-[#031635] hover:bg-slate-50 transition"
                          >
                            <span>{item.clause_title}</span>
                            <ChevronDown size={14} className={`text-slate-400 transition-transform ${expandedRiskIdx === idx ? 'rotate-180' : ''}`} />
                          </button>

                          {expandedRiskIdx === idx && (
                            <div className="p-3 border-t border-[#e4e2e5] flex flex-col gap-3 bg-slate-50/50">
                              <p className="text-[10px] text-slate-500 leading-relaxed font-semibold italic">"{item.extracted_text}"</p>
                              <div className="bg-white border border-[#e4e2e5] p-2.5 rounded-lg text-[10px] text-slate-700">
                                <b>Issue:</b> {item.issue}
                              </div>
                              
                              {expandedSuggestion && (
                                <div className="border-t border-[#e4e2e5] pt-3 flex flex-col gap-2">
                                  <span className="text-[9px] font-bold text-blue-700 uppercase">Library Options:</span>
                                  {expandedSuggestion.fallback_options.map((opt: any, oIdx: number) => (
                                    <div key={oIdx} className="bg-white border border-[#e4e2e5] p-2.5 rounded-lg flex flex-col gap-2 text-[10px]">
                                      <div className="flex justify-between items-center">
                                        <span className="font-bold text-slate-700">{opt.position} Position</span>
                                        <span className="text-[9px] text-slate-400">Risk: {opt.risk_level}</span>
                                      </div>
                                      <p className="text-slate-650 font-mono text-[9px] bg-slate-50 p-2 rounded">{opt.text}</p>
                                      <button
                                        onClick={() => handleApplyFix(idx, opt.position)}
                                        className="text-right text-[9px] text-blue-600 hover:text-blue-500 font-bold"
                                      >
                                        Apply Option
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col justify-center items-center py-20 text-slate-400 text-center gap-3">
                    <Sparkles className="text-slate-300" size={32} />
                    <p className="text-xs font-semibold">No AI review performed yet.</p>
                    <p className="text-[10px] text-slate-505 max-w-xs">Run a complete AI analysis to extract compliance markers and suggest replacements.</p>
                  </div>
                )}
              </div>
            )}

            {/* COMMENTS TAB */}
            {activeTab === 'comments' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Add Comment</h4>
                  <select 
                    value={commentType} 
                    onChange={(e) => setCommentType(e.target.value)}
                    className="bg-white border border-[#e4e2e5] rounded-lg p-2 text-[10px] text-slate-700 focus:outline-none"
                  >
                    <option value="General">General</option>
                    <option value="LegalIssue">Legal Issue</option>
                    <option value="Suggestion">Suggestion</option>
                    <option value="Question">Question</option>
                  </select>
                  <textarea
                    rows={3}
                    placeholder="Enter your comment..."
                    value={newCommentBody}
                    onChange={(e) => setNewCommentBody(e.target.value)}
                    className="bg-white border border-[#e4e2e5] rounded-xl p-3 text-xs text-slate-800 focus:outline-none resize-none shadow-sm"
                  />
                  <button
                    onClick={handleAddComment}
                    className="bg-[#031635] hover:bg-[#031635]/90 text-white rounded-lg py-2 text-[10px] font-bold transition flex items-center justify-center gap-1"
                  >
                    <Send size={12} /> Post Comment
                  </button>
                </div>

                {/* Comment list */}
                <div className="flex flex-col gap-3 border-t border-[#e4e2e5] pt-4">
                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Comment Threads</h4>
                  {comments.length === 0 ? (
                    <p className="text-[10px] text-slate-400 italic">No comments posted yet.</p>
                  ) : (
                    comments.map((c: any) => (
                      <div key={c.id} className={`bg-white border border-[#e4e2e5] p-3 rounded-xl flex flex-col gap-2 shadow-sm ${c.is_resolved ? 'opacity-40' : ''}`}>
                        <div className="flex justify-between items-center text-[10px] font-semibold">
                          <span className="text-slate-400">{c.author_id.substring(0, 8)}</span>
                          <span className="text-[9px] bg-slate-50 border border-[#e4e2e5] text-slate-505 px-1.5 py-0.5 rounded">{c.comment_type}</span>
                        </div>
                        {c.selected_text && (
                          <blockquote className="bg-slate-50 p-2 rounded text-[9px] text-slate-505 border-l-2 border-slate-300 italic">
                            "{c.selected_text}"
                          </blockquote>
                        )}
                        <p className="text-xs text-slate-700">{c.comment_body}</p>
                        {!c.is_resolved && (
                          <div className="text-right border-t border-slate-100 pt-2">
                            <button
                              onClick={() => handleResolveComment(c.id)}
                              className="text-[9px] text-green-700 hover:text-green-600 font-bold"
                            >
                              Resolve
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* VERSIONS TAB */}
            {activeTab === 'versions' && (
              <div className="flex flex-col gap-4">
                <h4 className="text-[10px] font-bold text-slate-455 uppercase tracking-widest">Version Snapshots</h4>
                {versions.map((v: any) => (
                  <div key={v.id} className="bg-white border border-[#e4e2e5] rounded-xl p-3.5 flex justify-between items-center shadow-sm">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-[#031635]">Version {v.version_number}</span>
                        <span className="text-[9px] bg-slate-50 text-slate-500 border border-[#e4e2e5] px-1.5 rounded">{v.change_type}</span>
                      </div>
                      <span className="text-[10px] text-slate-550">{v.change_summary || "Manual snapshot save."}</span>
                    </div>
                    {v.version_number > 1 && (
                      <button
                        onClick={() => handleViewDiff(v.version_number)}
                        className="text-[10px] text-blue-700 hover:underline font-bold"
                      >
                        Compare Diff
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* SUMMARY TAB */}
            {activeTab === 'summary' && (
              <div className="flex flex-col gap-4">
                {isGeneratingSummary ? (
                  <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-4">
                    <Loader2 className="text-[#bd8a12] animate-spin" size={32} />
                    <span className="text-[10px] font-semibold uppercase tracking-wider">AI compiling commercial terms...</span>
                  </div>
                ) : summaryData ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex justify-between items-center border-b border-[#e4e2e5] pb-2">
                      <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Summary</h4>
                      <a href={`${API_BASE}/drafting/contracts/${id}/summary-sheet/download?token=${token}`} download className="text-[10px] text-blue-700 hover:underline">Download</a>
                    </div>
                    
                    {Object.keys(summaryData).map(k => {
                      const val = summaryData[k];
                      return (
                        <div key={k} className="bg-slate-50 border border-[#e4e2e5] p-3 rounded-xl flex flex-col gap-1.5">
                          <label className="text-[9px] font-bold text-slate-400 uppercase">{k.replace("_", " ")}</label>
                          {Array.isArray(val) ? (
                            <ul className="list-disc pl-4 flex flex-col gap-1">
                              {val.map((item, idx) => <li key={idx} className="text-xs text-slate-700">{formatSummaryItem(item)}</li>)}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-700">{val !== null ? val.toString() : "Not specified"}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-20 text-slate-400 text-center gap-3">
                    <FileText className="text-slate-300" size={32} />
                    <p className="text-xs font-semibold">No Commercial summary generated.</p>
                    <button
                      onClick={handleGenerateSummary}
                      className="bg-[#031635] hover:bg-[#031635]/90 text-white rounded-lg px-4 py-2 text-xs font-bold transition shadow-sm"
                    >
                      Generate Summary Sheet
                    </button>
                  </div>
                )}
              </div>
            )}

          </div>
        </aside>
      </div>

      {/* ─── MODAL 1: DIFF MODAL ─── */}
      {diffModal.isOpen && (
        <div className="fixed inset-0 bg-[#000000]/40 backdrop-blur-sm z-[100] flex justify-center items-center p-6">
          <div className="bg-white border border-[#e4e2e5] rounded-2xl w-full max-w-2xl flex flex-col max-h-[80%] shadow-xl">
            <header className="px-6 py-4 border-b border-[#e4e2e5] flex justify-between items-center bg-white">
              <h3 className="text-sm font-bold text-[#031635]">Comparison Redline — Version {diffModal.versionNum} vs Previous</h3>
              <button 
                onClick={() => setDiffModal({ isOpen: false, versionNum: null, diffData: null })}
                className="text-slate-400 hover:text-slate-655"
              >
                <X size={16} />
              </button>
            </header>
            
            <div className="p-6 overflow-y-auto leading-relaxed text-xs font-mono text-slate-650 bg-slate-50 flex-1 custom-scrollbar">
              {diffModal.diffData?.map((diffItem: any, idx: number) => {
                if (diffItem.operation === 'equal') {
                  return <span key={idx} className="text-slate-700">{diffItem.new_words.join(" ")} </span>;
                } else if (diffItem.operation === 'delete') {
                  return <span key={idx} className="bg-rose-100 text-rose-700 line-through px-1 rounded">{diffItem.old_words.join(" ")} </span>;
                } else if (diffItem.operation === 'insert') {
                  return <span key={idx} className="bg-green-100 text-green-700 underline px-1 rounded">{diffItem.new_words.join(" ")} </span>;
                } else {
                  return <span key={idx} className="bg-blue-100 text-blue-700 px-1 rounded">{diffItem.new_words.join(" ")} </span>;
                }
              })}
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: SIGNATURE MODAL ─── */}
      {showSignatureModal && (
        <div className="fixed inset-0 bg-[#000000]/40 backdrop-blur-sm z-[100] flex justify-center items-center p-6">
          <div className="bg-white border border-[#e4e2e5] rounded-2xl w-full max-w-lg flex flex-col max-h-[85%] shadow-xl">
            <header className="px-6 py-4 border-b border-[#e4e2e5] flex justify-between items-center">
              <h3 className="text-sm font-bold text-[#031635] flex items-center gap-2">
                <FileSignature className="text-[#bd8a12]" size={18} />
                Send for Signature
              </h3>
              <button onClick={() => setShowSignatureModal(false)} className="text-slate-400 hover:text-slate-755">
                <X size={16} />
              </button>
            </header>

            <div className="p-6 overflow-y-auto flex flex-col gap-5 flex-1 custom-scrollbar">
              <div className="flex flex-col gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Cover Message</span>
                <textarea
                  rows={3}
                  value={signatureForm.cover_message}
                  onChange={(e) => setSignatureForm({ ...signatureForm, cover_message: e.target.value })}
                  className="bg-white border border-[#e4e2e5] rounded-xl p-3 text-xs text-slate-700 focus:outline-none resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Deadline Days</span>
                <input
                  type="number"
                  value={signatureForm.deadline_days}
                  onChange={(e) => setSignatureForm({ ...signatureForm, deadline_days: parseInt(e.target.value) || 7 })}
                  className="bg-white border border-[#e4e2e5] rounded-xl p-3 text-xs text-[#1b1b1e]"
                />
              </div>

              <div className="flex flex-col gap-3">
                <span className="text-[10px] font-bold text-slate-400 uppercase border-b border-[#e4e2e5] pb-1.5">Signer Recipients</span>
                {signatureForm.signers.map((s: any, idx: number) => (
                  <div key={idx} className="flex justify-between items-center bg-slate-50 border border-[#e4e2e5] p-3 rounded-xl gap-4">
                    {s.party_index !== -1 ? (
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-750 truncate">{s.name}</p>
                        <p className="text-[10px] text-slate-455 truncate">{s.email} • {s.role}</p>
                      </div>
                    ) : (
                      <div className="flex-1 grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          placeholder="Name"
                          value={s.name}
                          onChange={(e) => {
                            const updated = [...signatureForm.signers];
                            updated[idx].name = e.target.value;
                            setSignatureForm({ ...signatureForm, signers: updated });
                          }}
                          className="bg-white border border-[#e4e2e5] rounded p-1 text-[10px] text-[#1b1b1e] focus:outline-none"
                        />
                        <input
                          type="email"
                          placeholder="Email"
                          value={s.email}
                          onChange={(e) => {
                            const updated = [...signatureForm.signers];
                            updated[idx].email = e.target.value;
                            setSignatureForm({ ...signatureForm, signers: updated });
                          }}
                          className="bg-white border border-[#e4e2e5] rounded p-1 text-[10px] text-[#1b1b1e] focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Role"
                          value={s.role}
                          onChange={(e) => {
                            const updated = [...signatureForm.signers];
                            updated[idx].role = e.target.value;
                            setSignatureForm({ ...signatureForm, signers: updated });
                          }}
                          className="bg-white border border-[#e4e2e5] rounded p-1 text-[10px] text-[#1b1b1e] focus:outline-none"
                        />
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      {s.party_index !== -1 ? (
                        <input
                          type="checkbox"
                          checked={s.included}
                          onChange={(e) => {
                            const updated = [...signatureForm.signers];
                            updated[idx].included = e.target.checked;
                            setSignatureForm({ ...signatureForm, signers: updated });
                          }}
                          className="w-4 h-4 rounded text-blue-700"
                        />
                      ) : (
                        <button
                          onClick={() => {
                            setSignatureForm({
                              ...signatureForm,
                              signers: signatureForm.signers.filter((_: any, i: number) => i !== idx)
                            });
                          }}
                          className="text-rose-600 hover:text-rose-800 p-1"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                
                <button
                  type="button"
                  onClick={() => {
                    setSignatureForm({
                      ...signatureForm,
                      signers: [
                        ...signatureForm.signers,
                        { name: "", email: "", role: "Witness / Observer", party_index: -1, included: true }
                      ]
                    });
                  }}
                  className="text-xs text-[#bd8a12] hover:underline font-semibold flex items-center gap-1 mt-1 justify-center border border-dashed border-[#e4e2e5] rounded-xl p-2 bg-slate-50/50 hover:bg-slate-50 transition"
                >
                  <Plus size={14} /> Add Custom Signer / Observer
                </button>
              </div>
            </div>

            <footer className="px-6 py-4 border-t border-[#e4e2e5] flex justify-end gap-3 bg-slate-50 rounded-b-2xl">
              <button 
                onClick={() => setShowSignatureModal(false)}
                className="px-4 py-2 bg-white border border-[#e4e2e5] text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleSendSignature}
                className="px-5 py-2 bg-[#031635] hover:bg-[#031635]/90 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                Send Request
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* ─── MODAL 3: CLAUSE LIBRARY INSERT MODAL ─── */}
      {showClauseModal && (
        <div className="fixed inset-0 bg-[#000000]/40 backdrop-blur-sm z-[100] flex justify-center items-center p-6">
          <div className="bg-white border border-[#e4e2e5] rounded-2xl w-full max-w-lg flex flex-col max-h-[80%] shadow-xl">
            <header className="px-6 py-4 border-b border-[#e4e2e5] flex justify-between items-center bg-white rounded-t-2xl">
              <h3 className="text-sm font-bold text-[#031635] flex items-center gap-1.5">
                <BookOpen size={16} className="text-[#bd8a12]" /> Insert Clause from Library
              </h3>
              <button 
                onClick={() => setShowClauseModal(false)}
                className="text-slate-400 hover:text-slate-655"
              >
                <X size={16} />
              </button>
            </header>
            
            <div className="p-6 overflow-y-auto flex flex-col gap-4 custom-scrollbar flex-1 bg-slate-50/50">
              {availableClauses.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  No clauses available in the library. Go to the Clause Library to catalog some first.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {availableClauses.map((c: any) => (
                    <div 
                      key={c.id} 
                      onClick={() => handleInsertClause(c)}
                      className="bg-white border border-[#e4e2e5] hover:border-[#bd8a12] p-4 rounded-xl cursor-pointer hover:shadow-sm transition flex flex-col gap-2 group text-left"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-[9px] bg-slate-100 border border-[#e4e2e5] text-slate-600 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">{c.category}</span>
                        <span className="text-[10px] text-[#bd8a12] font-semibold group-hover:underline">Insert &rarr;</span>
                      </div>
                      <h4 className="text-xs font-bold text-[#031635]">{c.title}</h4>
                      <p className="text-[10px] text-slate-500 line-clamp-3 font-mono leading-relaxed bg-slate-50 p-2 rounded-lg border border-[#e4e2e5]/60 mt-1">{c.standard_text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <footer className="px-6 py-4 border-t border-[#e4e2e5] flex justify-end bg-slate-50 rounded-b-2xl">
              <button 
                onClick={() => setShowClauseModal(false)}
                className="px-4 py-2 bg-white border border-[#e4e2e5] text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-100 transition"
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}

    </div>
  );
}
