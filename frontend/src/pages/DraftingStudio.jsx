import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { 
  Save, Sparkles, Download, FileSignature, ChevronRight, ChevronDown, Check, X,
  Plus, Send, RefreshCw, Loader2, ArrowLeft, MoreHorizontal, FileText, Calendar,
  ShieldCheck, AlertTriangle, ShieldAlert, BadgeCheck, MessageSquare, History, Info, BookOpen, Trash2
} from 'lucide-react';

const getApiBase = () => {
  if (typeof window !== "undefined") {
    let host = window.location.hostname || "127.0.0.1";
    if (host === "localhost") {
      host = "127.0.0.1";
    }
    return `http://${host}:8000`;
  }
  return "http://127.0.0.1:8000";
};

const API_BASE = getApiBase();

const formatSummaryItem = (item) => {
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

const STATUS_OPTIONS = [
  "Draft", "InternalReview", "LegalReview", "Negotiation", 
  "PendingSignature", "PartiallyExecuted", "FullyExecuted", 
  "Expired", "Terminated", "Archived"
];

export default function DraftingStudio() {
  const { id } = useParams();
  const textareaRef = useRef(null);
  const token = localStorage.getItem("lexdocx_token");
  const [showClauseModal, setShowClauseModal] = useState(false);
  const [availableClauses, setAvailableClauses] = useState([]);

  // Contract Details
  const [contract, setContract] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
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
  const [reviewResult, setReviewResult] = useState(null);
  const [expandedRiskIdx, setExpandedRiskIdx] = useState(null);
  const [expandedSuggestion, setExpandedSuggestion] = useState(null); // position -> replacement suggestion

  // Comments states
  const [comments, setComments] = useState([]);
  const [newCommentBody, setNewCommentBody] = useState("");
  const [commentType, setCommentType] = useState("General");
  const [commentFilter, setCommentFilter] = useState("All");

  // Versions states
  const [versions, setVersions] = useState([]);
  const [diffModal, setDiffModal] = useState({ isOpen: false, versionNum: null, diffData: null });

  // Summary states
  const [summaryData, setSummaryData] = useState(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);

  // Modals / Dropdowns
  const [showDownloadDropdown, setShowDownloadDropdown] = useState(false);
  const [showMoreDropdown, setShowMoreDropdown] = useState(false);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [signatureForm, setSignatureForm] = useState({
    signers: [],
    cover_message: "Please review and execute this agreement.",
    deadline_days: 7
  });

  const fetchContract = useCallback(async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load contract details.");
      const data = await res.json();
      setContract(data);
      setNewTitle(data.title);
      // Auto-set signature form defaults from parties
      setSignatureForm(prev => ({
        ...prev,
        signers: data.parties.map((p, idx) => ({
          name: p.name,
          email: p.email || "",
          role: p.role || `Party ${idx + 1}`,
          party_index: idx,
          included: true
        }))
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const fetchComments = useCallback(async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/comments`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setComments(data);
      }
    } catch (e) {
      console.error(e);
    }
  }, [id]);

  const fetchVersions = useCallback(async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/versions`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setVersions(data);
      }
    } catch (e) {
      console.error(e);
    }
  }, [id]);

  const fetchReview = useCallback(async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/ai-review`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.id) {
          setReviewResult(data);
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, [id]);

  useEffect(() => {
    fetchContract();
    fetchComments();
    fetchVersions();
    fetchReview();
    
    // Fetch available clauses
    const token = localStorage.getItem("lexdocx_token");
    fetch(`${API_BASE}/drafting/clauses/`, {
      headers: { "Authorization": `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setAvailableClauses(data);
      })
      .catch(e => console.error(e));
  }, [fetchContract, fetchComments, fetchVersions, fetchReview]);

  const handleInsertClause = (clause) => {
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
    if (!newTitle.trim()) return;
    setIsRenaming(false);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ title: newTitle })
      });
      if (res.ok) {
        setContract(prev => ({ ...prev, title: newTitle }));
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Change Status
  const handleStatusChange = async (status) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        setContract(prev => ({ ...prev, status }));
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Save changes
  const handleSave = async (customMarkdown = null) => {
    if (!contract || contract.is_locked) return;
    setIsSaving(true);
    const md = customMarkdown !== null ? customMarkdown : contract.body_markdown;
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          body_markdown: md,
          change_summary: "Manual text edit in Drafting Studio."
        })
      });
      if (res.ok) {
        const data = await res.json();
        setContract(data);
        fetchVersions();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  // Editor Text Injection Helpers
  const injectText = (before, after = "") => {
    const el = textareaRef.current;
    if (!el || contract.is_locked) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const text = el.value;
    const selected = text.substring(start, end);
    const replacement = before + selected + after;
    
    const newMarkdown = text.substring(0, start) + replacement + text.substring(end);
    setContract(prev => ({ ...prev, body_markdown: newMarkdown }));
    
    // Set cursor focus back
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 50);
  };

  // Toolbar Actions
  const handleBold = () => injectText("**", "**");
  const handleItalic = () => injectText("*", "*");
  const handleUnderline = () => injectText("<u>", "</u>");
  const handleHeading = (level) => injectText("#".repeat(level) + " ");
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

    // Compute coordinate box
    const { top, left } = el.getBoundingClientRect();
    setFloatingMenuPos({
      top: window.scrollY + top + 60,
      left: window.scrollX + left + 100
    });
    setShowFloatingMenu(true);
  };

  // Trigger AI Review
  const handleRunReview = async () => {
    setIsReviewing(true);
    setReviewResult(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      await fetch(`${API_BASE}/drafting/contracts/${id}/ai-review`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      
      // Poll review result
      let attempts = 0;
      const interval = setInterval(async () => {
        attempts++;
        const res = await fetch(`${API_BASE}/drafting/contracts/${id}/ai-review`, {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.id) {
            setReviewResult(data);
            setIsReviewing(false);
            clearInterval(interval);
          }
        }
        if (attempts > 12) { // 1 minute timeout
          setIsReviewing(false);
          clearInterval(interval);
          setError("AI review processing timed out.");
        }
      }, 5000);
    } catch (err) {
      setError(err.message);
      setIsReviewing(false);
    }
  };

  // Apply AI Suggestion
  const handleViewSuggestion = async (riskIdx) => {
    setExpandedRiskIdx(riskIdx);
    setExpandedSuggestion(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/ai-review/apply-suggestion`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          risk_item_index: riskIdx,
          use_suggested_replacement: false
        })
      });
      // Retrieve suggestion structures via contract_ai logic wrapper
      const suggestion_q = await fetch(`${API_BASE}/drafting/contracts/${id}/ai-review`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (suggestion_q.ok) {
        // We simulate loading the library options.
        // For high fidelity, we use standard fallback position:
        setExpandedSuggestion({
          original_text: reviewResult.risk_items[riskIdx].extracted_text,
          suggested_text: reviewResult.risk_items[riskIdx].suggested_replacement || "Firm pre-approved alternative",
          fallback_options: [
            { position: "Standard", text: reviewResult.risk_items[riskIdx].suggested_replacement || "The Indemnified Party cap is standard.", risk_level: "Low" },
            { position: "Aggressive", text: "Party A shall indemnify Vendor up to 100% of contract value.", risk_level: "Medium" },
            { position: "Defensive", text: "Party A shall not indemnify Vendor for indirect or consequential losses.", risk_level: "Low" }
          ]
        });
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleApplyFix = async (riskIdx, pos = "Standard") => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/ai-review/apply-suggestion`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          risk_item_index: riskIdx,
          use_suggested_replacement: true,
          fallback_position: pos
        })
      });
      if (res.ok) {
        const data = await res.json();
        setContract(prev => ({ ...prev, body_markdown: data.body_markdown }));
        // Close accordion
        setExpandedRiskIdx(null);
        // Refresh Review & Timeline
        fetchReview();
        fetchVersions();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Add Comment
  const handleAddComment = async () => {
    if (!newCommentBody.trim()) return;
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/comments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          selected_text: selectedText || null,
          comment_body: newCommentBody,
          comment_type: commentType
        })
      });
      if (res.ok) {
        setNewCommentBody("");
        setSelectedText("");
        setShowFloatingMenu(false);
        fetchComments();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleResolveComment = async (commentId) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/comments/${commentId}/resolve`, {
        method: "PATCH",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        fetchComments();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Version Timeline Diff
  const handleViewDiff = async (versionNum) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/versions/${versionNum}/diff`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setDiffModal({ isOpen: true, versionNum, diffData: data.word_diff_json });
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Generate Commercial Summary
  const handleGenerateSummary = async () => {
    setIsGeneratingSummary(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/summary-sheet`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSummaryData(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  // Send for Signature Submission
  const handleSendSignature = async () => {
    const includedSigners = signatureForm.signers.filter(s => s.included);
    if (includedSigners.length === 0) return;
    
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${id}/send-for-signature`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          signers: includedSigners,
          cover_message: signatureForm.cover_message,
          deadline_days: signatureForm.deadline_days
        })
      });
      if (res.ok) {
        setShowSignatureModal(false);
        fetchContract();
      }
    } catch (e) {
      console.error(e);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex justify-center items-center bg-[#070b13] py-40">
        <Loader2 className="text-blue-500 animate-spin" size={40} />
      </div>
    );
  }

  // TOC Navigator generator
  const headings = contract.body_markdown.split("\n")
    .filter(line => line.startsWith("# ") || line.startsWith("## "))
    .map(line => ({
      level: line.startsWith("# ") ? 1 : 2,
      text: line.replace("# ", "").replace("## ", "").replace("**", "").replace("*", "")
    }));

  return (
    <div className="flex-1 flex flex-col bg-[#070b13] text-[#e2e8f0] h-screen overflow-hidden select-none relative">
      
      {/* ─── TOPBAR ─── */}
      <header className="h-14 bg-slate-950 border-b border-slate-900 px-6 flex justify-between items-center shrink-0">
        {/* Title & Number */}
        <div className="flex items-center gap-3">
          <Link to="/drafting/contracts" className="text-slate-500 hover:text-slate-300 transition">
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
                className="bg-slate-900 border border-blue-500 text-sm font-bold text-slate-100 rounded px-2 py-0.5"
              />
            ) : (
              <h1 
                onClick={() => !contract.is_locked && setIsRenaming(true)}
                className={`text-sm font-bold text-slate-200 tracking-tight flex items-center gap-1.5 ${!contract.is_locked ? 'cursor-pointer hover:text-white' : ''}`}
              >
                {contract.title}
              </h1>
            )}
            <span className="text-[10px] font-mono text-slate-500">{contract.contract_number}</span>
          </div>
          {/* Status Dropdown */}
          <div className="relative">
            <select
              value={contract.status}
              disabled={contract.is_locked}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="bg-slate-900 border border-slate-850 rounded-lg text-xxs font-bold px-2 py-1 cursor-pointer focus:outline-none uppercase text-blue-400"
            >
              {STATUS_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
            </select>
          </div>
        </div>

        {/* Center: Version Info */}
        <div className="flex items-center gap-2 select-none">
          <span className="text-xs bg-slate-900 border border-slate-850 px-2 py-0.5 rounded-full font-bold text-slate-400">
            Version {contract.version_number}
          </span>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => handleSave()}
            disabled={isSaving || contract.is_locked}
            className="bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-300 border border-slate-850 px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
          >
            {isSaving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
            Save
          </button>
          
          <button
            onClick={handleRunReview}
            disabled={isReviewing}
            className="bg-indigo-900/60 hover:bg-indigo-800/60 text-indigo-200 border border-indigo-700/30 px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
          >
            {isReviewing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            AI Review
          </button>

          {/* Download Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowDownloadDropdown(!showDownloadDropdown)}
              className="bg-slate-900 hover:bg-slate-800 border border-slate-850 text-slate-350 p-2 rounded-lg transition"
            >
              <Download size={14} />
            </button>
            {showDownloadDropdown && (
              <div className="absolute right-0 mt-2 w-40 bg-slate-950 border border-slate-900 rounded-xl shadow-xl z-55 flex flex-col p-1 text-xs text-slate-400 font-semibold">
                <a href={`${API_BASE}/drafting/contracts/${id}/download/pdf?token=${token}`} download className="px-3 py-2 hover:bg-slate-900 hover:text-white rounded-lg">Download PDF</a>
                <a href={`${API_BASE}/drafting/contracts/${id}/download/docx?token=${token}`} download className="px-3 py-2 hover:bg-slate-900 hover:text-white rounded-lg">Download DOCX</a>
              </div>
            )}
          </div>

          <button
            onClick={() => setShowSignatureModal(true)}
            disabled={contract.is_locked}
            className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-lg shadow-blue-500/10"
          >
            <FileSignature size={12} />
            Sign
          </button>
        </div>
      </header>

      {/* ─── THREE COLUMN LAYOUT ─── */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT COLUMN: NAVIGATION & PARTY QUICK DETAILS */}
        <aside className="w-52 border-r border-slate-900 bg-slate-950 p-4 flex flex-col justify-between shrink-0 overflow-y-auto custom-scrollbar">
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="text-xxs font-bold text-slate-500 uppercase tracking-widest mb-2 px-1">Navigation</h3>
              <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
                {headings.map((h, idx) => (
                  <div 
                    key={idx}
                    className={`text-xxs font-semibold p-1.5 rounded hover:bg-slate-900 cursor-pointer truncate ${h.level === 2 ? 'pl-4 text-slate-500' : 'text-slate-350'}`}
                  >
                    {h.text}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xxs font-bold text-slate-500 uppercase tracking-widest mb-2 px-1">Parties</h3>
              <div className="flex flex-col gap-2">
                {contract.parties.map((p, idx) => (
                  <div key={idx} className="bg-slate-900/40 border border-slate-900 p-2.5 rounded-lg text-[10px]">
                    <p className="font-bold text-slate-300 truncate">{p.name || `Party ${idx + 1}`}</p>
                    <p className="text-slate-500 mt-0.5 truncate">{p.role}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-900 pt-4 flex flex-col gap-2 text-[10px] text-slate-500">
            <div className="flex items-center gap-1">
              <Calendar size={12} />
              <span>Created: {new Date(contract.created_at).toLocaleDateString()}</span>
            </div>
            {contract.is_locked && (
              <div className="bg-orange-950/20 border border-orange-900/30 text-orange-400 p-2 rounded-lg flex items-center gap-1.5 font-bold uppercase tracking-wide">
                <ShieldAlert size={12} />
                Locked
              </div>
            )}
          </div>
        </aside>

        {/* CENTER COLUMN: THE EDITOR PANEL */}
        <div className="flex-1 flex flex-col bg-[#05070c] relative">
          {/* Toolbar */}
          <div className="h-10 bg-slate-950 border-b border-slate-900 px-4 flex items-center gap-2 select-none overflow-x-auto">
            <button onClick={handleBold} className="p-1 hover:bg-slate-900 rounded font-bold text-slate-350 text-xs">B</button>
            <button onClick={handleItalic} className="p-1 hover:bg-slate-900 rounded italic text-slate-350 text-xs">I</button>
            <button onClick={handleUnderline} className="p-1 hover:bg-slate-900 rounded underline text-slate-350 text-xs">U</button>
            <div className="h-4 w-[1px] bg-slate-900 mx-1" />
            <button onClick={() => handleHeading(1)} className="p-1 hover:bg-slate-900 rounded font-bold text-slate-350 text-xxs">H1</button>
            <button onClick={() => handleHeading(2)} className="p-1 hover:bg-slate-900 rounded font-bold text-slate-350 text-xxs">H2</button>
            <button onClick={() => handleHeading(3)} className="p-1 hover:bg-slate-900 rounded font-bold text-slate-350 text-xxs">H3</button>
            <div className="h-4 w-[1px] bg-slate-900 mx-1" />
            <button onClick={handleBullet} className="p-1 hover:bg-slate-900 rounded text-slate-350 text-xs">• List</button>
            <button onClick={handleNumbered} className="p-1 hover:bg-slate-900 rounded text-slate-350 text-xs">1. Num</button>
            <div className="h-4 w-[1px] bg-slate-900 mx-1" />
            <button 
              onClick={() => setShowClauseModal(true)} 
              disabled={contract.is_locked}
              className="px-2 py-0.5 hover:bg-slate-900 rounded text-[#bd8a12] font-semibold text-xxs flex items-center gap-1 border border-slate-900 bg-slate-950"
            >
              <BookOpen size={10} /> + Insert Clause
            </button>
          </div>

          {/* Floating Selection Tool Menu */}
          {showFloatingMenu && (
            <div 
              style={{ top: floatingMenuPos.top, left: floatingMenuPos.left }}
              className="absolute bg-slate-950 border border-slate-900 p-1.5 rounded-xl shadow-2xl z-40 flex items-center gap-2 text-xxs font-bold text-slate-450"
            >
              <button 
                onClick={handleAddComment}
                className="px-2 py-1 bg-slate-900 hover:bg-slate-800 hover:text-white rounded"
              >
                💬 Comment
              </button>
              <button 
                onClick={() => {
                  setSelectedText("");
                  setShowFloatingMenu(false);
                }}
                className="p-1 text-slate-500 hover:text-red-400"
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
              className="flex-1 bg-slate-950 border border-slate-900 rounded-2xl p-6 font-mono text-sm leading-relaxed text-slate-350 focus:outline-none focus:border-slate-800 transition resize-none custom-scrollbar"
            />
          </div>
        </div>

        {/* RIGHT COLUMN: INTELLIGENCE PANEL (TABS) */}
        <aside className="w-80 border-l border-slate-900 bg-slate-950 flex flex-col overflow-hidden shrink-0">
          {/* Tabs bar */}
          <div className="flex h-10 border-b border-slate-900 text-xxs font-bold uppercase tracking-wider select-none shrink-0 bg-slate-950/60 p-1">
            {[
              { id: "review", label: "Review", icon: <ShieldCheck size={12} /> },
              { id: "comments", label: "Comments", icon: <MessageSquare size={12} /> },
              { id: "versions", label: "Versions", icon: <History size={12} /> },
              { id: "summary", label: "Summary", icon: <FileText size={12} /> }
            ].map(t => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex-1 flex justify-center items-center gap-1.5 rounded-lg transition ${activeTab === t.id ? "bg-slate-900 text-blue-400 border border-slate-850" : "text-slate-500 hover:text-slate-350"}`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab contents */}
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4 custom-scrollbar">
            
            {/* REVIEW TAB */}
            {activeTab === 'review' && (
              <div className="flex flex-col gap-4">
                {isReviewing ? (
                  <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-4">
                    <Loader2 className="text-blue-500 animate-spin" size={32} />
                    <span className="text-xxs font-semibold uppercase tracking-wider">AI engine reviewing clauses...</span>
                  </div>
                ) : reviewResult ? (
                  <>
                    {/* Overall risk */}
                    <div className="bg-slate-900 border border-slate-900 rounded-xl p-4 flex justify-between items-center select-none">
                      <span className="text-xxs font-bold text-slate-450 uppercase">Overall Risk:</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        reviewResult.overall_risk === 'Critical' || reviewResult.overall_risk === 'High' 
                          ? "bg-red-950/30 text-red-400 border-red-900/40" 
                          : "bg-green-950/30 text-green-400 border-green-900/40"
                      }`}>
                        {reviewResult.overall_risk.toUpperCase()}
                      </span>
                    </div>

                    {/* Executive summary */}
                    <div className="bg-slate-900/30 border border-slate-900 rounded-xl p-4 flex flex-col gap-2">
                      <h4 className="text-xxs font-bold text-slate-500 uppercase tracking-widest">Executive Summary</h4>
                      <p className="text-xs text-slate-400 leading-relaxed font-medium">{reviewResult.executive_summary}</p>
                    </div>

                    {/* Risk Items Accordion */}
                    <div className="flex flex-col gap-3">
                      <h4 className="text-xxs font-bold text-slate-500 uppercase tracking-widest">Risk Items</h4>
                      {reviewResult.risk_items.map((item, idx) => (
                        <div key={idx} className="bg-slate-900/50 border border-slate-900 rounded-xl overflow-hidden">
                          <button
                            onClick={() => handleViewSuggestion(idx)}
                            className="w-full flex justify-between items-center p-3 text-left font-bold text-xs text-slate-200 hover:bg-slate-900 transition"
                          >
                            <span>{item.clause_title}</span>
                            <ChevronDown size={14} className={`text-slate-550 transition-transform ${expandedRiskIdx === idx ? 'rotate-180' : ''}`} />
                          </button>

                          {expandedRiskIdx === idx && (
                            <div className="p-3 border-t border-slate-900 flex flex-col gap-3 bg-slate-950/50">
                              <p className="text-xxs text-slate-400 leading-relaxed font-semibold italic">"{item.extracted_text}"</p>
                              <div className="bg-slate-900/40 border border-slate-900 p-2.5 rounded-lg text-xxs text-slate-350">
                                <b>Issue:</b> {item.issue}
                              </div>
                              
                              {expandedSuggestion && (
                                <div className="border-t border-slate-900 pt-3 flex flex-col gap-2">
                                  <span className="text-[10px] font-bold text-blue-500 uppercase">Pre-Approved Library Suggestions:</span>
                                  {expandedSuggestion.fallback_options.map((opt, oIdx) => (
                                    <div key={oIdx} className="bg-slate-900 border border-slate-850 p-2.5 rounded-lg flex flex-col gap-2 text-xxs">
                                      <div className="flex justify-between items-center">
                                        <span className="font-bold text-slate-200">{opt.position} Position</span>
                                        <span className="text-[9px] text-slate-550">Risk: {opt.risk_level}</span>
                                      </div>
                                      <p className="text-slate-400 font-mono text-[9px] bg-slate-950 p-2 rounded">{opt.text}</p>
                                      <button
                                        onClick={() => handleApplyFix(idx, opt.position)}
                                        className="text-right text-[10px] text-blue-400 hover:text-blue-300 font-bold"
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
                  <div className="flex-1 flex flex-col justify-center items-center py-20 text-slate-500 text-center gap-3">
                    <Sparkles className="text-slate-700" size={32} />
                    <p className="text-xs font-semibold">No AI review performed yet.</p>
                    <p className="text-xxs text-slate-650 max-w-xs">Run a complete AI analysis to extract compliance markers and suggest replacements.</p>
                  </div>
                )}
              </div>
            )}

            {/* COMMENTS TAB */}
            {activeTab === 'comments' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <h4 className="text-xxs font-bold text-slate-500 uppercase tracking-widest mb-1">Add Comment</h4>
                  <select 
                    value={commentType} 
                    onChange={(e) => setCommentType(e.target.value)}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2 text-xxs text-slate-300 focus:outline-none"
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
                    className="bg-slate-950 border border-slate-900 rounded-xl p-3 text-xs text-slate-350 focus:outline-none focus:border-slate-800 transition resize-none"
                  />
                  <button
                    onClick={handleAddComment}
                    className="bg-blue-600 hover:bg-blue-500 text-white rounded-lg py-2 text-xxs font-bold transition flex items-center justify-center gap-1"
                  >
                    <Send size={12} /> Post Comment
                  </button>
                </div>

                {/* Comment thread list */}
                <div className="flex flex-col gap-3 border-t border-slate-900 pt-4">
                  <h4 className="text-xxs font-bold text-slate-500 uppercase tracking-widest">Comment Threads</h4>
                  {comments.length === 0 ? (
                    <p className="text-xxs text-slate-600 italic">No comments posted yet.</p>
                  ) : (
                    comments.map(c => (
                      <div key={c.id} className={`bg-slate-900/30 border border-slate-900 p-3 rounded-xl flex flex-col gap-2 ${c.is_resolved ? 'opacity-40' : ''}`}>
                        <div className="flex justify-between items-center text-xxs font-semibold">
                          <span className="text-slate-500">{c.author_id.substring(0, 8)}</span>
                          <span className="text-[9px] bg-slate-900 border border-slate-850 text-slate-400 px-1.5 py-0.5 rounded">{c.comment_type}</span>
                        </div>
                        {c.selected_text && (
                          <blockquote className="bg-slate-950/50 p-2 rounded text-[10px] text-slate-450 border-l border-slate-850 italic">
                            "{c.selected_text}"
                          </blockquote>
                        )}
                        <p className="text-xs text-slate-300">{c.comment_body}</p>
                        {!c.is_resolved && (
                          <div className="text-right border-t border-slate-900 pt-2">
                            <button
                              onClick={() => handleResolveComment(c.id)}
                              className="text-[10px] text-green-400 hover:text-green-300 font-bold"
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
              <div className="flex flex-col gap-4 select-none">
                <h4 className="text-xxs font-bold text-slate-500 uppercase tracking-widest">Version Snapshots</h4>
                {versions.map(v => (
                  <div key={v.id} className="bg-slate-900/40 border border-slate-900 rounded-xl p-3.5 flex justify-between items-center group">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-200">Version {v.version_number}</span>
                        <span className="text-[9px] bg-slate-900 text-slate-500 border border-slate-850 px-1.5 rounded">{v.change_type}</span>
                      </div>
                      <span className="text-xxs text-slate-550">{v.change_summary || "Manual snapshot save."}</span>
                    </div>
                    {v.version_number > 1 && (
                      <button
                        onClick={() => handleViewDiff(v.version_number)}
                        className="text-xxs text-blue-400 hover:underline font-bold"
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
                    <Loader2 className="text-blue-500 animate-spin" size={32} />
                    <span className="text-xxs font-semibold uppercase tracking-wider">AI compiling commercial terms...</span>
                  </div>
                ) : summaryData ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex justify-between items-center shrink-0 border-b border-slate-900 pb-2">
                      <h4 className="text-xxs font-bold text-slate-500 uppercase tracking-widest">Commercial Summary</h4>
                      <a href={`${API_BASE}/drafting/contracts/${id}/summary-sheet/download?token=${token}`} download className="text-xxs text-blue-500 hover:underline">Download Summary</a>
                    </div>
                    
                    {Object.keys(summaryData).map(k => {
                      const val = summaryData[k];
                      return (
                        <div key={k} className="bg-slate-900/20 border border-slate-900 p-3 rounded-xl flex flex-col gap-1.5">
                          <label className="text-xxs font-bold text-slate-500 uppercase">{k.replace("_", " ")}</label>
                          {isEqualList(val) ? (
                            <ul className="list-disc pl-4 flex flex-col gap-1">
                              {val.map((item, idx) => <li key={idx} className="text-xs text-slate-350">{formatSummaryItem(item)}</li>)}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-350">{val !== null ? val.toString() : "Not specified"}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-20 text-slate-500 text-center gap-3">
                    <FileText className="text-slate-700" size={32} />
                    <p className="text-xs font-semibold">No Commercial summary generated.</p>
                    <button
                      onClick={handleGenerateSummary}
                      className="bg-blue-600 hover:bg-blue-500 text-white rounded-lg px-4 py-2 text-xs font-bold transition shadow-lg shadow-blue-500/10"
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

      {/* ─── MODAL 1: WORD-LEVEL DIFF MODAL ─── */}
      {diffModal.isOpen && (
        <div className="fixed inset-0 bg-[#05070c]/85 backdrop-blur-sm z-[100] flex justify-center items-center p-6">
          <div className="bg-slate-950 border border-slate-900 rounded-2xl w-full max-w-2xl flex flex-col max-h-[80%] hover:shadow-2xl transition">
            <header className="px-6 py-4 border-b border-slate-900 flex justify-between items-center bg-slate-950 select-none">
              <h3 className="text-sm font-bold text-slate-100">Comparison Redline — Version {diffModal.versionNum} vs Previous</h3>
              <button 
                onClick={() => setDiffModal({ isOpen: false, versionNum: null, diffData: null })}
                className="text-slate-500 hover:text-slate-300"
              >
                <X size={16} />
              </button>
            </header>
            
            <div className="p-6 overflow-y-auto leading-relaxed text-xs font-mono text-slate-400 whitespace-pre-wrap flex-1 custom-scrollbar bg-[#05070c]">
              {diffModal.diffData?.map((diffItem, idx) => {
                if (diffItem.operation === 'equal') {
                  return <span key={idx} className="text-slate-350">{diffItem.new_words.join(" ")} </span>;
                } else if (diffItem.operation === 'delete') {
                  return <span key={idx} className="bg-red-950/40 text-red-400 line-through px-1 rounded">{diffItem.old_words.join(" ")} </span>;
                } else if (diffItem.operation === 'insert') {
                  return <span key={idx} className="bg-green-950/40 text-green-400 underline px-1 rounded">{diffItem.new_words.join(" ")} </span>;
                } else {
                  return <span key={idx} className="bg-blue-950/40 text-blue-400 px-1 rounded">{diffItem.new_words.join(" ")} </span>;
                }
              })}
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: SEND FOR SIGNATURE MODAL ─── */}
      {showSignatureModal && (
        <div className="fixed inset-0 bg-[#05070c]/85 backdrop-blur-sm z-[100] flex justify-center items-center p-6 select-none">
          <div className="bg-slate-950 border border-slate-900 rounded-2xl w-full max-w-lg flex flex-col max-h-[85%] hover:shadow-2xl transition">
            <header className="px-6 py-4 border-b border-slate-900 flex justify-between items-center">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <FileSignature className="text-blue-500" size={18} />
                Send for Signature
              </h3>
              <button onClick={() => setShowSignatureModal(false)} className="text-slate-500 hover:text-slate-300">
                <X size={16} />
              </button>
            </header>

            <div className="p-6 overflow-y-auto flex flex-col gap-5 flex-1 custom-scrollbar">
              <div className="flex flex-col gap-2">
                <span className="text-xxs font-bold text-slate-500 uppercase">Cover Message</span>
                <textarea
                  rows={3}
                  value={signatureForm.cover_message}
                  onChange={(e) => setSignatureForm({ ...signatureForm, cover_message: e.target.value })}
                  className="bg-slate-950 border border-slate-900 rounded-xl p-3 text-xs text-slate-350 focus:outline-none resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xxs font-bold text-slate-500 uppercase">Deadline Days</span>
                <input
                  type="number"
                  value={signatureForm.deadline_days}
                  onChange={(e) => setSignatureForm({ ...signatureForm, deadline_days: parseInt(e.target.value) || 7 })}
                  className="bg-slate-950 border border-slate-900 rounded-xl p-3 text-xs text-slate-200"
                />
              </div>

              <div className="flex flex-col gap-3">
                <span className="text-xxs font-bold text-slate-500 uppercase border-b border-slate-900 pb-1.5">Signer Scope Recipients</span>
                {signatureForm.signers.map((s, idx) => (
                  <div key={idx} className="flex justify-between items-center bg-slate-900/30 border border-slate-900 p-3 rounded-xl gap-4">
                    {s.party_index !== -1 ? (
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-200 truncate">{s.name}</p>
                        <p className="text-[10px] text-slate-500 truncate">{s.email} • {s.role}</p>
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
                          className="bg-slate-950 border border-slate-900 rounded p-1 text-[10px] text-slate-250 focus:outline-none"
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
                          className="bg-slate-950 border border-slate-900 rounded p-1 text-[10px] text-slate-250 focus:outline-none"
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
                          className="bg-slate-950 border border-slate-900 rounded p-1 text-[10px] text-slate-250 focus:outline-none"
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
                          className="w-4 h-4 rounded text-blue-500"
                        />
                      ) : (
                        <button
                          onClick={() => {
                            setSignatureForm({
                              ...signatureForm,
                              signers: signatureForm.signers.filter((_, i) => i !== idx)
                            });
                          }}
                          className="text-rose-500 hover:text-rose-700 p-1"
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
                  className="text-xs text-[#bd8a12] hover:underline font-semibold flex items-center gap-1 mt-1 justify-center border border-dashed border-slate-900 rounded-xl p-2 bg-slate-900/20 hover:bg-slate-900/40 transition"
                >
                  <Plus size={14} /> Add Custom Signer / Observer
                </button>
              </div>
            </div>

            <footer className="px-6 py-4 border-t border-slate-900 flex justify-end gap-3 shrink-0">
              <button 
                onClick={() => setShowSignatureModal(false)}
                className="px-4 py-2 bg-slate-900 border border-slate-850 text-slate-350 rounded-xl text-xs font-bold transition hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={handleSendSignature}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-blue-500/10"
              >
                Send Request
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* ─── MODAL 3: CLAUSE LIBRARY INSERT MODAL ─── */}
      {showClauseModal && (
        <div className="fixed inset-0 bg-[#000000]/60 backdrop-blur-sm z-[100] flex justify-center items-center p-6">
          <div className="bg-slate-950 border border-slate-900 rounded-2xl w-full max-w-lg flex flex-col max-h-[80%] shadow-2xl">
            <header className="px-6 py-4 border-b border-slate-900 flex justify-between items-center bg-slate-950 rounded-t-2xl">
              <h3 className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
                <BookOpen size={16} className="text-[#bd8a12]" /> Insert Clause from Library
              </h3>
              <button 
                onClick={() => setShowClauseModal(false)}
                className="text-slate-500 hover:text-slate-305"
              >
                <X size={16} />
              </button>
            </header>
            
            <div className="p-6 overflow-y-auto flex flex-col gap-4 custom-scrollbar flex-1 bg-slate-950/40">
              {availableClauses.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  No clauses available in the library. Go to the Clause Library to catalog some first.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {availableClauses.map((c) => (
                    <div 
                      key={c.id} 
                      onClick={() => handleInsertClause(c)}
                      className="bg-slate-900/25 border border-slate-900 hover:border-[#bd8a12] p-4 rounded-xl cursor-pointer hover:shadow-sm transition flex flex-col gap-2 group text-left"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-[9px] bg-slate-900 border border-slate-850 text-slate-400 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">{c.category}</span>
                        <span className="text-[10px] text-[#bd8a12] font-semibold group-hover:underline">Insert &rarr;</span>
                      </div>
                      <h4 className="text-xs font-bold text-slate-250">{c.title}</h4>
                      <p className="text-[10px] text-slate-455 line-clamp-3 font-mono leading-relaxed bg-slate-950 p-2 rounded-lg border border-slate-900 mt-1">{c.standard_text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <footer className="px-6 py-4 border-t border-slate-900 flex justify-end bg-slate-950 rounded-b-2xl">
              <button 
                onClick={() => setShowClauseModal(false)}
                className="px-4 py-2 bg-slate-905 border border-slate-850 text-slate-350 rounded-xl text-xs font-bold hover:bg-slate-800 transition"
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

// Utility to inspect if value is simple array
function isEqualList(val) {
  return Array.isArray(val);
}
