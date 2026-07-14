import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { 
  ArrowLeft, Paperclip, Loader2, FileText, CheckCircle, 
  XCircle, Trash2, Send, Copy, Bookmark, Check, 
  ExternalLink, Download, FilePlus, ChevronRight, Gavel, 
  AlertTriangle, Lock, Eye, Star, Info, ShieldAlert, Sparkles
} from 'lucide-react';
import useResearchStream from '../hooks/useResearchStream';

const API_BASE = "http://127.0.0.1:8000";

const RESEARCH_TYPE_LABELS = {
  "CaseLaw": "Case Law Research",
  "Statute": "Statute Analysis",
  "Constitutional": "Constitutional Law",
  "ContractualPrinciples": "Contract Analysis",
  "CriminalLaw": "Criminal Law",
  "FamilyLaw": "Family Law",
  "InsolvencyIBC": "IBC / Insolvency",
  "TaxGST": "GST / Tax Law",
  "ArbitrationADR": "Arbitration / ADR",
  "IPLaw": "IP Law",
  "Custom": "Custom Research"
};

const JURISDICTION_LABELS = {
  "SupremeCourt": "Supreme Court of India",
  "HighCourt": "High Court",
  "DistrictCourt": "District Court",
  "NCLAT": "NCLAT",
  "NCLT": "NCLT",
  "SAT": "SAT",
  "ITAT": "ITAT",
  "AllIndianCourts": "All Indian Courts",
  "Custom": "Custom Jurisdiction"
};

const QUERY_MODES = [
  { label: "General Query", value: "Query" },
  { label: "Find Case Law", value: "CaseLawResponse" },
  { label: "Analyse Statute", value: "StatuteAnalysis" },
  { label: "Build Arguments", value: "ArgumentFramework" },
  { label: "Counter-Arguments", value: "CounterArguments" },
  { label: "Summarise Document", value: "Query" }, // Toggled ON fallback
  { label: "Draft Pleading", value: "DraftPleading" },
  { label: "Check Compliance", value: "LegalAnalysis" }
];

export default function ResearchChat() {
  const { id: sessionId } = useParams();
  const navigate = useNavigate();
  
  const [session, setSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [outputs, setOutputs] = useState([]);
  const [matters, setMatters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Active document context toggled for next message
  const [activeDocId, setActiveDocId] = useState(null);
  
  // Right sidebar tabs: 'authorities' or 'outputs'
  const [activeTab, setActiveTab] = useState('authorities');
  
  // Query mode pill state
  const [selectedModeIdx, setSelectedModeIdx] = useState(0);
  const [queryText, setQueryText] = useState('');
  
  // Generate button loading states
  const [generatingOutputType, setGeneratingOutputType] = useState(null);
  
  // Document uploading state
  const [uploading, setUploading] = useState(false);

  // Modals state
  const [selectedOutput, setSelectedOutput] = useState(null);
  const [ratingValue, setRatingValue] = useState(0);
  const [feedbackSuccess, setFeedbackSuccess] = useState(false);
  const [savingToMatter, setSavingToMatter] = useState(false);

  const [verifiedCitations, setVerifiedCitations] = useState({});

  const chatScrollRef = useRef(null);
  const fileInputRef = useRef(null);

  // Callback when streaming finishes
  const onDone = useCallback((messageId, finalContent) => {
    // Refresh session details to load the updated database state
    fetchSessionData(false);
    showToast("LEXIS response compiled successfully.");
  }, [sessionId]);

  // Hook for streaming SSE
  const { 
    streaming, 
    streamingContent, 
    citations: streamedCitations, 
    sendMessage 
  } = useResearchStream(sessionId, onDone);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchSessionData = async (showLoader = true, signal = null) => {
    if (showLoader) setLoading(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/research/sessions/${sessionId}`, {
        headers: { "Authorization": `Bearer ${token}` },
        signal
      });
      if (!res.ok) throw new Error("Failed to load session details.");
      const data = await res.json();
      setSession(data);
      setMessages(data.messages || []);
      setDocuments(data.documents || []);
      setOutputs(data.outputs || []);
    } catch (err) {
      if (err.name === 'AbortError') return; // Ignore cancelled requests
      setError(err.message);
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  const fetchMatters = async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/matters/`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setMatters(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Decode role
  useEffect(() => {
    // Reset all session-specific states before loading the new session
    setSession(null);
    setMessages([]);
    setDocuments([]);
    setOutputs([]);
    setActiveDocId(null);
    setQueryText('');
    setSelectedModeIdx(0);
    setSelectedOutput(null);
    setRatingValue(0);
    setFeedbackSuccess(false);
    setVerifiedCitations({});
    setActiveTab('authorities'); // Always reset to Authorities tab to avoid stale output panel

    const token = localStorage.getItem("lexdocx_token");
    if (token) {
      try {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(window.atob(base64));
        setIsAdmin((payload.role || "").toUpperCase() === "ADMIN");
      } catch (err) {
        console.error(err);
      }
    }

    // Use AbortController to cancel any in-flight fetch from a previous session
    const controller = new AbortController();
    fetchSessionData(true, controller.signal);
    fetchMatters();

    return () => controller.abort(); // Cleanup: cancel fetch on sessionId change or unmount
  }, [sessionId]);

  // Scroll chat window to bottom
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, streamingContent]);

  // Auto scroll input area size
  const handleTextareaChange = (e) => {
    setQueryText(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 150)}px`;
  };

  // Format characters count to estimated tokens
  const getEstimatedTokens = () => {
    let totalChars = queryText.length;
    messages.forEach(m => totalChars += (m.content || '').length);
    return Math.round(totalChars / 4);
  };

  const handleSend = () => {
    if (!queryText.trim() || streaming) return;
    const mode = QUERY_MODES[selectedModeIdx];
    
    const tempUserMsg = {
      id: `temp-user-${Date.now()}`,
      role: "User",
      content: queryText,
      message_type: mode.value,
      attached_document_id: activeDocId,
      sequence_number: messages.length + 1,
      created_at: new Date().toISOString()
    };
    setMessages(prev => [...prev, tempUserMsg]);

    sendMessage(queryText, mode.value, activeDocId);
    setQueryText('');
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['pdf', 'docx', 'txt'].includes(ext)) {
      showToast("Only .pdf, .docx, and .txt files are accepted.", "error");
      return;
    }

    if (file.size > 30 * 1024 * 1024) {
      showToast("File size exceeds 30MB limit.", "error");
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/research/sessions/${sessionId}/documents/upload`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`
        },
        body: formData
      });

      if (!res.ok) {
        throw new Error("Failed to upload document.");
      }

      const data = await res.json();
      const newDoc = {
        id: data.document_id,
        original_filename: file.name,
        processing_status: "Uploading",
        page_count: null,
        word_count: null,
        total_chunks: null
      };

      setDocuments(prev => [newDoc, ...prev]);
      showToast("Document uploaded. Commencing processing pipeline.");
      pollDocStatus(data.document_id);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const pollDocStatus = (docId) => {
    const interval = setInterval(async () => {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/research/documents/${docId}/status`, {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });
        if (res.ok) {
          const status = await res.json();
          setDocuments(prev => prev.map(d => d.id === docId ? { ...d, ...status } : d));
          
          if (status.processing_status === 'Ready' || status.processing_status === 'Failed') {
            clearInterval(interval);
            if (status.processing_status === 'Ready') {
              showToast("Document analysis ready for context.");
            } else {
              showToast("Document processing pipeline failed.", "error");
            }
          }
        }
      } catch (err) {
        console.error(err);
        clearInterval(interval);
      }
    }, 2000);
  };

  const handleDocDelete = (docId) => {
    // Simulate deletion locally as requested
    setDocuments(prev => prev.filter(d => d.id !== docId));
    if (activeDocId === docId) {
      setActiveDocId(null);
    }
    showToast("Document removed from workspace.");
  };

  const handleGenerate = async (type) => {
    setGeneratingOutputType(type);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/research/sessions/${sessionId}/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ output_type: type })
      });

      if (!res.ok) throw new Error("Compilation failed.");
      const raw = await res.json();
      // Normalize: generate endpoint returns `output_id`, session endpoint returns `id`
      const outputData = { ...raw, id: raw.output_id || raw.id };
      setOutputs(prev => [outputData, ...prev]);
      setActiveTab('outputs');
      showToast(`${type.replace(/([A-Z])/g, ' $1').trim()} compiled successfully.`);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setGeneratingOutputType(null);
    }
  };

  const handleArchiveSession = async () => {
    if (!window.confirm("Are you sure you want to archive this research session?")) return;
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/research/sessions/${sessionId}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (res.ok) {
        showToast("Research session archived.");
        navigate('/legal-research');
      }
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleDownloadPDF = async (outputId, title) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/research/outputs/${outputId}/download`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("PDF download failed.");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title.replace(/\s+/g, '_')}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleExtractToKB = async (outputId) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/research/outputs/${outputId}/extract-to-kb`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("KB extraction failed.");
      showToast("Successfully sent to AI Knowledge Base extraction pipeline!");
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleCopyText = (content) => {
    navigator.clipboard.writeText(content);
    showToast("Content copied to clipboard.");
  };

  const submitFeedback = async (rating) => {
    if (!selectedOutput) return;
    setRatingValue(rating);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/research/outputs/${selectedOutput.output_id || selectedOutput.id}/feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          accuracy_rating: rating,
          citation_correct: true
        })
      });
      if (res.ok) {
        setFeedbackSuccess(true);
        showToast("Accuracy rating recorded.");
      }
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleSaveToMatter = (matterName) => {
    setSavingToMatter(true);
    setTimeout(() => {
      setSavingToMatter(false);
      showToast(`Output saved to matter: ${matterName}`);
    }, 1000);
  };

  const getCitationsList = () => {
    const list = [...streamedCitations];
    
    // Extract citations from static/existing messages
    const citationRegex = /([\w\s]+\s+v\.?\s+[\w\s]+)\s+\((\d{4})\)/gi;
    messages.forEach(m => {
      if (m.role === 'Assistant') {
        let match;
        while ((match = citationRegex.exec(m.content)) !== null) {
          if (!list.some(c => (typeof c === 'string' ? c : c.text) === match[0])) {
            list.push({ text: match[0], verified: false });
          }
        }
      }
    });

    return list.map(c => typeof c === 'string' ? { text: c, verified: false } : c);
  };

  const allCitations = getCitationsList();

  const handleCopyAllCitations = () => {
    const text = allCitations.map((c, i) => `${i + 1}. ${c.text}`).join('\n');
    navigator.clipboard.writeText(text);
    showToast("All citations copied as bibliography.");
  };

  const handleExportCitations = () => {
    const text = allCitations.map((c, i) => `${i + 1}. ${c.text}`).join('\n');
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Bibliography_Session_${sessionId}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const checkUncertainty = (content) => {
    if (!content) return false;
    const lower = content.toLowerCase();
    return (
      lower.includes("cannot confirm") ||
      lower.includes("not certain") ||
      lower.includes("please verify") ||
      lower.includes("unable to locate") ||
      lower.includes("i am not aware of")
    );
  };

  const CitationChip = ({ text }) => (
    <span 
      title="Verify on SCC Online · Manupatra · IndianKanoon before filing"
      className="inline-flex flex-col bg-indigo-950/50 text-indigo-300 border border-indigo-900/50 rounded px-2 py-1 mx-1 my-1 text-[11px] font-sans align-middle select-none hover:border-indigo-650 transition cursor-pointer"
    >
      <span className="flex items-center gap-1 font-bold leading-none">
        ⚖️ {text}
      </span>
      <span className="flex items-center gap-1 text-[9px] text-amber-500 font-semibold leading-none mt-1">
        ⚠️ Verify before use
      </span>
    </span>
  );

  return (
    <div className="h-screen bg-[#070b13] text-[#e2e8f0] font-sans flex flex-col overflow-hidden">
      
      {/* Toast Overlay */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] border p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-pulse ${
          toast.type === 'success' 
            ? 'bg-green-950/90 border-green-700 text-green-200' 
            : 'bg-red-950/90 border-red-700 text-red-200'
        }`}>
          <span className="font-semibold text-xs">{toast.message}</span>
        </div>
      )}

      {/* Top Header Navigation */}
      <div className="bg-slate-950/60 border-b border-slate-900 px-6 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Link to="/legal-research" className="p-1.5 hover:bg-slate-900 rounded-lg text-slate-400 hover:text-slate-200 transition">
            <ArrowLeft size={16} />
          </Link>
          <div className="h-4 w-[1px] bg-slate-800" />
          <h1 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Gavel className="text-blue-500" size={16} />
            {session ? session.title : "Research Chat"}
          </h1>
          {session && (
            <>
              <span className="px-2 py-0.5 bg-blue-950/40 text-blue-400 border border-blue-900/50 rounded text-[10px] uppercase font-bold tracking-wider">
                {RESEARCH_TYPE_LABELS[session.research_type] || session.research_type}
              </span>
              <span className="px-2 py-0.5 bg-slate-800 text-slate-350 border border-slate-700/50 rounded text-[10px] uppercase font-bold tracking-wider">
                {session.jurisdiction === 'Custom' ? session.jurisdiction_custom : JURISDICTION_LABELS[session.jurisdiction] || session.jurisdiction}
              </span>
            </>
          )}
        </div>

        {isAdmin && (
          <button
            onClick={handleArchiveSession}
            className="text-xs bg-red-950/40 hover:bg-red-900/40 text-red-400 border border-red-900/50 font-semibold py-1.5 px-3 rounded-lg transition"
          >
            Archive Session
          </button>
        )}
      </div>

      {/* Main Container */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT SIDEBAR (220px) */}
        <aside className="w-[220px] bg-slate-950/30 border-r border-slate-900 flex flex-col p-4 overflow-y-auto custom-scrollbar shrink-0 justify-between">
          
          <div className="flex flex-col gap-6">
            {/* Session Info */}
            {session && (
              <div className="border-b border-slate-900 pb-4">
                <p className="text-xs font-semibold text-slate-400 mb-1">Active Session</p>
                <p className="text-sm font-bold text-slate-100 truncate mb-2">{session.title}</p>
                <p className="text-[10px] text-slate-500">
                  Created: {new Date(session.created_at).toLocaleDateString()}
                </p>
              </div>
            )}

            {/* Documents Section */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Documents</h3>
                <button
                  onClick={handleUploadClick}
                  disabled={uploading}
                  className="p-1 hover:bg-slate-900 rounded text-slate-400 hover:text-slate-200 transition"
                  title="Upload PDF, DOCX or TXT"
                >
                  {uploading ? <Loader2 size={14} className="animate-spin" /> : <Paperclip size={14} />}
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  className="hidden"
                  accept=".pdf,.docx,.txt"
                />
              </div>

              {documents.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  {documents.map((doc) => {
                    const isReady = doc.processing_status === 'Ready';
                    const isFailed = doc.processing_status === 'Failed';
                    const isActive = activeDocId === doc.id;
                    const lowConfidence = isReady && doc.ocr_confidence_score !== null && doc.ocr_confidence_score < 0.7;

                    return (
                      <div 
                        key={doc.id}
                        className={`p-2.5 rounded-lg border ${
                          isActive 
                            ? 'bg-blue-950/20 border-blue-800' 
                            : 'bg-slate-900/40 border-slate-850'
                        } flex flex-col gap-1.5 relative`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <p className="text-xs font-semibold text-slate-200 truncate pr-4" title={doc.original_filename}>
                            {doc.original_filename}
                          </p>
                          <button
                            onClick={() => handleDocDelete(doc.id)}
                            className="text-slate-500 hover:text-red-400 absolute top-2 right-2 p-0.5"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>

                        {/* Status bar */}
                        {!isReady && !isFailed && (
                          <div className="flex items-center gap-1.5 text-[9px] text-blue-400">
                            <Loader2 size={10} className="animate-spin text-blue-500" />
                            <span>[{doc.processing_status || 'Converting'}...]</span>
                          </div>
                        )}

                        {isFailed && (
                          <div 
                            title={doc.error_message || "Unknown error"}
                            className="flex items-center gap-1.5 text-[9px] text-red-400 cursor-help"
                          >
                            <XCircle size={10} />
                            <span>[Failed ✗]</span>
                          </div>
                        )}

                        {isReady && (
                          <div className="flex flex-col gap-1">
                            <span className="text-[9px] text-slate-550 leading-none">
                              {doc.page_count || 0} pages · {doc.word_count || 0} words
                            </span>
                            
                            <div className="flex items-center gap-1 flex-wrap mt-0.5">
                              {doc.ocr_used && (
                                <span className="bg-blue-950/60 text-blue-450 border border-blue-900/40 text-[8px] font-bold px-1 rounded">OCR</span>
                              )}
                              {lowConfidence && (
                                <span 
                                  title="Scan quality is low. Review AI analysis carefully."
                                  className="bg-amber-950/60 text-amber-450 border border-amber-900/40 text-[8px] font-bold px-1 rounded flex items-center gap-0.5 cursor-help"
                                >
                                  <ShieldAlert size={8} />
                                  Low Conf
                                </span>
                              )}
                            </div>

                            {/* Use in chat Toggle */}
                            <button
                              onClick={() => setActiveDocId(isActive ? null : doc.id)}
                              className={`w-full mt-1.5 py-1 rounded text-[9px] font-bold border transition ${
                                isActive 
                                  ? 'bg-green-600 border-green-500 text-white hover:bg-green-700' 
                                  : 'bg-slate-850 hover:bg-slate-800 border-slate-750 text-slate-300'
                              }`}
                            >
                              {isActive ? 'Context: Active' : 'Use in chat'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[10px] text-slate-600 text-center py-6 border border-dashed border-slate-850 rounded-lg">
                  No session files.
                </p>
              )}
            </div>
          </div>

          {/* Generate Outputs Section */}
          <div className="border-t border-slate-900 pt-4 mt-6">
            <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider mb-3">Generate</h3>
            <div className="flex flex-col gap-1.5">
              {[
                { label: "📄 Legal Memo", value: "LegalMemo" },
                { label: "⚖️ Argument Brief", value: "ArgumentBrief" },
                { label: "📋 Case Summary", value: "CaseSummary" },
                { label: "⚠️ Risk Matrix", value: "RiskMatrix" },
                { label: "📝 Draft Pleading", value: "DraftPleading" }
              ].map((out) => {
                const isGenerating = generatingOutputType === out.value;
                return (
                  <button
                    key={out.value}
                    onClick={() => handleGenerate(out.value)}
                    disabled={isGenerating || streaming}
                    className="w-full text-left py-1.5 px-2.5 rounded border border-slate-850 hover:border-blue-500 text-xs text-slate-300 hover:text-white transition flex items-center justify-between"
                  >
                    <span>{out.label}</span>
                    {isGenerating && <Loader2 size={10} className="animate-spin text-blue-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

        </aside>

        {/* CHAT PANEL (CENTER) */}
        <div className="flex-1 flex flex-col bg-slate-950/15 overflow-hidden">
          
          {/* Messages list */}
          <div 
            ref={chatScrollRef}
            className="flex-1 overflow-y-auto p-6 flex flex-col gap-6 custom-scrollbar"
          >
            {messages.length > 0 ? (
              messages.map((msg, index) => {
                const isUser = msg.role === 'User';
                const hasAttachment = msg.attached_document_id && !isUser;
                const matchedDoc = hasAttachment ? documents.find(d => d.id === msg.attached_document_id) : null;
                const hasUncertainty = !isUser && checkUncertainty(msg.content);

                return (
                  <div 
                    key={msg.id || index}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} max-w-3xl ${isUser ? 'self-end' : 'self-start'} w-full`}
                  >
                    {/* Uncertainty Banner */}
                    {hasUncertainty && (
                      <div className="w-full bg-amber-950/20 border border-amber-900/50 text-amber-300 text-xs px-3.5 py-2.5 rounded-t-xl flex items-center gap-2">
                        <AlertTriangle size={14} className="text-amber-500 shrink-0" />
                        <span className="font-semibold">LEXIS has flagged uncertainty in this response. Independent verification needed.</span>
                      </div>
                    )}

                    <div className={`p-4 rounded-xl border ${
                      isUser 
                        ? 'bg-blue-600/90 text-white border-blue-600 rounded-tr-none' 
                        : 'bg-slate-900/30 border-slate-850 text-slate-200 rounded-tl-none shadow-sm'
                    } w-full`}>
                      
                      {/* Message Content */}
                      <div className="prose prose-invert text-xs leading-relaxed max-w-none">
                        {isUser ? (
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        ) : (
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              h2: ({node, ...props}) => <div className="text-base font-bold border-b border-slate-800 pb-1 mt-4 mb-2 text-slate-100" {...props} />,
                              h3: ({node, ...props}) => <div className="text-sm font-semibold mt-3 mb-1 text-slate-200" {...props} />,
                              strong: ({node, children, ...props}) => {
                                const text = React.Children.toArray(children).join("");
                                const citationRegex = /([\w\s]+\s+v\.?\s+[\w\s]+)\s+\((\d{4})\)/i;
                                if (citationRegex.test(text)) {
                                  return <CitationChip text={text} />;
                                }
                                return <strong className="font-bold text-slate-100" {...props}>{children}</strong>;
                              },
                              table: ({node, ...props}) => (
                                <div className="overflow-x-auto my-3 border border-slate-800 rounded-lg">
                                  <table className="min-w-full divide-y divide-slate-850 text-left text-xs text-slate-350" {...props} />
                                </div>
                              ),
                              thead: ({node, ...props}) => <thead className="bg-slate-900/60 text-slate-300 font-bold uppercase text-[10px] tracking-wider" {...props} />,
                              tbody: ({node, ...props}) => <tbody className="divide-y divide-slate-850" {...props} />,
                              tr: ({node, ...props}) => <tr className="hover:bg-slate-900/20 transition-colors" {...props} />,
                              th: ({node, ...props}) => <th className="px-4 py-2" {...props} />,
                              td: ({node, ...props}) => <td className="px-4 py-2" {...props} />,
                              blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-slate-700 bg-slate-900/40 px-4 py-2 my-2 text-slate-400 italic" {...props} />,
                              code: ({node, inline, ...props}) => (
                                inline 
                                  ? <code className="bg-slate-900 border border-slate-800 px-1 py-0.5 rounded text-xs font-mono text-blue-400" {...props} />
                                  : <pre className="bg-slate-900 border border-slate-800 p-3 rounded-lg overflow-x-auto my-2"><code className="text-xs font-mono text-slate-300" {...props} /></pre>
                              ),
                            }}
                          >
                            {msg.content}
                          </ReactMarkdown>
                        )}
                      </div>

                      {/* Attachment indication */}
                      {matchedDoc && (
                        <div className="flex items-center gap-1.5 mt-3 pt-2 border-t border-slate-800/40 text-[10px] text-slate-450">
                          <Paperclip size={10} />
                          <span>Analysed Context: {matchedDoc.original_filename}</span>
                        </div>
                      )}
                    </div>

                    {/* Footer Info / Action Row */}
                    <div className="flex items-center justify-between w-full mt-2 px-1 text-[10px] text-slate-500">
                      <div>
                        <span>{new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                        {!isUser && (
                          <span className="ml-2 bg-slate-850/50 border border-slate-800 px-1.5 py-0.5 rounded text-[8px] font-mono">
                            ~{Math.round(msg.content.length / 4)} tokens
                          </span>
                        )}
                        {isUser && (
                          <span className="ml-2 bg-blue-950/20 border border-blue-900/30 px-1.5 py-0.5 rounded text-[8px] text-blue-400 font-bold uppercase tracking-wide">
                            {msg.message_type}
                          </span>
                        )}
                      </div>
                      
                      {!isUser && msg.content && (
                        <div className="flex items-center gap-2.5">
                          <button
                            onClick={() => handleCopyText(msg.content)}
                            className="hover:text-slate-300 flex items-center gap-0.5 transition"
                            title="Copy response"
                          >
                            <Copy size={11} />
                            Copy
                          </button>
                          
                          <button
                            onClick={() => {
                              const syntheticOutput = {
                                id: `msg-out-${msg.id}`,
                                title: `Compiled Message ${msg.sequence_number}`,
                                output_type: "ResearchNote",
                                markdown_content: msg.content,
                                created_at: new Date().toISOString()
                              };
                              setSelectedOutput(syntheticOutput);
                            }}
                            className="hover:text-slate-300 flex items-center gap-0.5 transition"
                            title="View as Output"
                          >
                            <Bookmark size={11} />
                            Save Note
                          </button>
                        </div>
                      )}
                    </div>

                  </div>
                );
              })
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center opacity-40 py-20">
                <Gavel size={40} className="text-slate-600 mb-2" />
                <p className="text-xs text-slate-500">No message logs. Ask LEXIS a legal query below.</p>
              </div>
            )}

            {/* Streaming Message render */}
            {streaming && streamingContent && (
              <div className="flex flex-col items-start max-w-3xl self-start w-full animate-pulse">
                <div className="p-4 rounded-xl border bg-slate-900/30 border-slate-850 text-slate-200 rounded-tl-none w-full">
                  <div className="prose prose-invert text-xs leading-relaxed max-w-none font-mono">
                    {streamingContent}
                    <span className="inline-block w-1.5 h-3.5 bg-blue-500 ml-0.5 animate-ping">▋</span>
                  </div>
                </div>
                <div className="mt-2 text-[10px] text-slate-500 flex items-center gap-1.5">
                  <Loader2 size={10} className="animate-spin text-blue-500" />
                  <span>LEXIS is researching...</span>
                </div>
              </div>
            )}

          </div>

          {/* ACTIVE DOCUMENT BANNER */}
          {activeDocId && (
            (() => {
              const activeDoc = documents.find(d => d.id === activeDocId);
              if (!activeDoc) return null;
              return (
                <div className="bg-blue-950/30 border-y border-blue-900/40 px-6 py-2 flex items-center justify-between text-xs text-blue-300">
                  <div className="flex items-center gap-2">
                    <Paperclip size={12} className="text-blue-400 shrink-0" />
                    <span>
                      Analysing document: <strong className="font-semibold text-slate-200">{activeDoc.original_filename}</strong> · {activeDoc.page_count || 0} pages · Ready ✓
                    </span>
                  </div>
                  <button 
                    onClick={() => setActiveDocId(null)}
                    className="text-slate-500 hover:text-slate-350 text-xs font-bold uppercase transition"
                  >
                    [Remove ×]
                  </button>
                </div>
              );
            })()
          )}

          {/* Sticky Input Area */}
          <div className="border-t border-slate-900 bg-slate-950/40 p-4 shrink-0">
            {/* Mode Selector pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-3 scrollbar-none scroll-smooth mb-2 flex-nowrap">
              {QUERY_MODES.map((mode, idx) => {
                const isSelected = selectedModeIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedModeIdx(idx)}
                    className={`px-3 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition cursor-pointer ${
                      isSelected 
                        ? 'bg-blue-600 text-white shadow shadow-blue-900/20' 
                        : 'bg-slate-900/80 border border-slate-850 text-slate-400 hover:text-slate-200 hover:border-slate-800'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>

            {/* Input area */}
            <div className="bg-slate-900 border border-slate-850 rounded-xl p-2.5 flex flex-col gap-2 relative">
              <textarea
                value={queryText}
                onChange={handleTextareaChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                disabled={streaming}
                placeholder="Ask LEXIS anything about Indian law..."
                rows={1}
                className="w-full bg-transparent text-slate-100 text-xs placeholder-slate-600 focus:outline-none resize-none overflow-y-auto leading-relaxed max-h-[120px]"
              />

              <div className="flex items-center justify-between border-t border-slate-850/60 pt-2.5 mt-1">
                {/* Left indicators */}
                <div className="flex items-center gap-3 text-[9px]">
                  <span className={`font-bold ${
                    getEstimatedTokens() > 7500 ? 'text-red-500' : getEstimatedTokens() > 6000 ? 'text-amber-500' : 'text-slate-500'
                  }`}>
                    ~{getEstimatedTokens()} / 8192 tokens
                  </span>
                </div>

                {/* Right button */}
                <button
                  onClick={handleSend}
                  disabled={!queryText.trim() || streaming}
                  className="bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 text-white font-bold p-2 rounded-lg transition disabled:opacity-40 flex items-center justify-center border-none cursor-pointer"
                >
                  {streaming ? <Lock size={12} /> : <Send size={12} />}
                </button>
              </div>
            </div>
          </div>

        </div>

        {/* RIGHT SIDEBAR (260px) */}
        <aside className="w-[260px] bg-slate-950/30 border-l border-slate-900 flex flex-col overflow-hidden shrink-0">
          {/* Tab Selector */}
          <div className="flex border-b border-slate-900 shrink-0">
            {['authorities', 'outputs'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 py-3 text-[10px] font-bold uppercase tracking-wider transition border-none cursor-pointer ${
                  activeTab === tab 
                    ? 'bg-slate-900/60 text-slate-100 border-b-2 border-blue-500' 
                    : 'bg-transparent text-slate-500 hover:text-slate-350'
                }`}
              >
                {tab === 'authorities' ? 'Authorities' : 'Outputs'}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-4">
            
            {activeTab === 'authorities' && (
              <div className="flex flex-col justify-between h-full min-h-[400px]">
                
                {/* Citations List */}
                <div className="flex flex-col gap-3">
                  {allCitations.length > 0 ? (
                    allCitations.map((cit, idx) => {
                      const isVerified = verifiedCitations[cit.text];
                      return (
                        <div key={idx} className="p-3 bg-slate-900/40 border border-slate-850 rounded-xl flex flex-col gap-2">
                          <div className="flex items-start gap-1">
                            <span className="text-slate-500 mt-0.5">⚖️</span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-200 leading-snug break-words">
                                {cit.text}
                              </p>
                            </div>
                          </div>
                          
                          {/* Search / Verify Links */}
                          <div className="flex items-center justify-between border-t border-slate-850/40 pt-2 text-[9px]">
                            <div className="flex items-center gap-2">
                              <a 
                                href={`https://indiankanoon.org/search/?formInput=${encodeURIComponent(cit.text)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-slate-500 hover:text-blue-450 transition flex items-center gap-0.5 font-bold"
                              >
                                Kanoon <ExternalLink size={8} />
                              </a>
                              <a 
                                href="https://www.scconline.com"
                                target="_blank"
                                rel="noreferrer"
                                className="text-slate-500 hover:text-blue-450 transition flex items-center gap-0.5 font-bold"
                              >
                                SCC <ExternalLink size={8} />
                              </a>
                            </div>

                            <button
                              onClick={() => setVerifiedCitations(prev => ({ ...prev, [cit.text]: !isVerified }))}
                              className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase transition ${
                                isVerified 
                                  ? 'bg-green-950/40 text-green-400 border border-green-900/50' 
                                  : 'bg-slate-800 text-slate-450 hover:text-slate-300'
                              }`}
                            >
                              {isVerified ? 'Verified ✓' : 'Verify'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-10 opacity-30">
                      <Info size={28} className="mx-auto text-slate-500 mb-2" />
                      <p className="text-[10px] text-slate-400">No authorities identified in this research session.</p>
                    </div>
                  )}
                </div>

                {/* Footer Bibliography Options */}
                {allCitations.length > 0 && (
                  <div className="border-t border-slate-900 pt-4 mt-6 flex flex-col gap-2 shrink-0">
                    <button
                      onClick={handleCopyAllCitations}
                      className="w-full py-2 bg-slate-900/50 hover:bg-slate-800 text-[10px] font-semibold text-slate-300 border border-slate-850 hover:border-slate-800 rounded-lg transition"
                    >
                      Copy All Citations
                    </button>
                    <button
                      onClick={handleExportCitations}
                      className="w-full py-2 bg-slate-900/50 hover:bg-slate-800 text-[10px] font-semibold text-slate-300 border border-slate-850 hover:border-slate-800 rounded-lg transition"
                    >
                      Export Citations (.txt)
                    </button>
                  </div>
                )}

              </div>
            )}

            {activeTab === 'outputs' && (
              <div className="flex flex-col gap-3">
                {outputs.length > 0 ? (
                  outputs.map((out) => (
                    <div key={out.output_id || out.id} className="p-3 bg-slate-900/40 border border-slate-850 rounded-xl flex flex-col gap-2">
                      <div className="flex items-start gap-2">
                        <div className="bg-blue-600/10 p-1.5 rounded-lg border border-blue-900/50 text-blue-500 shrink-0">
                          <FileText size={14} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-200 leading-tight truncate">
                            {out.title}
                          </p>
                          <span className="text-[9px] text-slate-550">
                            {out.output_type.replace(/([A-Z])/g, ' $1').trim()}
                          </span>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 mt-1 border-t border-slate-850/40 pt-2 text-[9px]">
                        <button
                          onClick={() => setSelectedOutput(out)}
                          className="text-slate-450 hover:text-slate-200 font-bold transition flex items-center gap-0.5"
                        >
                          <Eye size={10} /> View
                        </button>
                        <span className="text-slate-800">|</span>
                        <button
                          onClick={() => handleDownloadPDF(out.output_id || out.id, out.title)}
                          className="text-slate-450 hover:text-slate-200 font-bold transition flex items-center gap-0.5"
                        >
                          <Download size={10} /> PDF
                        </button>
                        <span className="text-slate-800">|</span>
                        <button
                          onClick={() => handleExtractToKB(out.output_id || out.id)}
                          className="text-indigo-400 hover:text-indigo-300 font-bold transition flex items-center gap-0.5"
                          title="Extract legal principles into Knowledge Base"
                        >
                          <Sparkles size={10} /> Add to KB
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-10 opacity-30">
                    <FilePlus size={28} className="mx-auto text-slate-500 mb-2" />
                    <p className="text-[10px] text-slate-400">Generate legal memos or briefs using options in the left sidebar.</p>
                  </div>
                )}
              </div>
            )}

          </div>
        </aside>

      </div>

      {/* VIEW OUTPUT MODAL (FULL SCREEN) */}
      {selectedOutput && (
        <div className="fixed inset-0 z-50 bg-[#070b13] flex flex-col overflow-hidden animate-in fade-in duration-200">
          
          {/* Header Action Bar */}
          <div className="bg-slate-950/80 border-b border-slate-900 px-6 py-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <button 
                onClick={() => {
                  setSelectedOutput(null);
                  setFeedbackSuccess(false);
                  setRatingValue(0);
                }}
                className="p-1.5 hover:bg-slate-900 rounded-lg text-slate-400 hover:text-slate-200 transition"
              >
                <ArrowLeft size={16} />
              </button>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <FileText className="text-blue-500" size={16} />
                {selectedOutput.title}
              </h2>
              <span className="px-2 py-0.5 bg-blue-950/40 text-blue-400 border border-blue-900/50 rounded text-[10px] font-bold uppercase tracking-wider">
                {selectedOutput.output_type.replace(/([A-Z])/g, ' $1').trim()}
              </span>
            </div>

            <div className="flex items-center gap-3">
              {/* Save to matter dropdown mock */}
              {matters.length > 0 && (
                <select
                  onChange={(e) => e.target.value && handleSaveToMatter(e.target.selectedOptions[0].text)}
                  disabled={savingToMatter}
                  className="bg-slate-900 border border-slate-850 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-350 focus:outline-none"
                >
                  <option value="">📁 Save to Case Matter...</option>
                  {matters.map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              )}

              <button
                onClick={() => handleCopyText(selectedOutput.markdown_content)}
                className="bg-slate-900 hover:bg-slate-850 text-slate-200 font-bold py-1.5 px-3 rounded-lg border border-slate-800 text-[10px] flex items-center gap-1 transition"
              >
                <Copy size={11} /> Copy Content
              </button>

              <button
                onClick={() => handleExtractToKB(selectedOutput.output_id || selectedOutput.id)}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-1.5 px-3 rounded-lg text-[10px] flex items-center gap-1 transition shadow-lg shadow-indigo-900/30"
              >
                <Sparkles size={11} /> Extract to KB
              </button>

              <button
                onClick={() => handleDownloadPDF(selectedOutput.output_id || selectedOutput.id, selectedOutput.title)}
                className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-1.5 px-3 rounded-lg text-[10px] flex items-center gap-1 transition shadow-lg shadow-blue-900/30"
              >
                <Download size={11} /> Download PDF
              </button>
            </div>
          </div>

          {/* Output Content scrollable */}
          <div className="flex-1 overflow-y-auto p-8 md:p-12 max-w-4xl mx-auto w-full custom-scrollbar">
            
            {/* Feedback Accuracy Bar */}
            <div className="bg-slate-900/40 border border-slate-850 rounded-2xl p-4 mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <Star size={16} className="text-amber-400 shrink-0" />
                <div>
                  <p className="font-bold text-slate-200">Quality Feedback Rating</p>
                  <p className="text-[10px] text-slate-500">Rate the accuracy and quality of this compiled legal document.</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = ratingValue >= star;
                  return (
                    <button
                      key={star}
                      onClick={() => submitFeedback(star)}
                      disabled={feedbackSuccess}
                      className="p-1 text-slate-550 hover:text-amber-400 transition"
                    >
                      <Star size={18} fill={active ? "#fbbf24" : "none"} className={active ? "text-amber-400" : ""} />
                    </button>
                  );
                })}
                {feedbackSuccess && <span className="text-[10px] text-green-400 font-bold ml-2">Rated!</span>}
              </div>
            </div>

            {/* Document Content Render */}
            <div className="prose prose-invert max-w-none text-sm leading-relaxed pb-20">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  h2: ({node, ...props}) => <div className="text-lg font-bold border-b border-slate-800 pb-2 mt-6 mb-3 text-slate-100" {...props} />,
                  h3: ({node, ...props}) => <div className="text-base font-semibold mt-4 mb-2 text-slate-200" {...props} />,
                  strong: ({node, children, ...props}) => {
                    const text = React.Children.toArray(children).join("");
                    const citationRegex = /([\w\s]+\s+v\.?\s+[\w\s]+)\s+\((\d{4})\)/i;
                    if (citationRegex.test(text)) {
                      return <CitationChip text={text} />;
                    }
                    return <strong className="font-bold text-slate-100" {...props}>{children}</strong>;
                  },
                  table: ({node, ...props}) => (
                    <div className="overflow-x-auto my-4 border border-slate-800 rounded-xl">
                      <table className="min-w-full divide-y divide-slate-850 text-left text-xs text-slate-300" {...props} />
                    </div>
                  ),
                  thead: ({node, ...props}) => <thead className="bg-slate-900/60 text-slate-200 font-bold uppercase text-[10px] tracking-wider" {...props} />,
                  tbody: ({node, ...props}) => <tbody className="divide-y divide-slate-850" {...props} />,
                  tr: ({node, ...props}) => <tr className="hover:bg-slate-900/20 transition-colors" {...props} />,
                  th: ({node, ...props}) => <th className="px-5 py-3" {...props} />,
                  td: ({node, ...props}) => <td className="px-5 py-3" {...props} />,
                  blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-slate-700 bg-slate-900/40 px-5 py-3 my-3 text-slate-400 italic rounded-r-xl" {...props} />,
                  code: ({node, inline, ...props}) => (
                    inline 
                      ? <code className="bg-slate-900 border border-slate-800 px-1 py-0.5 rounded text-xs font-mono text-blue-400" {...props} />
                      : <pre className="bg-slate-900 border border-slate-800 p-4 rounded-xl overflow-x-auto my-3"><code className="text-xs font-mono text-slate-300" {...props} /></pre>
                  ),
                }}
              >
                {selectedOutput.markdown_content}
              </ReactMarkdown>
            </div>

          </div>

        </div>
      )}

    </div>
  );
}
