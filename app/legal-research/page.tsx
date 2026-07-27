"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import SearchOverlay from "@/components/SearchOverlay";
import { useUIStore } from "@/lib/store/uiStore";
import { useAuthStore } from "@/lib/store/authStore";

// ─── Types ───

type ResearchType =
  | "CaseLaw"
  | "Statute"
  | "Constitutional"
  | "ContractualPrinciples"
  | "CriminalLaw"
  | "FamilyLaw"
  | "InsolvencyIBC"
  | "TaxGST"
  | "ArbitrationADR"
  | "IPLaw"
  | "Custom";

type Jurisdiction =
  | "SupremeCourt"
  | "HighCourt"
  | "DistrictCourt"
  | "NCLAT"
  | "NCLT"
  | "SAT"
  | "ITAT"
  | "AllIndianCourts"
  | "Custom";

type MessageType =
  | "Query"
  | "LegalAnalysis"
  | "CaseLawResponse"
  | "StatuteAnalysis"
  | "ArgumentFramework"
  | "CounterArguments"
  | "Memo"
  | "DraftPleading"
  | "ClarificationRequest";

type OutputType =
  | "LegalMemo"
  | "ArgumentBrief"
  | "CaseSummary"
  | "StatuteNote"
  | "DraftPleading"
  | "ResearchNote";

interface Session {
  id: string;
  title: string;
  matter_id: string | null;
  research_type: ResearchType;
  jurisdiction: Jurisdiction;
  jurisdiction_custom: string | null;
  status: string;
  created_at: string;
}

interface ChatMessage {
  id: string;
  role: "User" | "Assistant" | "System";
  content: string;
  message_type: MessageType;
  attached_document_id: string | null;
  sequence_number: number;
  created_at: string;
}

interface Citation {
  text: string;
  verified: boolean;
}

interface DocumentStatus {
  id: string;
  original_filename?: string;
  processing_status: string;
  ocr_used: boolean;
  ocr_confidence_score: number | null;
  total_chunks: number | null;
  word_count: number | null;
  page_count: number | null;
  error_message: string | null;
}

// ─── Constants ───

const getBackendUrl = () => {
  if (typeof window !== "undefined") {
    let host = window.location.hostname || "127.0.0.1";
    if (host === "localhost") {
      host = "127.0.0.1";
    }
    return `http://${host}:8000`;
  }
  return "http://127.0.0.1:8000";
};
// Always call getBackendUrl() inline — never cache as module-level constant
// to avoid SSR/hydration mismatches

const RESEARCH_TYPES: { value: ResearchType; label: string; icon: string }[] = [
  { value: "CaseLaw", label: "Case Law", icon: "gavel" },
  { value: "Statute", label: "Statute Analysis", icon: "menu_book" },
  { value: "Constitutional", label: "Constitutional", icon: "account_balance" },
  { value: "ContractualPrinciples", label: "Contract Law", icon: "contract" },
  { value: "CriminalLaw", label: "Criminal Law", icon: "security" },
  { value: "FamilyLaw", label: "Family Law", icon: "family_restroom" },
  { value: "InsolvencyIBC", label: "Insolvency / IBC", icon: "trending_down" },
  { value: "TaxGST", label: "Tax / GST", icon: "receipt_long" },
  { value: "ArbitrationADR", label: "Arbitration / ADR", icon: "handshake" },
  { value: "IPLaw", label: "IP Law", icon: "workspace_premium" },
  { value: "Custom", label: "Custom", icon: "more_horiz" },
];

const JURISDICTIONS: { value: Jurisdiction; label: string }[] = [
  { value: "SupremeCourt", label: "Supreme Court of India" },
  { value: "HighCourt", label: "High Court" },
  { value: "DistrictCourt", label: "District Court" },
  { value: "NCLAT", label: "NCLAT" },
  { value: "NCLT", label: "NCLT" },
  { value: "SAT", label: "SAT" },
  { value: "ITAT", label: "ITAT" },
  { value: "AllIndianCourts", label: "All Indian Courts" },
  { value: "Custom", label: "Custom Jurisdiction" },
];

const MESSAGE_TYPES: { value: MessageType; label: string }[] = [
  { value: "Query", label: "General Query" },
  { value: "LegalAnalysis", label: "Legal Analysis" },
  { value: "CaseLawResponse", label: "Case Law Research" },
  { value: "StatuteAnalysis", label: "Statute Analysis" },
  { value: "ArgumentFramework", label: "Argument Framework" },
  { value: "CounterArguments", label: "Counter Arguments" },
  { value: "Memo", label: "Legal Memo" },
  { value: "DraftPleading", label: "Draft Pleading" },
];

const OUTPUT_TYPES: { value: OutputType; label: string; icon: string }[] = [
  { value: "LegalMemo", label: "Legal Memo", icon: "description" },
  { value: "ArgumentBrief", label: "Argument Brief", icon: "balance" },
  { value: "CaseSummary", label: "Case Summary", icon: "summarize" },
  { value: "StatuteNote", label: "Statute Note", icon: "menu_book" },
  { value: "DraftPleading", label: "Draft Pleading", icon: "edit_document" },
  { value: "ResearchNote", label: "Research Note", icon: "note_alt" },
];

// ─── Markdown renderer (lightweight) ───

function renderMarkdown(text: string): string {
  if (!text) return "";
  let html = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/^### (.+)$/gm, '<h4 class="text-sm font-bold text-[#031635] mt-3 mb-1">$1</h4>')
    .replace(/^## (.+)$/gm, '<h3 class="text-base font-bold text-[#031635] mt-4 mb-2 border-b border-[#e4e2e5] pb-1">$1</h3>')
    .replace(/^# (.+)$/gm, '<h2 class="text-lg font-bold text-[#031635] mt-4 mb-2">$1</h2>')
    .replace(/^- (.+)$/gm, '<li class="ml-4 list-disc text-sm">$1</li>')
    .replace(/^(\d+)\. (.+)$/gm, '<li class="ml-4 list-decimal text-sm">$2</li>');

  // Convert source citations [SOURCE:KB_ID|Title|Section] and [SOURCE:DOC|Filename|Section]
  html = html.replace(/\[SOURCE:([^|]+)\|([^|]+)\|([^\]]+)\]/g, (match, id, title, section) => {
    const cleanId = id.trim();
    const cleanTitle = title.trim();
    const cleanSection = section.trim();
    const isDoc = cleanId.toUpperCase() === "DOC";

    if (isDoc) {
      return `<span class="inline-flex items-center gap-1 bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200/80 rounded-lg px-2 py-0.5 text-[11px] font-medium cursor-pointer my-1 ml-1 transition-all shadow-sm select-none" data-source-type="doc" data-source-title="${cleanTitle}" data-source-section="${cleanSection}" title="Click to navigate to uploaded document source"><span class="material-symbols-outlined text-[13px] text-blue-700">description</span><strong>Doc:</strong> ${cleanTitle} <span class="text-blue-600/80 text-[10px]">(${cleanSection})</span></span>`;
    } else {
      return `<span class="inline-flex items-center gap-1 bg-[#fef9eb] hover:bg-[#fdf3d6] text-[#634909] border border-[#ebd28b] rounded-lg px-2 py-0.5 text-[11px] font-medium cursor-pointer my-1 ml-1 transition-all shadow-sm select-none" data-source-type="kb" data-source-id="${cleanId}" data-source-title="${cleanTitle}" data-source-section="${cleanSection}" title="Click to navigate to Knowledge Base source"><span class="material-symbols-outlined text-[13px] text-[#bd8a12]">menu_book</span><strong>KB Source:</strong> ${cleanTitle} <span class="text-[#8e6913] text-[10px]">(${cleanSection})</span></span>`;
    }
  });

  return html
    .replace(/\n\n/g, '</p><p class="mb-2 text-sm leading-relaxed">')
    .replace(/\n/g, "<br/>");
}

// ─── Main Component ───

export default function LegalResearchPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const { sidebarCollapsed, toggleSidebar, initialize: initUI, initialized: uiInit } = useUIStore();
  const { token, initialize: initAuth, initialized: authInit, clearAuth } = useAuthStore();
  const [mounted, setMounted] = useState(false);
  const [showSearch, setShowSearch] = useState(false);

  // Panel state
  type Panel = "sessions" | "chat" | "knowledge";
  const [activePanel, setActivePanel] = useState<Panel>("sessions");

  // Sessions
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Create session dialog
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newResearchType, setNewResearchType] = useState<ResearchType>("CaseLaw");
  const [newJurisdiction, setNewJurisdiction] = useState<Jurisdiction>("SupremeCourt");
  const [newJurisdictionCustom, setNewJurisdictionCustom] = useState("");
  const [creating, setCreating] = useState(false);

  // Chat
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [messageType, setMessageType] = useState<MessageType>("Query");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamBuffer, setStreamBuffer] = useState("");
  const [citations, setCitations] = useState<Citation[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Document upload
  const [uploadedDocs, setUploadedDocs] = useState<DocumentStatus[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Output generation
  const [showOutputDialog, setShowOutputDialog] = useState(false);
  const [outputType, setOutputType] = useState<OutputType>("LegalMemo");
  const [generatingOutput, setGeneratingOutput] = useState(false);
  const [lastOutputId, setLastOutputId] = useState<string | null>(null);

  // Knowledge base
  const [kbEntries, setKbEntries] = useState<any[]>([]);
  const [kbLoading, setKbLoading] = useState(false);
  const [kbSubView, setKbSubView] = useState<"repository" | "outputs">("repository");
  const [openFolder, setOpenFolder] = useState<string | null>("Precedents");
  const [uploadingKbFile, setUploadingKbFile] = useState(false);
  const kbFileInputRef = useRef<HTMLInputElement>(null);
  const [outputsForKb, setOutputsForKb] = useState<any[]>([]);
  const [outputsKbLoading, setOutputsKbLoading] = useState(false);
  const [extractingOutputId, setExtractingOutputId] = useState<string | null>(null);
  const [showManualKbDialog, setShowManualKbDialog] = useState(false);
  const [savingManualKb, setSavingManualKb] = useState(false);
  const [manualKbForm, setManualKbForm] = useState({
    title: "", citation: "", court: "", area_of_law: "", sub_topic: "",
    entry_type: "CaseLaw", headnotes: "", ratio_decidendi: "", key_principles: "", statutory_provisions: ""
  });
  const [viewingKbItem, setViewingKbItem] = useState<any | null>(null);
  const [editingKbItem, setEditingKbItem] = useState<any | null>(null);
  const [savingKbEdit, setSavingKbEdit] = useState(false);
  const [kbEditForm, setKbEditForm] = useState({
    title: "", citation: "", court: "", area_of_law: "", sub_topic: "",
    headnotes: "", ratio_decidendi: "", full_text: "", key_principles: "", statutory_provisions: ""
  });
  const editKbFileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingKbEditFile, setUploadingKbEditFile] = useState(false);
  const [viewingDocContent, setViewingDocContent] = useState<any | null>(null);
  const [loadingDocContent, setLoadingDocContent] = useState(false);

  useEffect(() => {
    initAuth();
    initUI();
    setMounted(true);
  }, [initAuth, initUI]);

  const isCollapsed = mounted && uiInit ? sidebarCollapsed : false;

  // ─── API helpers ───

  const handleUnauthorized = useCallback(() => {
    clearAuth();
    showToast("Session expired or token invalid. Please log in again.", "lock", "warning");
    if (typeof window !== "undefined" && window.location.pathname !== "/login") {
      router.push(`/login?redirect=${encodeURIComponent(window.location.pathname)}`);
    }
  }, [clearAuth, showToast, router]);

  const apiGet = useCallback(
    async (path: string) => {
      const url = getBackendUrl();
      const res = await fetch(`${url}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        handleUnauthorized();
        throw new Error("Token has expired. Redirecting to login.");
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((Array.isArray(errBody.detail) ? errBody.detail[0]?.msg : errBody.detail) || "Request failed");
      }
      return res.json();
    },
    [token, handleUnauthorized]
  );

  const apiPost = useCallback(
    async (path: string, body: any) => {
      const url = getBackendUrl();
      const res = await fetch(`${url}${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        handleUnauthorized();
        throw new Error("Token has expired. Redirecting to login.");
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((Array.isArray(errBody.detail) ? errBody.detail[0]?.msg : errBody.detail) || "Request failed");
      }
      return res.json();
    },
    [token, handleUnauthorized]
  );

  const apiDelete = useCallback(
    async (path: string) => {
      const url = getBackendUrl();
      const res = await fetch(`${url}${path}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        handleUnauthorized();
        throw new Error("Token has expired. Redirecting to login.");
      }
      if (!res.ok && res.status !== 204) throw new Error("Delete failed");
    },
    [token, handleUnauthorized]
  );

  // ─── Sessions ───

  const fetchSessions = useCallback(async () => {
    if (!token) return;
    setSessionsLoading(true);
    try {
      const data = await apiGet("/research/sessions/");
      setSessions(data);
    } catch (e: any) {
      showToast(e.message, "error", "error");
    } finally {
      setSessionsLoading(false);
    }
  }, [token, apiGet, showToast]);

  useEffect(() => {
    if (authInit && token) fetchSessions();
  }, [authInit, token, fetchSessions]);

  const handleCreateSession = async () => {
    if (!newTitle.trim()) return showToast("Session title is required", "warning", "warning");
    setCreating(true);
    try {
      const body: any = {
        title: newTitle.trim(),
        research_type: newResearchType,
        jurisdiction: newJurisdiction,
      };
      if (newJurisdiction === "Custom") body.jurisdiction_custom = newJurisdictionCustom;
      const session = await apiPost("/research/sessions/", body);
      setSessions((prev) => [session, ...prev]);
      setShowCreateDialog(false);
      setNewTitle("");
      await loadSession(session);
      showToast(`Session "${session.title}" created`, "check_circle", "success");
    } catch (e: any) {
      showToast(e.message, "error", "error");
    } finally {
      setCreating(false);
    }
  };

  const loadSession = async (session: Session) => {
    setSelectedSession(session);
    setChatLoading(true);
    setMessages([]);
    setCitations([]);
    setUploadedDocs([]);
    setSelectedDocId(null);
    setStreamBuffer("");
    setLastOutputId(null);
    setActivePanel("chat");
    try {
      const data = await apiGet(`/research/sessions/${session.id}`);
      setMessages(data.messages || []);
      // Restore documents so chatbot can read them
      if (data.documents?.length) {
        setUploadedDocs(
          data.documents.map((d: any) => ({
            id: d.id,
            processing_status: d.processing_status,
            original_filename: d.original_filename,
            ocr_used: d.ocr_used ?? false,
            ocr_confidence_score: d.ocr_confidence_score ?? null,
            total_chunks: d.total_chunks ?? null,
            word_count: d.word_count ?? null,
            page_count: d.page_count ?? null,
            error_message: d.error_message ?? null,
          }))
        );
      }
      // Restore last output so PDF button reflects this session only
      if (data.outputs?.length) {
        const latest = data.outputs[data.outputs.length - 1];
        setLastOutputId(latest.id);
      }
    } catch (e: any) {
      showToast(e.message, "error", "error");
    } finally {
      setChatLoading(false);
    }
  };

  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingSessionTitle, setEditingSessionTitle] = useState("");

  const handleRenameSession = async (sessionId: string, newTitle: string) => {
    if (!newTitle.trim()) return;
    try {
      await apiPost(`/research/sessions/${sessionId}`, { title: newTitle });
    } catch (_) {
      // fallback patch
      await fetch(`${getBackendUrl()}/research/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle })
      });
    }
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, title: newTitle } : s));
    if (selectedSession?.id === sessionId) {
      setSelectedSession(prev => prev ? { ...prev, title: newTitle } : null);
    }
    setEditingSessionId(null);
    showToast("Session renamed", "edit", "success");
  };

  const handleUploadSessionToKb = async () => {
    if (!selectedSession) return;
    try {
      const data = await apiPost(`/research/sessions/${selectedSession.id}/upload-to-kb`, {});
      showToast(`Uploaded session to KB! Extracted ${data.extracted_count} entries`, "auto_awesome", "success");
      fetchKnowledgeBase();
    } catch (e: any) {
      showToast(e.message || "Failed to upload session to KB", "error", "error");
    }
  };

  const handleExtractMessageToKb = async (messageContent: string) => {
    try {
      const data = await apiPost("/research/extract-text-to-kb", { text: messageContent, default_type: "CaseLaw" });
      showToast(`Extracted ${data.extracted_count} entries to Knowledge Base!`, "auto_awesome", "success");
      fetchKnowledgeBase();
    } catch (e: any) {
      showToast(e.message || "Extraction failed", "error", "error");
    }
  };

  const handleOpenEditKb = (item: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingKbItem(item);
    setKbEditForm({
      title: item.title || "",
      citation: item.citation || "",
      court: item.court || "",
      area_of_law: item.area_of_law || "",
      sub_topic: item.sub_topic || "",
      headnotes: item.headnotes || "",
      ratio_decidendi: item.ratio_decidendi || "",
      full_text: item.full_text || "",
      key_principles: Array.isArray(item.key_principles) ? item.key_principles.join(", ") : item.key_principles || "",
      statutory_provisions: Array.isArray(item.statutory_provisions) ? item.statutory_provisions.join(", ") : item.statutory_provisions || ""
    });
  };

  const handleSaveKbEdit = async () => {
    if (!editingKbItem) return;
    setSavingKbEdit(true);
    try {
      const isCaseLaw = ["CaseLaw", "Judgment"].includes(editingKbItem.entry_type);
      const payload = isCaseLaw
        ? {
            title: kbEditForm.title,
            citation: kbEditForm.citation,
            court: kbEditForm.court,
            area_of_law: kbEditForm.area_of_law,
            sub_topic: kbEditForm.sub_topic,
            headnotes: kbEditForm.headnotes,
            ratio_decidendi: kbEditForm.ratio_decidendi,
            key_principles: kbEditForm.key_principles.split(",").map(s => s.trim()).filter(Boolean),
            statutory_provisions: kbEditForm.statutory_provisions.split(",").map(s => s.trim()).filter(Boolean),
          }
        : {
            title: kbEditForm.title,
            area_of_law: kbEditForm.area_of_law,
            sub_topic: kbEditForm.sub_topic,
            headnotes: kbEditForm.headnotes,
            full_text: kbEditForm.full_text,
          };
      await fetch(`${getBackendUrl()}/research/knowledge-base/${editingKbItem.id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      showToast("Knowledge Base entry updated!", "check_circle", "success");
      setEditingKbItem(null);
      fetchKnowledgeBase();
    } catch (err: any) {
      showToast(err.message || "Failed to update KB entry", "error", "error");
    } finally {
      setSavingKbEdit(false);
    }
  };

  const handleEditKbFileReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingKbItem) return;
    setUploadingKbEditFile(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("entry_type", editingKbItem.entry_type);
    formData.append("area_of_law", editingKbItem.area_of_law || "General");
    try {
      const authToken = token || (typeof window !== "undefined" ? localStorage.getItem("lexdocx_token") : "");
      // Delete old entry, then upload new file
      await fetch(`${getBackendUrl()}/research/knowledge-base/${editingKbItem.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const res = await fetch(`${getBackendUrl()}/research/knowledge-base/upload-doc`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
        body: formData
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.detail || `Server error ${res.status}`);
      }
      showToast(`File replaced with "${file.name}" successfully!`, "check_circle", "success");
      setEditingKbItem(null);
      fetchKnowledgeBase();
    } catch (err: any) {
      showToast(err.message || "File replacement failed", "error", "error");
    } finally {
      setUploadingKbEditFile(false);
      e.target.value = "";
    }
  };

  const handleDeleteKbItem = async (itemId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await fetch(`${getBackendUrl()}/research/knowledge-base/${itemId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast("Entry deleted from Knowledge Base", "delete", "success");
      setKbEntries(prev => prev.filter(item => item.id !== itemId));
      if (viewingKbItem?.id === itemId) setViewingKbItem(null);
      if (editingKbItem?.id === itemId) setEditingKbItem(null);
    } catch (err: any) {
      showToast(err.message || "Failed to delete entry", "error", "error");
    }
  };

  const handleNavigateToKbItem = (itemTitle: string) => {
    setActivePanel("knowledge");
    const found = kbEntries.find(e => e.title?.toLowerCase().includes(itemTitle.toLowerCase()) || itemTitle.toLowerCase().includes(e.title?.toLowerCase()));
    if (found) {
      if (found.entry_type === "CaseLaw") setOpenFolder("Precedents");
      else if (found.entry_type === "Statute") setOpenFolder("Statutes");
      setViewingKbItem(found);
    }
  };

  const handleNavigateToSource = async (e: React.MouseEvent) => {
    const target = (e.target as HTMLElement).closest("[data-source-type]");
    if (!target) return;

    const sourceType = target.getAttribute("data-source-type");
    const sourceTitle = target.getAttribute("data-source-title") || "";
    const sourceId = target.getAttribute("data-source-id") || "";

    if (sourceType === "kb") {
      setActivePanel("knowledge");
      const found = kbEntries.find(
        (item) => item.id === sourceId || item.title?.toLowerCase() === sourceTitle.toLowerCase()
      );
      if (found) {
        setViewingKbItem(found);
      } else if (sourceId && sourceId !== "KB_ID") {
        try {
          const item = await apiGet(`/research/knowledge-base/${sourceId}`);
          setViewingKbItem(item);
        } catch (_) {
          showToast(`Navigated to Knowledge Base: ${sourceTitle}`, "menu_book", "info");
        }
      } else {
        showToast(`Navigated to Knowledge Base: ${sourceTitle}`, "menu_book", "info");
      }
    } else if (sourceType === "doc") {
      const docObj = uploadedDocs.find(
        (d) => d.original_filename?.toLowerCase() === sourceTitle.toLowerCase() || d.id === sourceId
      );
      if (docObj) {
        setSelectedDocId(docObj.id);
        setLoadingDocContent(true);
        try {
          const content = await apiGet(`/research/documents/${docObj.id}/content`);
          setViewingDocContent(content);
        } catch (err: any) {
          showToast(`Document attached: ${docObj.original_filename}`, "description", "info");
        } finally {
          setLoadingDocContent(false);
        }
      } else if (uploadedDocs.length > 0) {
        const firstDoc = uploadedDocs[0];
        setSelectedDocId(firstDoc.id);
        try {
          const content = await apiGet(`/research/documents/${firstDoc.id}/content`);
          setViewingDocContent(content);
        } catch (_) {}
      } else {
        showToast(`Document source: ${sourceTitle}`, "description", "info");
      }
    }
  };

  const handleArchiveSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiDelete(`/research/sessions/${sessionId}`);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (selectedSession?.id === sessionId) {
        setSelectedSession(null);
        setMessages([]);
        setActivePanel("sessions");
      }
      showToast("Session archived", "archive", "success");
    } catch (e: any) {
      showToast(e.message, "error", "error");
    }
  };

  // ─── Send message (SSE) ───

  const handleSendMessage = async () => {
    if (!selectedSession || !query.trim() || isStreaming) return;

    const userQuery = query.trim();
    setQuery("");
    setIsStreaming(true);
    setStreamBuffer("");
    setCitations([]);

    const tempUserMsg: ChatMessage = {
      id: `temp-user-${Date.now()}`,
      role: "User",
      content: userQuery,
      message_type: messageType,
      attached_document_id: selectedDocId,
      sequence_number: messages.length + 1,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    const tempAiMsg: ChatMessage = {
      id: `temp-ai-${Date.now()}`,
      role: "Assistant",
      content: "",
      message_type: messageType,
      attached_document_id: null,
      sequence_number: messages.length + 2,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempAiMsg]);

    try {
      const response = await fetch(`${getBackendUrl()}/research/sessions/${selectedSession.id}/message`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: userQuery,
          message_type: messageType,
          document_id: selectedDocId || undefined,
        }),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.detail || "Failed to send message");
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullContent = "";

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split("\n");

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            try {
              const payload = JSON.parse(line.slice(6));
              if (payload.type === "token") {
                fullContent += payload.content;
                setStreamBuffer(fullContent);
                setMessages((prev) => {
                  const updated = [...prev];
                  const lastIdx = updated.findIndex((m) => m.id === tempAiMsg.id);
                  if (lastIdx !== -1) updated[lastIdx] = { ...updated[lastIdx], content: fullContent };
                  return updated;
                });
              } else if (payload.type === "citations") {
                setCitations(payload.data || []);
              } else if (payload.type === "error") {
                showToast(payload.content, "error", "error");
              }
            } catch (_) {}
          }
        }
      }
    } catch (e: any) {
      showToast(e.message, "error", "error");
      setMessages((prev) => prev.filter((m) => m.id !== tempAiMsg.id));
    } finally {
      setIsStreaming(false);
    }
  };

  // ─── Document upload ───

  const handleFileUpload = async (file: File) => {
    if (!selectedSession) return showToast("Select a session first", "warning", "warning");
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!["pdf", "docx", "txt"].includes(ext || "")) {
      return showToast("Only PDF, DOCX, TXT allowed", "error", "error");
    }
    if (file.size > 30 * 1024 * 1024) {
      return showToast("File exceeds 30MB limit", "error", "error");
    }

    setUploadingDoc(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`${getBackendUrl()}/research/sessions/${selectedSession.id}/documents/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Upload failed");
      const data = await res.json();
      showToast(`${file.name} uploaded — processing in background`, "upload_file", "success");

      // Poll status
      const docId = data.document_id;
      const pollStatus = async () => {
        try {
          const status = await apiGet(`/research/documents/${docId}/status`);
          setUploadedDocs((prev) => {
            const idx = prev.findIndex((d) => d.id === docId);
            if (idx !== -1) {
              const updated = [...prev];
              updated[idx] = { ...updated[idx], ...status };
              return updated;
            }
            return [status, ...prev];
          });
          if (status.processing_status === "Ready") {
            showToast(`${file.name} ready — ${status.total_chunks} chunks`, "check_circle", "success");
            setSelectedDocId(docId);
          } else if (status.processing_status === "Failed") {
            showToast(`Processing failed: ${status.error_message}`, "error", "error");
          } else {
            setTimeout(pollStatus, 3000);
          }
        } catch (_) {}
      };

      setUploadedDocs((prev) => [
        {
          id: docId,
          original_filename: file.name,
          processing_status: "Uploading",
          ocr_used: false,
          ocr_confidence_score: null,
          total_chunks: null,
          word_count: null,
          page_count: null,
          error_message: null
        },
        ...prev
      ]);
      setTimeout(pollStatus, 2000);
    } catch (e: any) {
      showToast(e.message, "error", "error");
    } finally {
      setUploadingDoc(false);
    }
  };

  // ─── Generate output ───

  const handleGenerateOutput = async () => {
    if (!selectedSession) return;
    setGeneratingOutput(true);
    try {
      const data = await apiPost(`/research/sessions/${selectedSession.id}/generate`, { output_type: outputType });
      setLastOutputId(data.output_id);
      setShowOutputDialog(false);
      showToast(`${outputType} compiled successfully`, "auto_awesome", "success");
    } catch (e: any) {
      showToast(e.message, "error", "error");
    } finally {
      setGeneratingOutput(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (!lastOutputId) return showToast("Generate an output first", "warning", "warning");
    try {
      const res = await fetch(`${getBackendUrl()}/research/outputs/${lastOutputId}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `LegalResearch_${lastOutputId.slice(0, 8)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("PDF downloaded", "download", "success");
    } catch (e: any) {
      showToast(e.message, "error", "error");
    }
  };

  // ─── Knowledge base ───

  const fetchKnowledgeBase = useCallback(async () => {
    if (!token) return;
    setKbLoading(true);
    try {
      const data = await apiGet("/research/knowledge-base/");
      setKbEntries(Array.isArray(data) ? data : (data.entries || []));
    } catch (e: any) {
      showToast(e.message, "error", "error");
    } finally {
      setKbLoading(false);
    }
  }, [token, apiGet, showToast]);

  const fetchOutputsForKb = useCallback(async () => {
    if (!token) return;
    setOutputsKbLoading(true);
    try {
      const data = await apiGet("/research/outputs/");
      setOutputsForKb(Array.isArray(data) ? data : []);
    } catch (e: any) {
      console.error("Outputs fetch error:", e);
    } finally {
      setOutputsKbLoading(false);
    }
  }, [token, apiGet]);

  const handleExtractOutputToKb = async (outputId: string) => {
    setExtractingOutputId(outputId);
    try {
      await apiPost(`/research/outputs/${outputId}/extract-to-kb`, {});
      showToast("Successfully extracted legal precedents to Knowledge Base!", "auto_awesome", "success");
      fetchKnowledgeBase();
      fetchOutputsForKb();
    } catch (e: any) {
      showToast(e.message || "Extraction failed", "error", "error");
    } finally {
      setExtractingOutputId(null);
    }
  };

  const handleSaveManualKb = async () => {
    if (!manualKbForm.title.trim()) return showToast("Title is required", "warning", "warning");
    setSavingManualKb(true);
    try {
      const payload = {
        ...manualKbForm,
        key_principles: manualKbForm.key_principles.split(",").map(s => s.trim()).filter(Boolean),
        statutory_provisions: manualKbForm.statutory_provisions.split(",").map(s => s.trim()).filter(Boolean)
      };
      try {
        await apiPost("/research/knowledge-base/manual", payload);
      } catch (_) {
        await apiPost("/research/knowledge-base/", payload);
      }
      showToast("Entry saved to Knowledge Base repository!", "check_circle", "success");
      setShowManualKbDialog(false);
      setManualKbForm({ title: "", citation: "", court: "", area_of_law: "", sub_topic: "", entry_type: "CaseLaw", headnotes: "", ratio_decidendi: "", key_principles: "", statutory_provisions: "" });
      fetchKnowledgeBase();
    } catch (e: any) {
      showToast(e.message || "Failed to save entry — check connection", "error", "error");
    } finally {
      setSavingManualKb(false);
    }
  };

  useEffect(() => {
    if (activePanel === "knowledge") {
      fetchKnowledgeBase();
      fetchOutputsForKb();
    }
  }, [activePanel, fetchKnowledgeBase, fetchOutputsForKb]);

  // ─── Chat scroll ───

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  // ─── Status color ───

  const statusColor = (status: string) => {
    switch (status) {
      case "Ready": return "text-emerald-600 bg-emerald-50";
      case "Failed": return "text-red-600 bg-red-50";
      case "OCR_Processing": return "text-amber-600 bg-amber-50";
      default: return "text-blue-600 bg-blue-50";
    }
  };

  const researchTypeIcon = (rt: string) => RESEARCH_TYPES.find((r) => r.value === rt)?.icon || "gavel";

  // ─── Render ───

  return (
    <>
      {/* Header */}
      <header
        className={`fixed top-0 right-0 h-16 bg-white border-b border-[#e4e2e5] shadow-sm flex justify-between items-center px-6 z-50 transition-all duration-300 ${
          isCollapsed ? "left-[72px]" : "left-[280px]"
        }`}
      >
        <div className="flex items-center gap-4">
          <button
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">
              {isCollapsed ? "menu_open" : "menu"}
            </span>
          </button>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#031635]" style={{ fontVariationSettings: "'FILL' 1" }}>
              auto_stories
            </span>
            <span className="font-bold text-[#031635] text-lg">Legal Research Engine</span>
          </div>
          <span className="bg-[#031635]/10 text-[#031635] text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
            LEXIS AI · GPT-OSS 120B
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            className="material-symbols-outlined text-[#75777f] hover:text-[#031635] cursor-pointer flex items-center justify-center w-8 h-8 rounded-full hover:bg-[#f5f3f6] bg-transparent border-none"
            onClick={() => setShowSearch(true)}
          >
            search
          </button>
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      <main
        className={`mt-16 h-[calc(100vh-64px)] flex transition-all duration-300 ${
          isCollapsed ? "ml-[72px]" : "ml-[280px]"
        }`}
      >
        {/* ─── Left Sidebar: Sessions / KB ─── */}
        <aside className="w-[300px] shrink-0 border-r border-[#e4e2e5] flex flex-col bg-[#fbf8fc]">
          {/* Panel tabs */}
          <div className="flex border-b border-[#e4e2e5]">
            {(["sessions", "knowledge"] as Panel[]).map((panel) => (
              <button
                key={panel}
                onClick={() => setActivePanel(panel)}
                className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-all border-none cursor-pointer ${
                  activePanel === panel || (activePanel === "chat" && panel === "sessions")
                    ? "bg-white text-[#031635] border-b-2 border-[#031635]"
                    : "bg-transparent text-[#75777f] hover:text-[#031635]"
                }`}
              >
                {panel === "sessions" ? "Sessions" : "Knowledge Base"}
              </button>
            ))}
          </div>

          {/* Sessions list */}
          {(activePanel === "sessions" || activePanel === "chat") && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-3 border-b border-[#e4e2e5]">
                <button
                  onClick={() => setShowCreateDialog(true)}
                  className="w-full flex items-center gap-2 justify-center bg-[#031635] text-white py-2 px-3 rounded-xl text-sm font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none"
                >
                  <span className="material-symbols-outlined text-[18px]">add</span>
                  New Research Session
                </button>
              </div>
              <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1">
                {sessionsLoading ? (
                  <div className="flex items-center justify-center py-12 text-[#75777f] text-sm">
                    <span className="material-symbols-outlined animate-spin mr-2">progress_activity</span>Loading…
                  </div>
                ) : sessions.length === 0 ? (
                  <div className="text-center py-12 px-4">
                    <span className="material-symbols-outlined text-[48px] text-[#c5c6cf] mb-2 block">auto_stories</span>
                    <p className="text-xs text-[#75777f]">No research sessions yet.<br />Create one to get started.</p>
                  </div>
                ) : (
                  sessions.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => loadSession(s)}
                      className={`group p-3 rounded-xl cursor-pointer transition-all border ${
                        selectedSession?.id === s.id
                          ? "bg-[#031635] text-white border-[#031635] shadow-md"
                          : "bg-white text-[#1b1b1e] border-[#e4e2e5] hover:border-[#031635]/30 hover:shadow-sm"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span
                            className={`material-symbols-outlined text-[18px] shrink-0 ${
                              selectedSession?.id === s.id ? "text-[#bd8a12]" : "text-[#031635]"
                            }`}
                          >
                            {researchTypeIcon(s.research_type)}
                          </span>
                          {editingSessionId === s.id ? (
                            <input
                              type="text"
                              value={editingSessionTitle}
                              onChange={(e) => setEditingSessionTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleRenameSession(s.id, editingSessionTitle);
                                if (e.key === 'Escape') setEditingSessionId(null);
                              }}
                              onBlur={() => handleRenameSession(s.id, editingSessionTitle)}
                              onClick={(e) => e.stopPropagation()}
                              className="text-xs font-bold px-1.5 py-0.5 rounded border border-[#bd8a12] text-[#031635] w-full focus:outline-none bg-white"
                              autoFocus
                            />
                          ) : (
                            <p className={`text-xs font-bold truncate ${selectedSession?.id === s.id ? "text-white" : "text-[#031635]"}`}>
                              {s.title}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingSessionId(s.id);
                              setEditingSessionTitle(s.title);
                            }}
                            className={`material-symbols-outlined text-[15px] border-none bg-transparent cursor-pointer ${
                              selectedSession?.id === s.id ? "text-white/70 hover:text-white" : "text-[#75777f] hover:text-[#031635]"
                            }`}
                            title="Edit session title"
                          >
                            edit
                          </button>
                          <button
                            onClick={(e) => handleArchiveSession(s.id, e)}
                            className={`material-symbols-outlined text-[15px] border-none bg-transparent cursor-pointer ${
                              selectedSession?.id === s.id ? "text-white/70 hover:text-red-300" : "text-[#75777f] hover:text-red-500"
                            }`}
                            title="Delete session"
                          >
                            delete
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                            selectedSession?.id === s.id ? "bg-white/20 text-white" : "bg-[#031635]/10 text-[#031635]"
                          }`}
                        >
                          {s.research_type}
                        </span>
                        <span className={`text-[10px] ${selectedSession?.id === s.id ? "text-white/60" : "text-[#75777f]"}`}>
                          {new Date(s.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Knowledge Base Repository Layer Structure */}
          {activePanel === "knowledge" && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-3 border-b border-[#e4e2e5] bg-white space-y-2">
                {/* KB Sub-view tabs */}
                <div className="flex gap-1 border border-[#e4e2e5] rounded-xl p-1 bg-[#f5f3f6]">
                  <button
                    onClick={() => setKbSubView("repository")}
                    className={`flex-1 py-1.5 text-[10px] font-bold rounded-lg transition-all border-none cursor-pointer ${
                      kbSubView === "repository"
                        ? "bg-white text-[#031635] shadow-sm"
                        : "bg-transparent text-[#75777f] hover:text-[#031635]"
                    }`}
                  >
                    Repository
                  </button>
                  <button
                    onClick={() => { setKbSubView("outputs"); fetchOutputsForKb(); }}
                    className={`flex-1 py-1.5 text-[10px] font-bold rounded-lg transition-all border-none cursor-pointer ${
                      kbSubView === "outputs"
                        ? "bg-white text-[#031635] shadow-sm"
                        : "bg-transparent text-[#75777f] hover:text-[#031635]"
                    }`}
                  >
                    Research Outputs
                  </button>
                </div>
                {kbSubView === "repository" && (
                <button
                  onClick={() => setShowManualKbDialog(true)}
                  className="w-full py-2 px-3 bg-[#031635] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none shadow-sm"
                >
                  <span className="material-symbols-outlined text-[16px]">add_circle</span>
                  Add / Upload to KB
                </button>
                )}
              </div>

              {/* Repository Folder Structure */}
              {kbSubView === "repository" && (
              <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-2">
                {[
                  { id: "Precedents", label: "Precedents (Case Law)", icon: "gavel", color: "text-[#bd8a12]", type: "CaseLaw", filter: (e: any) => e.entry_type === "CaseLaw" || e.entry_type === "Judgment" },
                  { id: "Statutes", label: "Statutes (Acts)", icon: "menu_book", color: "text-blue-600", type: "Statute", filter: (e: any) => e.entry_type === "Statute" },
                  { id: "Regulations", label: "Regulations & Rules", icon: "policy", color: "text-emerald-600", type: "Circular", filter: (e: any) => e.entry_type === "Circular" || e.entry_type === "Notification" || e.entry_type === "Regulation" },
                  { id: "Commentary", label: "Commentary & Articles", icon: "article", color: "text-indigo-600", type: "LegalPrinciple", filter: (e: any) => e.entry_type === "LegalPrinciple" || e.entry_type === "Commentary" },
                  { id: "Constitutional", label: "Constitutional Provisions", icon: "account_balance", color: "text-amber-600", type: "LegalPrinciple", filter: (e: any) => e.entry_type === "Constitutional" },
                  { id: "Sessions", label: "Uploaded Sessions", icon: "forum", color: "text-purple-600", type: "CaseLaw", filter: (e: any) => e.source === "AIExtracted" && (Array.isArray(e.tags) && (e.tags.includes("session") || e.tags.includes("uploaded-session"))) },
                  { id: "Others", label: "Others & Misc", icon: "folder", color: "text-slate-500", type: "CaseLaw", filter: (e: any) => !["CaseLaw", "Statute", "Circular", "Notification", "Regulation", "LegalPrinciple", "Judgment", "Constitutional", "Commentary"].includes(e.entry_type) }
                ].map((folder) => {
                  const folderEntries = kbEntries.filter(folder.filter);
                  const isOpen = openFolder === folder.id;

                  return (
                    <div key={folder.id} className="border border-[#e4e2e5] rounded-xl bg-white overflow-hidden shadow-2xs">
                      <button
                        onClick={() => setOpenFolder(isOpen ? null : folder.id)}
                        className="w-full p-2.5 flex items-center justify-between hover:bg-[#f5f3f6] transition-colors border-none bg-transparent cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`material-symbols-outlined text-[20px] ${folder.color}`}>
                            {isOpen ? "folder_open" : folder.icon}
                          </span>
                          <span className="text-xs font-bold text-[#031635] truncate">{folder.label}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="bg-[#f5f3f6] text-[#031635] text-[10px] font-bold px-2 py-0.5 rounded-full border border-[#e4e2e5]">
                            {folderEntries.length}
                          </span>
                          <span className="material-symbols-outlined text-[16px] text-[#75777f]">
                            {isOpen ? "expand_less" : "expand_more"}
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="p-2 border-t border-[#e4e2e5] bg-[#fbf8fc] space-y-1.5">
                          {/* ALWAYS display Upload / Add button for relevant folders */}
                          {["Statutes", "Regulations", "Commentary", "Constitutional", "Precedents"].includes(folder.id) && (
                            <button
                              onClick={() => {
                                setManualKbForm(f => ({ ...f, entry_type: folder.type }));
                                setShowManualKbDialog(true);
                              }}
                              className="w-full py-1.5 px-2 mb-2 bg-[#031635]/5 hover:bg-[#031635]/10 text-[#031635] rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 border border-dashed border-[#031635]/40 cursor-pointer transition-colors"
                            >
                              <span className="material-symbols-outlined text-[14px]">cloud_upload</span>
                              + Upload {folder.label.split(" ")[0]} File / Add Entry
                            </button>
                          )}
                          {folderEntries.length === 0 ? (
                            <div className="text-center py-4 px-2 text-[11px] text-[#75777f] bg-white rounded-lg border border-dashed border-[#e4e2e5]">
                              No entries in {folder.label} yet.
                            </div>
                          ) : (
                            <>
                              {folderEntries.map((item: any) => (
                                <div key={item.id} className="p-2.5 bg-white rounded-lg border border-[#e4e2e5] shadow-2xs hover:border-[#031635]/30 transition-all flex flex-col gap-1.5 text-left">
                                  <div className="flex items-start justify-between gap-1">
                                    <p className="text-xs font-bold text-[#031635] leading-snug cursor-pointer hover:underline" onClick={() => setViewingKbItem(item)}>{item.title}</p>
                                    {item.is_verified && (
                                      <span className="material-symbols-outlined text-[14px] text-emerald-500 shrink-0" title="Verified">verified</span>
                                    )}
                                  </div>

                                  {/* SECTION SPECIFIC FIELDS */}
                                  {folder.id === "Precedents" && (
                                    <>
                                      {item.citation && <p className="text-[10px] text-[#bd8a12] font-mono">{item.citation}</p>}
                                      <p className="text-[9px] text-[#75777f]">{item.court || "Supreme Court / High Court"} · {item.area_of_law || "General"}</p>
                                      {item.ratio_decidendi && (
                                        <p className="text-[10px] text-[#44474e] line-clamp-2 bg-amber-50/60 p-1.5 rounded italic border-l-2 border-[#bd8a12]">
                                          <span className="font-bold not-italic text-[#bd8a12]">Ratio Decidendi: </span>"{item.ratio_decidendi}"
                                        </p>
                                      )}
                                    </>
                                  )}

                                  {folder.id === "Statutes" && (
                                    <>
                                      <div className="flex flex-wrap gap-1 my-0.5">
                                        {(Array.isArray(item.statutory_provisions) && item.statutory_provisions.length > 0 ? item.statutory_provisions : ["Section/Act Provision"]).map((p: string, pi: number) => (
                                          <span key={pi} className="px-1.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-[9px] font-mono font-bold">
                                            {p}
                                          </span>
                                        ))}
                                      </div>
                                      {(item.headnotes || item.full_text) && (
                                        <p className="text-[10px] text-[#44474e] line-clamp-2 bg-[#f5f3f6] p-1.5 rounded">
                                          <span className="font-bold text-blue-900">Statutory Scope: </span>{item.headnotes || item.full_text}
                                        </p>
                                      )}
                                    </>
                                  )}

                                  {folder.id === "Regulations" && (
                                    <>
                                      {item.citation && <p className="text-[9px] text-emerald-700 font-mono">Ref: {item.citation}</p>}
                                      {(item.headnotes || item.full_text) && (
                                        <p className="text-[10px] text-[#44474e] line-clamp-2 bg-emerald-50/50 p-1.5 rounded border-l-2 border-emerald-500">
                                          <span className="font-bold text-emerald-800">Regulatory Mandate: </span>{item.headnotes || item.full_text}
                                        </p>
                                      )}
                                    </>
                                  )}

                                  {folder.id === "Commentary" && (
                                    <>
                                      <p className="text-[9px] text-indigo-600 font-semibold">{item.court || "Legal Treatise / Commentary"}</p>
                                      {(item.headnotes || item.full_text) && (
                                        <p className="text-[10px] text-[#44474e] line-clamp-2 bg-indigo-50/50 p-1.5 rounded border-l-2 border-indigo-400">
                                          <span className="font-bold text-indigo-900">Analysis: </span>{item.headnotes || item.full_text}
                                        </p>
                                      )}
                                    </>
                                  )}

                                  {folder.id === "Constitutional" && (
                                    <>
                                      <div className="flex flex-wrap gap-1 my-0.5">
                                        {(Array.isArray(item.statutory_provisions) && item.statutory_provisions.length > 0 ? item.statutory_provisions : ["Article Provision"]).map((p: string, pi: number) => (
                                          <span key={pi} className="px-1.5 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded text-[9px] font-bold">
                                            {p}
                                          </span>
                                        ))}
                                      </div>
                                      {(item.headnotes || item.full_text) && (
                                        <p className="text-[10px] text-[#44474e] line-clamp-2 bg-amber-50/40 p-1.5 rounded">
                                          <span className="font-bold text-amber-900">Constitutional Mandate: </span>{item.headnotes || item.full_text}
                                        </p>
                                      )}
                                    </>
                                  )}

                                  {["Sessions", "Others"].includes(folder.id) && (
                                    <>
                                      <p className="text-[9px] text-[#75777f]">{item.area_of_law || "General Research"}</p>
                                      {(item.headnotes || item.full_text) && (
                                        <p className="text-[10px] text-[#44474e] line-clamp-2 bg-[#f5f3f6] p-1.5 rounded">
                                          {item.headnotes || item.full_text}
                                        </p>
                                      )}
                                    </>
                                  )}

                                  <div className="flex items-center justify-end gap-1 pt-1 border-t border-[#e4e2e5]/60 mt-0.5">
                                    <button
                                      onClick={() => setViewingKbItem(item)}
                                      className="flex items-center gap-0.5 text-[10px] text-[#031635] font-bold hover:bg-[#031635]/10 px-1.5 py-0.5 rounded cursor-pointer border-none bg-transparent"
                                      title="View Content"
                                    >
                                      <span className="material-symbols-outlined text-[12px]">visibility</span> View
                                    </button>
                                    <button
                                      onClick={(e) => handleOpenEditKb(item, e)}
                                      className="flex items-center gap-0.5 text-[10px] text-[#bd8a12] font-bold hover:bg-[#bd8a12]/10 px-1.5 py-0.5 rounded cursor-pointer border-none bg-transparent"
                                      title="Edit Content"
                                    >
                                      <span className="material-symbols-outlined text-[12px]">edit</span> Edit
                                    </button>
                                    <button
                                      onClick={(e) => handleDeleteKbItem(item.id, e)}
                                      className="flex items-center gap-0.5 text-[10px] text-red-600 font-bold hover:bg-red-50 px-1.5 py-0.5 rounded cursor-pointer border-none bg-transparent"
                                      title="Delete Source"
                                    >
                                      <span className="material-symbols-outlined text-[12px]">delete</span> Delete
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              )}

              {/* Research Outputs sub-view */}
              {kbSubView === "outputs" && (
                <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-3">
                  {outputsKbLoading ? (
                    <div className="flex items-center justify-center py-12 text-[#75777f] text-sm">
                      <span className="material-symbols-outlined animate-spin mr-2">progress_activity</span>Loading outputs…
                    </div>
                  ) : outputsForKb.length === 0 ? (
                    <div className="text-center py-10 px-4">
                      <span className="material-symbols-outlined text-[40px] text-[#c5c6cf] mb-2 block">description</span>
                      <p className="text-xs text-[#75777f]">No compiled research outputs yet.<br/>Compile a session to see outputs here.</p>
                    </div>
                  ) : (
                    outputsForKb.map((output: any) => (
                      <div key={output.id} className="p-3 bg-white border border-[#e4e2e5] rounded-xl shadow-2xs hover:border-[#031635]/30 transition-all">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#031635] truncate">{output.title || `Output ${output.id?.slice(0, 8)}`}</p>
                            <p className="text-[10px] text-[#75777f] mt-0.5">{output.output_type} · {new Date(output.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
                          </div>
                          <span className="material-symbols-outlined text-[20px] text-[#bd8a12] shrink-0">description</span>
                        </div>
                        {output.markdown_content && (
                          <p className="text-[10px] text-[#44474e] line-clamp-3 bg-[#f5f3f6] p-2 rounded-lg">
                            {output.markdown_content.replace(/[#*_\[\]()]/g, "").slice(0, 200)}…
                          </p>
                        )}
                        <button
                          onClick={() => handleExtractOutputToKb(output.id)}
                          disabled={extractingOutputId === output.id || output.kb_extracted}
                          className="mt-2 w-full flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#031635]/5 hover:bg-[#031635]/10 text-[#031635] text-[10px] font-bold border border-dashed border-[#031635]/30 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {extractingOutputId === output.id ? (
                            <><span className="material-symbols-outlined text-[12px] animate-spin">progress_activity</span> Extracting…</>
                          ) : output.kb_extracted ? (
                            <><span className="material-symbols-outlined text-[12px] text-emerald-600">check_circle</span> Already in KB</>
                          ) : (
                            <><span className="material-symbols-outlined text-[12px]">auto_awesome</span> Extract to KB</>
                          )}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </aside>

        {/* ─── Main Chat Area ─── */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* No session selected */}
          {!selectedSession ? (
            <div className="flex-1 flex flex-col items-center justify-center bg-[#fbf8fc] p-8 text-center">
              <div className="w-24 h-24 rounded-full bg-[#031635]/10 flex items-center justify-center mb-6">
                <span className="material-symbols-outlined text-[48px] text-[#031635]" style={{ fontVariationSettings: "'FILL' 1" }}>
                  auto_stories
                </span>
              </div>
              <h2 className="text-2xl font-bold text-[#031635] mb-2">LEXIS Legal Research</h2>
              <p className="text-[#75777f] max-w-md mb-8 text-sm leading-relaxed">
                Elite AI-powered legal research with real-time streaming. Research Indian case law, statutes,
                constitutional provisions, and generate formal legal outputs — memos, briefs, and pleadings.
              </p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 max-w-2xl w-full mb-8">
                {RESEARCH_TYPES.slice(0, 6).map((rt) => (
                  <button
                    key={rt.value}
                    onClick={() => {
                      setNewResearchType(rt.value);
                      setShowCreateDialog(true);
                    }}
                    className="flex flex-col items-center gap-2 p-4 bg-white rounded-xl border border-[#e4e2e5] hover:border-[#031635] hover:shadow-md transition-all cursor-pointer text-[#031635]"
                  >
                    <span className="material-symbols-outlined text-[28px]">{rt.icon}</span>
                    <span className="text-xs font-bold">{rt.label}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={() => setShowCreateDialog(true)}
                className="flex items-center gap-2 bg-[#031635] text-white px-6 py-3 rounded-xl font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none"
              >
                <span className="material-symbols-outlined">add</span>
                Start New Research Session
              </button>
            </div>
          ) : (
            <div className="flex-1 flex min-h-0">
              {/* ─── Chat panel ─── */}
              <div className="flex-1 flex flex-col min-w-0">
                {/* Session header */}
                <div className="bg-white border-b border-[#e4e2e5] px-4 py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#031635] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px] text-[#bd8a12]">
                        {researchTypeIcon(selectedSession.research_type)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[#031635] text-sm truncate">{selectedSession.title}</p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] bg-[#031635]/10 text-[#031635] px-1.5 py-0.5 rounded font-semibold">
                          {RESEARCH_TYPES.find(r => r.value === selectedSession.research_type)?.label || selectedSession.research_type}
                        </span>
                        <span className="text-[10px] text-[#75777f]">
                          {selectedSession.jurisdiction.replace(/([A-Z])/g, " $1").trim()}
                        </span>
                        {selectedDocId && uploadedDocs.find(d => d.id === selectedDocId) && (
                          <span className="text-[10px] bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-semibold flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-[11px]">description</span>
                            {uploadedDocs.find(d => d.id === selectedDocId)?.original_filename?.slice(0, 20)}{(uploadedDocs.find(d => d.id === selectedDocId)?.original_filename?.length || 0) > 20 ? "…" : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => setShowOutputDialog(true)}
                      disabled={messages.filter((m) => m.role !== "System").length === 0}
                      className="flex items-center gap-1.5 bg-[#031635] text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                      Compile Output
                    </button>
          <button onClick={handleUploadSessionToKb} disabled={!selectedSession} className="flex items-center gap-1.5 bg-[#031635] text-white px-3 py-1.5 rounded-xl text-xs font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none disabled:opacity-40" title="Upload entire conversation into Knowledge Base"><span className="material-symbols-outlined text-[16px]">cloud_upload</span>Upload Session to KB</button>
                    {lastOutputId && (
                      <button
                        onClick={handleDownloadPDF}
                        className="flex items-center gap-1.5 border border-[#031635] text-[#031635] px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-[#031635]/5 transition-colors cursor-pointer bg-transparent"
                      >
                        <span className="material-symbols-outlined text-[16px]">download</span>
                        PDF
                      </button>
                    )}
                  </div>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto custom-scrollbar bg-[#fbf8fc] p-4 space-y-4">
                  {chatLoading ? (
                    <div className="flex items-center justify-center py-12 text-[#75777f]">
                      <span className="material-symbols-outlined animate-spin mr-2">progress_activity</span>
                      Loading conversation…
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                      <span className="material-symbols-outlined text-[48px] text-[#c5c6cf] mb-3">chat</span>
                      <p className="text-sm text-[#75777f] max-w-sm">
                        Session is ready. Ask your legal question below, or upload a document for analysis.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      if (msg.role === "System") return null;
                      const isUser = msg.role === "User";
                      const hasSourceTags = !isUser && msg.content && msg.content.includes("[SOURCE:");
                      const isCurrentlyStreaming = isStreaming && !isUser && msg.content === "";
                      return (
                        <div key={msg.id} className={`flex ${isUser ? "justify-end" : "justify-start"} gap-3`}>
                          {!isUser && (
                            <div className="w-8 h-8 rounded-lg bg-[#031635] flex items-center justify-center shrink-0 mt-1">
                              <span className={`material-symbols-outlined text-[16px] text-[#bd8a12] ${isCurrentlyStreaming ? "animate-pulse" : ""}`}>psychology</span>
                            </div>
                          )}
                          <div
                            className={`max-w-[80%] rounded-2xl px-4 py-3 ${
                              isUser
                                ? "bg-[#031635] text-white rounded-tr-sm"
                                : "bg-white border border-[#e4e2e5] text-[#1b1b1e] rounded-tl-sm shadow-sm"
                            }`}
                          >
                            {isUser ? (
                              <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                            ) : isCurrentlyStreaming ? (
                              <div className="flex items-center gap-1.5 py-1">
                                <span className="w-2 h-2 bg-[#031635] rounded-full animate-bounce" />
                                <span className="w-2 h-2 bg-[#031635] rounded-full animate-bounce [animation-delay:0.15s]" />
                                <span className="w-2 h-2 bg-[#031635] rounded-full animate-bounce [animation-delay:0.3s]" />
                                <span className="text-xs text-[#75777f] ml-1 font-mono">Researching…</span>
                              </div>
                            ) : (
                              <>
                                <div
                                  onClick={handleNavigateToSource}
                                  className="text-sm leading-relaxed prose prose-sm max-w-none cursor-default"
                                  dangerouslySetInnerHTML={{ __html: `<p class="mb-2 text-sm leading-relaxed">${renderMarkdown(msg.content || streamBuffer)}</p>` }}
                                />
                                {hasSourceTags && (
                                  <div className="mt-2 flex items-center gap-1 text-[10px] text-[#75777f] border-t border-[#f5f3f6] pt-1">
                                    <span className="material-symbols-outlined text-[12px] text-[#bd8a12]">info</span>
                                    <span>Click highlighted source tags above to navigate to source</span>
                                  </div>
                                )}
                              </>
                            )}
                            <div className="flex items-center justify-between gap-2 mt-2 pt-1 border-t border-slate-100/50">
                              <p className={`text-[10px] ${isUser ? "text-white/50" : "text-[#75777f]"}`}>
                                {isUser ? "You" : "LEXIS AI"} ·{" "}
                                {new Date(msg.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                              </p>
                              {!isUser && msg.content && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    onClick={() => {
                                      navigator.clipboard.writeText(msg.content);
                                      showToast("Copied answer to clipboard!", "content_copy", "success");
                                    }}
                                    className="flex items-center gap-1 bg-[#031635]/10 hover:bg-[#031635]/20 text-[#031635] font-bold px-2 py-0.5 rounded-full border border-[#031635]/20 cursor-pointer transition-colors text-[10px]"
                                    title="Copy AI answer to clipboard"
                                  >
                                    <span className="material-symbols-outlined text-[12px]">content_copy</span>
                                    Copy
                                  </button>
                                  <button
                                    onClick={() => handleExtractMessageToKb(msg.content)}
                                    className="flex items-center gap-1 bg-[#bd8a12]/10 hover:bg-[#bd8a12]/20 text-[#bd8a12] font-bold px-2 py-0.5 rounded-full border border-[#bd8a12]/30 cursor-pointer transition-colors text-[10px]"
                                    title="Extract legal precedents from this response into Knowledge Base"
                                  >
                                    <span className="material-symbols-outlined text-[12px]">auto_awesome</span>
                                    Extract to KB
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                          {isUser && (
                            <div className="w-8 h-8 rounded-lg bg-[#bd8a12] flex items-center justify-center shrink-0 mt-1">
                              <span className="material-symbols-outlined text-[16px] text-white">person</span>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}

                  {/* Streaming indicator */}
                  {isStreaming && (
                    <div className="flex justify-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#031635] flex items-center justify-center shrink-0 mt-1">
                        <span className="material-symbols-outlined text-[16px] text-[#bd8a12] animate-pulse">psychology</span>
                      </div>
                      <div className="bg-white border border-[#e4e2e5] rounded-2xl rounded-tl-sm px-4 py-3 max-w-[80%] shadow-sm">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 bg-[#031635] rounded-full animate-bounce" />
                          <span className="w-2 h-2 bg-[#031635] rounded-full animate-bounce [animation-delay:0.15s]" />
                          <span className="w-2 h-2 bg-[#031635] rounded-full animate-bounce [animation-delay:0.3s]" />
                          <span className="text-xs text-[#75777f] ml-1 font-mono">Researching…</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Citations */}
                  {citations.length > 0 && (
                    <div className="mx-auto max-w-2xl bg-[#bd8a12]/10 border border-[#bd8a12]/30 rounded-xl p-3">
                      <p className="text-[10px] font-bold text-[#bd8a12] uppercase mb-2 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">gavel</span>
                        Citations Detected ({citations.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {citations.map((c, i) => (
                          <span key={i} className="text-[10px] bg-white border border-[#bd8a12]/40 text-[#1b1b1e] px-2 py-1 rounded-full font-mono">
                            {c.text}
                          </span>
                        ))}
                      </div>
                      <p className="text-[9px] text-[#75777f] mt-2">⚠ Verify all citations independently before court use.</p>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>

                {/* Input bar */}
                <div className="bg-white border-t border-[#e4e2e5] p-3">
                  {/* Research Mode selector label */}
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-[10px] font-bold text-[#75777f] uppercase tracking-wider shrink-0">Response Mode:</span>
                    <div className="flex gap-1.5 overflow-x-auto pb-0.5 hide-scrollbar">
                    {MESSAGE_TYPES.map((mt) => (
                      <button
                        key={mt.value}
                        onClick={() => setMessageType(mt.value)}
                        className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold transition-all border cursor-pointer ${
                          messageType === mt.value
                            ? "bg-[#031635] text-white border-[#031635]"
                            : "bg-transparent text-[#75777f] border-[#e4e2e5] hover:border-[#031635]/40"
                        }`}
                      >
                        {mt.label}
                      </button>
                    ))}
                    </div>
                  </div>

                  <div className="flex gap-2 items-end">
                    <textarea
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !isStreaming) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      disabled={isStreaming}
                      placeholder={`Ask LEXIS a ${messageType.replace(/([A-Z])/g, " $1").trim()} question… (Shift+Enter for new line)`}
                      className="flex-1 resize-none bg-[#f5f3f6] border border-[#e4e2e5] rounded-xl px-3 py-2 text-sm text-[#1b1b1e] placeholder:text-[#aaaaaa] focus:outline-none focus:border-[#031635] transition-colors min-h-[44px] max-h-[160px] custom-scrollbar disabled:opacity-60"
                      rows={2}
                    />
                    <div className="flex flex-col gap-1.5">
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingDoc}
                        title="Upload document"
                        className="w-9 h-9 rounded-xl border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[18px] text-[#44474e]">
                          {uploadingDoc ? "progress_activity" : "attach_file"}
                        </span>
                      </button>
                      <button
                        onClick={handleSendMessage}
                        disabled={!query.trim() || isStreaming}
                        className="w-9 h-9 rounded-xl bg-[#031635] text-white flex items-center justify-center hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-[18px]">send</span>
                      </button>
                    </div>
                  </div>

                  <input
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    accept=".pdf,.docx,.txt"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>

              {/* ─── Right panel: Documents ─── */}
              <aside className="w-[240px] shrink-0 border-l border-[#e4e2e5] bg-white flex flex-col">
                <div className="p-3 border-b border-[#e4e2e5]">
                  <p className="text-[10px] font-bold text-[#031635] uppercase tracking-wider flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">folder_open</span>
                    Session Documents
                  </p>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-2">
                  {uploadedDocs.length === 0 ? (
                    <div
                      className="border-2 border-dashed border-[#e4e2e5] rounded-xl p-4 text-center cursor-pointer hover:border-[#031635]/40 transition-colors"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <span className="material-symbols-outlined text-[32px] text-[#c5c6cf] mb-1 block">cloud_upload</span>
                      <p className="text-[10px] text-[#75777f]">Drop or click to upload</p>
                      <p className="text-[9px] text-[#aaaaaa]">PDF · DOCX · TXT (30MB)</p>
                    </div>
                  ) : (
                    uploadedDocs.map((doc) => (
                      <div
                        key={doc.id}
                        onClick={() => setSelectedDocId(selectedDocId === doc.id ? null : doc.id)}
                        className={`p-2 rounded-xl border cursor-pointer transition-all ${
                          selectedDocId === doc.id
                            ? "border-[#031635] bg-[#031635]/5"
                            : "border-[#e4e2e5] hover:border-[#031635]/30"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <span className="material-symbols-outlined text-[18px] text-[#031635] shrink-0 mt-0.5">description</span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-[#031635] truncate" title={doc.original_filename}>{doc.original_filename || `${doc.id.slice(0, 8)}…`}</p>
                            <span className={`inline-block text-[9px] px-1.5 py-0.5 rounded-full font-bold mt-1 ${statusColor(doc.processing_status)}`}>
                              {doc.processing_status}
                            </span>
                            {doc.total_chunks && (
                              <p className="text-[9px] text-[#75777f] mt-1">{doc.total_chunks} chunks · {doc.word_count?.toLocaleString()} words</p>
                            )}
                            {doc.ocr_used && (
                              <p className="text-[9px] text-amber-600 mt-0.5">
                                OCR {doc.ocr_confidence_score ? `${(doc.ocr_confidence_score * 100).toFixed(0)}%` : ""}
                              </p>
                            )}
                          </div>
                        </div>
                        {selectedDocId === doc.id && (
                          <p className="text-[9px] text-[#031635] mt-1.5 font-bold flex items-center gap-1">
                            <span className="material-symbols-outlined text-[12px]">link</span>
                            Attached to next query
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {uploadedDocs.length > 0 && (
                  <div className="p-2 border-t border-[#e4e2e5]">
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full flex items-center justify-center gap-1 py-1.5 rounded-lg border border-dashed border-[#e4e2e5] text-[10px] text-[#75777f] hover:border-[#031635]/40 hover:text-[#031635] transition-all cursor-pointer bg-transparent"
                    >
                      <span className="material-symbols-outlined text-[14px]">add</span>
                      Upload more
                    </button>
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      </main>

      {/* ─── Create Session Dialog ─── */}
      {showCreateDialog && (
        <div className="fixed inset-0 bg-black/50 z-[200] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="p-6 border-b border-[#e4e2e5]">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#031635] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#bd8a12]">add_circle</span>
                  New Research Session
                </h2>
                <button
                  onClick={() => setShowCreateDialog(false)}
                  className="material-symbols-outlined text-[#75777f] hover:text-[#031635] cursor-pointer border-none bg-transparent"
                >
                  close
                </button>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#031635] mb-1.5">Session Title *</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Section 138 NI Act — Dishonour of Cheque Research"
                  className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-sm text-[#1b1b1e] focus:outline-none focus:border-[#031635] transition-colors"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#031635] mb-1.5">Research Type *</label>
                <div className="grid grid-cols-3 gap-2">
                  {RESEARCH_TYPES.map((rt) => (
                    <button
                      key={rt.value}
                      onClick={() => setNewResearchType(rt.value)}
                      className={`p-2 rounded-xl border text-[10px] font-bold flex flex-col items-center gap-1 cursor-pointer transition-all ${
                        newResearchType === rt.value
                          ? "border-[#031635] bg-[#031635] text-white"
                          : "border-[#e4e2e5] bg-transparent text-[#44474e] hover:border-[#031635]/40"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">{rt.icon}</span>
                      {rt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#031635] mb-1.5">Jurisdiction *</label>
                <select
                  value={newJurisdiction}
                  onChange={(e) => setNewJurisdiction(e.target.value as Jurisdiction)}
                  className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-sm text-[#1b1b1e] focus:outline-none focus:border-[#031635] bg-white cursor-pointer"
                >
                  {JURISDICTIONS.map((j) => (
                    <option key={j.value} value={j.value}>{j.label}</option>
                  ))}
                </select>
                {newJurisdiction === "Custom" && (
                  <input
                    type="text"
                    value={newJurisdictionCustom}
                    onChange={(e) => setNewJurisdictionCustom(e.target.value)}
                    placeholder="Specify custom jurisdiction…"
                    className="w-full mt-2 px-3 py-2 border border-[#e4e2e5] rounded-xl text-sm focus:outline-none focus:border-[#031635]"
                  />
                )}
              </div>
            </div>
            <div className="p-6 border-t border-[#e4e2e5] flex gap-3">
              <button
                onClick={() => setShowCreateDialog(false)}
                className="flex-1 py-2.5 rounded-xl border border-[#e4e2e5] text-sm font-bold text-[#44474e] hover:bg-[#f5f3f6] transition-colors cursor-pointer bg-white"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateSession}
                disabled={creating || !newTitle.trim()}
                className="flex-1 py-2.5 rounded-xl bg-[#031635] text-white text-sm font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {creating ? (
                  <>
                    <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
                    Creating…
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[16px]">add</span>
                    Create Session
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Output Generation Dialog ─── */}
      {showOutputDialog && (
        <div className="fixed inset-0 bg-black/50 z-[200] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="p-6 border-b border-[#e4e2e5]">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#031635] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#bd8a12]" style={{ fontVariationSettings: "'FILL' 1" }}>auto_awesome</span>
                  Compile Research Output
                </h2>
                <button
                  onClick={() => setShowOutputDialog(false)}
                  className="material-symbols-outlined text-[#75777f] hover:text-[#031635] cursor-pointer border-none bg-transparent"
                >
                  close
                </button>
              </div>
              <p className="text-xs text-[#75777f] mt-1">
                LEXIS will compile the full conversation into a formal legal document.
              </p>
            </div>
            <div className="p-6">
              <label className="block text-xs font-bold text-[#031635] mb-3">Select Output Format</label>
              <div className="grid grid-cols-2 gap-2">
                {OUTPUT_TYPES.map((ot) => (
                  <button
                    key={ot.value}
                    onClick={() => setOutputType(ot.value)}
                    className={`p-3 rounded-xl border flex items-center gap-2 cursor-pointer transition-all text-left ${
                      outputType === ot.value
                        ? "border-[#031635] bg-[#031635] text-white"
                        : "border-[#e4e2e5] text-[#44474e] hover:border-[#031635]/40 bg-white"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]">{ot.icon}</span>
                    <span className="text-xs font-bold">{ot.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="p-6 border-t border-[#e4e2e5] flex gap-3">
              <button
                onClick={() => setShowOutputDialog(false)}
                className="flex-1 py-2.5 rounded-xl border border-[#e4e2e5] text-sm font-bold text-[#44474e] hover:bg-[#f5f3f6] transition-colors cursor-pointer bg-white"
              >
                Cancel
              </button>
              <button
                onClick={handleGenerateOutput}
                disabled={generatingOutput}
                className="flex-1 py-2.5 rounded-xl bg-[#031635] text-white text-sm font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {generatingOutput ? (
                  <>
                    <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
                    Compiling…
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                    Generate {outputType}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Manual Knowledge Base Entry Dialog ─── */}
      {showManualKbDialog && (
        <div className="fixed inset-0 bg-black/50 z-[200] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-[#e4e2e5] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-lg font-bold text-[#031635] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#031635]">edit_note</span>
                  Add Precedent to Knowledge Base
                </h2>
                <p className="text-xs text-[#75777f] mt-0.5">Manually input a binding legal precedent or statutory rule.</p>
              </div>
              <button
                onClick={() => setShowManualKbDialog(false)}
                className="material-symbols-outlined text-[#75777f] hover:text-[#031635] cursor-pointer border-none bg-transparent"
              >
                close
              </button>
            </div>

            <div className="p-6 overflow-y-auto custom-scrollbar space-y-4 flex-1 text-left">
              <div>
                <label className="block text-xs font-bold text-[#031635] mb-1">Select Knowledge Category *</label>
                <select
                  value={manualKbForm.entry_type}
                  onChange={(e) => setManualKbForm(f => ({ ...f, entry_type: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-[#e4e2e5] rounded-xl text-xs font-bold text-[#1b1b1e] bg-white cursor-pointer"
                >
                  <option value="CaseLaw">Case Law (Manual Form)</option>
                  <option value="Statute">Statute / Act (Upload File)</option>
                  <option value="Constitutional">Constitutional Provision (Upload File)</option>
                  <option value="Regulation">Regulation & Notification (Upload File)</option>
                  <option value="Commentary">Commentary & Article (Upload File)</option>
                </select>
              </div>

              {manualKbForm.entry_type !== "CaseLaw" ? (
                <div className="space-y-4 bg-[#f5f3f6] p-4 rounded-xl border border-[#e4e2e5]">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#031635]">
                    <span className="material-symbols-outlined text-blue-600 text-[20px]">cloud_upload</span>
                    AI Automatic Markdown & Chunking Ingestion
                  </div>
                  <p className="text-[11px] text-[#75777f]">
                    Upload the raw file ({manualKbForm.entry_type}). LEXIS AI will automatically convert it into .md format, chunk it into structured sections, and feed it into the Knowledge Base repository.
                  </p>

                  <input
                    type="file"
                    ref={kbFileInputRef}
                    className="hidden"
                    accept=".pdf,.docx,.txt"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingKbFile(true);
                      const formData = new FormData();
                      formData.append("file", file);
                      formData.append("entry_type", manualKbForm.entry_type);
                      formData.append("area_of_law", manualKbForm.area_of_law || "General");
                      try {
                        const authToken = token || (typeof window !== "undefined" ? localStorage.getItem("lexdocx_token") : "");
                        const targetUrl = `${getBackendUrl()}/research/knowledge-base/upload-doc`;
                        const res = await fetch(targetUrl, {
                          method: "POST",
                          headers: { Authorization: `Bearer ${authToken}` },
                          body: formData
                        });
                        if (!res.ok) {
                          const errData = await res.json().catch(() => null);
                          throw new Error(errData?.detail || `Server error ${res.status}`);
                        }
                        const data = await res.json();
                        showToast(`Uploaded ${file.name}! AI extracted ${data.extracted_count} entries to KB.`, "check_circle", "success");
                        setShowManualKbDialog(false);
                        fetchKnowledgeBase();
                      } catch (err: any) {
                        showToast(err.message || "File upload failed", "error", "error");
                      } finally {
                        setUploadingKbFile(false);
                        e.target.value = "";
                      }
                    }}
                  />

                  <div
                    onClick={() => kbFileInputRef.current?.click()}
                    className="border-2 border-dashed border-[#031635]/30 hover:border-[#031635] bg-white rounded-xl p-6 text-center cursor-pointer transition-all"
                  >
                    {uploadingKbFile ? (
                      <div className="flex flex-col items-center gap-2 py-2">
                        <span className="material-symbols-outlined text-[32px] text-[#031635] animate-spin">progress_activity</span>
                        <p className="text-xs font-bold text-[#031635]">AI Converting to .md & Analyzing Chunks…</p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1">
                        <span className="material-symbols-outlined text-[36px] text-[#031635] mb-1">upload_file</span>
                        <p className="text-xs font-bold text-[#031635]">Click to Upload {manualKbForm.entry_type} File</p>
                        <p className="text-[10px] text-[#75777f]">Supports PDF, DOCX, TXT (Auto-converts to .md)</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[#031635] mb-1">Case / Precedent Title *</label>
                    <input
                      type="text"
                      value={manualKbForm.title}
                      onChange={(e) => setManualKbForm(f => ({ ...f, title: e.target.value }))}
                      placeholder="e.g. Arnesh Kumar v. State of Bihar"
                      className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#031635] mb-1">Citation</label>
                      <input
                        type="text"
                        value={manualKbForm.citation}
                        onChange={(e) => setManualKbForm(f => ({ ...f, citation: e.target.value }))}
                        placeholder="e.g. (2014) 8 SCC 273"
                        className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs font-mono text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#031635] mb-1">Court</label>
                      <input
                        type="text"
                        value={manualKbForm.court}
                        onChange={(e) => setManualKbForm(f => ({ ...f, court: e.target.value }))}
                        placeholder="e.g. Supreme Court of India"
                        className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#031635] mb-1">Ratio Decidendi (Binding Principle)</label>
                    <textarea
                      value={manualKbForm.ratio_decidendi}
                      onChange={(e) => setManualKbForm(f => ({ ...f, ratio_decidendi: e.target.value }))}
                      placeholder="State the core legal principle or rule held by the court…"
                      rows={3}
                      className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635] resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#031635] mb-1">Headnotes / Brief Summary</label>
                    <textarea
                      value={manualKbForm.headnotes}
                      onChange={(e) => setManualKbForm(f => ({ ...f, headnotes: e.target.value }))}
                      placeholder="Summary of background facts and legal issues decided…"
                      rows={2}
                      className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635] resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#031635] mb-1">Key Points (comma-separated)</label>
                      <input
                        type="text"
                        value={manualKbForm.key_principles}
                        onChange={(e) => setManualKbForm(f => ({ ...f, key_principles: e.target.value }))}
                        placeholder="Notice mandatory, Check necessity"
                        className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#031635] mb-1">Statutory Provisions (comma-sep.)</label>
                      <input
                        type="text"
                        value={manualKbForm.statutory_provisions}
                        onChange={(e) => setManualKbForm(f => ({ ...f, statutory_provisions: e.target.value }))}
                        placeholder="Section 41 CrPC, Art 21"
                        className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="p-4 border-t border-[#e4e2e5] flex gap-3 shrink-0 bg-white">
              <button
                onClick={() => setShowManualKbDialog(false)}
                className="flex-1 py-2.5 rounded-xl border border-[#e4e2e5] text-xs font-bold text-[#44474e] hover:bg-[#f5f3f6] transition-colors cursor-pointer bg-white"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveManualKb}
                disabled={savingManualKb || !manualKbForm.title.trim()}
                className="flex-1 py-2.5 rounded-xl bg-[#031635] text-white text-xs font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {savingManualKb ? (
                  <>
                    <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
                    Saving…
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[16px]">check_circle</span>
                    Save to Knowledge Base
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── View KB Item Detail Modal ─── */}
      {viewingKbItem && (
        <div className="fixed inset-0 bg-black/50 z-[210] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-[#e4e2e5] flex items-center justify-between shrink-0 bg-[#031635] text-white">
              <div>
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#bd8a12]">menu_book</span>
                  <h2 className="text-base font-bold leading-snug">{viewingKbItem.title}</h2>
                </div>
                <p className="text-xs text-white/70 mt-1">
                  {viewingKbItem.entry_type === "CaseLaw" ? (viewingKbItem.citation || "Case Law Precedent") : viewingKbItem.entry_type} · {viewingKbItem.court || "Authority / Jurisdiction"}
                </p>
              </div>
              <button
                onClick={() => setViewingKbItem(null)}
                className="material-symbols-outlined text-white/70 hover:text-white cursor-pointer border-none bg-transparent"
              >
                close
              </button>
            </div>

            <div className="p-6 overflow-y-auto custom-scrollbar space-y-4 flex-1 text-left text-xs text-[#1b1b1e]">
              <div className="grid grid-cols-3 gap-3 p-3 bg-[#f5f3f6] rounded-xl border border-[#e4e2e5]">
                <div>
                  <span className="text-[10px] font-bold text-[#75777f] uppercase block">Section Category</span>
                  <span className="font-bold text-[#031635]">{viewingKbItem.entry_type}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[#75777f] uppercase block">Area of Law</span>
                  <span className="font-bold text-[#031635]">{viewingKbItem.area_of_law || "General"}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[#75777f] uppercase block">Status</span>
                  <span className={`font-bold ${viewingKbItem.is_verified ? "text-emerald-600" : "text-amber-600"}`}>
                    {viewingKbItem.is_verified ? "Verified Repository File" : "Ingested Entry"}
                  </span>
                </div>
              </div>

              {viewingKbItem.entry_type === "CaseLaw" && viewingKbItem.ratio_decidendi && (
                <div>
                  <h4 className="font-bold text-[#031635] mb-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px] text-[#bd8a12]">gavel</span> Ratio Decidendi (Binding Legal Rule)
                  </h4>
                  <p className="p-3 bg-amber-50 border border-[#bd8a12]/30 rounded-xl leading-relaxed italic text-[#031635]">
                    "{viewingKbItem.ratio_decidendi}"
                  </p>
                </div>
              )}

              {viewingKbItem.headnotes && (
                <div>
                  <h4 className="font-bold text-[#031635] mb-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px]">notes</span> Headnotes / Summary
                  </h4>
                  <p className="p-3 bg-[#f5f3f6] rounded-xl leading-relaxed text-[#44474e]">
                    {viewingKbItem.headnotes}
                  </p>
                </div>
              )}

              {viewingKbItem.full_text && (
                <div>
                  <h4 className="font-bold text-[#031635] mb-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px]">description</span> Full Text / Ingested Content
                  </h4>
                  <div className="p-3 bg-[#f5f3f6] rounded-xl max-h-[200px] overflow-y-auto custom-scrollbar font-mono text-[11px] whitespace-pre-wrap leading-relaxed border border-[#e4e2e5]">
                    {viewingKbItem.full_text}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {viewingKbItem.statutory_provisions && (
                  <div>
                    <h4 className="font-bold text-[#031635] mb-1">Statutory Provisions</h4>
                    <div className="flex flex-wrap gap-1">
                      {(Array.isArray(viewingKbItem.statutory_provisions) ? viewingKbItem.statutory_provisions : [viewingKbItem.statutory_provisions]).map((p: string, i: number) => (
                        <span key={i} className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-[10px] font-mono">{p}</span>
                      ))}
                    </div>
                  </div>
                )}
                {viewingKbItem.key_principles && (
                  <div>
                    <h4 className="font-bold text-[#031635] mb-1">Key Principles</h4>
                    <div className="flex flex-wrap gap-1">
                      {(Array.isArray(viewingKbItem.key_principles) ? viewingKbItem.key_principles : [viewingKbItem.key_principles]).map((p: string, i: number) => (
                        <span key={i} className="px-2 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 rounded text-[10px]">{p}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-[#e4e2e5] flex gap-3 shrink-0 bg-white">
              <button
                onClick={() => setViewingKbItem(null)}
                className="py-2.5 px-4 rounded-xl border border-[#e4e2e5] text-xs font-bold text-[#44474e] hover:bg-[#f5f3f6] transition-colors cursor-pointer bg-white"
              >
                Close
              </button>
              <button
                onClick={() => handleDeleteKbItem(viewingKbItem.id)}
                className="py-2.5 px-4 rounded-xl bg-red-50 text-red-600 border border-red-200 text-xs font-bold hover:bg-red-100 transition-colors cursor-pointer flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">delete</span>
                Delete
              </button>
              <button
                onClick={(e) => {
                  const item = viewingKbItem;
                  setViewingKbItem(null);
                  handleOpenEditKb(item, e);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#031635] text-white text-xs font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none flex items-center justify-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[16px]">edit</span>
                Edit Entry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Edit KB Precedent Modal ─── */}
      {editingKbItem && (() => {
        const isCaseLaw = ["CaseLaw", "Judgment"].includes(editingKbItem.entry_type);
        const typeLabel = {
          CaseLaw: "Case Law / Precedent",
          Judgment: "Judgment",
          Statute: "Statute / Act",
          Circular: "Regulation / Circular",
          Notification: "Notification",
          LegalPrinciple: "Commentary / Legal Principle",
          Constitutional: "Constitutional Provision",
        }[editingKbItem.entry_type as string] || editingKbItem.entry_type;

        return (
          <div className="fixed inset-0 bg-black/50 z-[220] flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="p-6 border-b border-[#e4e2e5] flex items-center justify-between shrink-0">
                <h2 className="text-base font-bold text-[#031635] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#bd8a12]">edit_square</span>
                  Edit {typeLabel}
                </h2>
                <button
                  onClick={() => setEditingKbItem(null)}
                  className="material-symbols-outlined text-[#75777f] hover:text-[#031635] cursor-pointer border-none bg-transparent"
                >
                  close
                </button>
              </div>

              <div className="p-6 overflow-y-auto custom-scrollbar space-y-3 flex-1 text-left">
                {/* Title always shown */}
                <div>
                  <label className="block text-xs font-bold text-[#031635] mb-1">Title *</label>
                  <input
                    type="text"
                    value={kbEditForm.title}
                    onChange={(e) => setKbEditForm(f => ({ ...f, title: e.target.value }))}
                    className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#031635] mb-1">Area of Law</label>
                    <input
                      type="text"
                      value={kbEditForm.area_of_law}
                      onChange={(e) => setKbEditForm(f => ({ ...f, area_of_law: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#031635] mb-1">Sub-topic / Chapter</label>
                    <input
                      type="text"
                      value={kbEditForm.sub_topic}
                      onChange={(e) => setKbEditForm(f => ({ ...f, sub_topic: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                    />
                  </div>
                </div>

                {/* ── CASE LAW SPECIFIC FIELDS ── */}
                {isCaseLaw && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-[#031635] mb-1">Citation</label>
                        <input
                          type="text"
                          value={kbEditForm.citation}
                          onChange={(e) => setKbEditForm(f => ({ ...f, citation: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs font-mono text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                          placeholder="(2014) 8 SCC 273"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#031635] mb-1">Court</label>
                        <input
                          type="text"
                          value={kbEditForm.court}
                          onChange={(e) => setKbEditForm(f => ({ ...f, court: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                          placeholder="Supreme Court of India"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#bd8a12] mb-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">gavel</span>
                        Ratio Decidendi (Binding Principle)
                      </label>
                      <textarea
                        value={kbEditForm.ratio_decidendi}
                        onChange={(e) => setKbEditForm(f => ({ ...f, ratio_decidendi: e.target.value }))}
                        rows={3}
                        className="w-full px-3 py-2 border border-[#bd8a12]/40 rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#bd8a12] resize-none"
                        placeholder="State the core binding legal principle held by the court…"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#031635] mb-1">Headnotes / Summary</label>
                      <textarea
                        value={kbEditForm.headnotes}
                        onChange={(e) => setKbEditForm(f => ({ ...f, headnotes: e.target.value }))}
                        rows={2}
                        className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635] resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-[#031635] mb-1">Key Principles (comma-sep.)</label>
                        <input
                          type="text"
                          value={kbEditForm.key_principles}
                          onChange={(e) => setKbEditForm(f => ({ ...f, key_principles: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#031635] mb-1">Statutory Provisions (comma-sep.)</label>
                        <input
                          type="text"
                          value={kbEditForm.statutory_provisions}
                          onChange={(e) => setKbEditForm(f => ({ ...f, statutory_provisions: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635]"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* ── FILE-BASED ENTRY FIELDS (Non-CaseLaw) ── */}
                {!isCaseLaw && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-[#031635] mb-1">Summary / Headnotes</label>
                      <textarea
                        value={kbEditForm.headnotes}
                        onChange={(e) => setKbEditForm(f => ({ ...f, headnotes: e.target.value }))}
                        rows={2}
                        className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635] resize-none"
                        placeholder="Brief summary of this document…"
                      />
                    </div>

                    {/* Extracted Content Viewer */}
                    <div>
                      <label className="block text-xs font-bold text-[#031635] mb-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">description</span>
                        Extracted Content
                        <span className="text-[10px] font-normal text-[#75777f] ml-1">(editable)</span>
                      </label>
                      {kbEditForm.full_text ? (
                        <textarea
                          value={kbEditForm.full_text}
                          onChange={(e) => setKbEditForm(f => ({ ...f, full_text: e.target.value }))}
                          rows={8}
                          className="w-full px-3 py-2 border border-[#e4e2e5] rounded-xl text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635] resize-none font-mono"
                        />
                      ) : (
                        <div className="w-full px-3 py-4 border border-dashed border-[#e4e2e5] rounded-xl text-xs text-[#75777f] text-center">
                          <span className="material-symbols-outlined text-2xl block mb-1 text-[#c4c6d0]">description</span>
                          No extracted text content stored for this entry.
                        </div>
                      )}
                    </div>

                    {/* Replace File Upload */}
                    <div className="border border-dashed border-[#bd8a12]/50 rounded-xl p-4 bg-[#fdf8ee]">
                      <p className="text-xs font-bold text-[#031635] mb-2 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px] text-[#bd8a12]">upload_file</span>
                        Replace with New File
                      </p>
                      <p className="text-[10px] text-[#75777f] mb-3">
                        Upload a new PDF, DOCX, or TXT file. The AI will re-extract its content and replace this entry in the database.
                      </p>
                      <input
                        type="file"
                        ref={editKbFileInputRef}
                        className="hidden"
                        accept=".pdf,.docx,.txt"
                        onChange={handleEditKbFileReplace}
                      />
                      <button
                        onClick={() => editKbFileInputRef.current?.click()}
                        disabled={uploadingKbEditFile}
                        className="w-full py-2 rounded-xl border border-[#bd8a12] text-[#bd8a12] text-xs font-bold hover:bg-[#bd8a12] hover:text-white transition-all cursor-pointer bg-white flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {uploadingKbEditFile ? (
                          <><span className="material-symbols-outlined text-[14px] animate-spin">progress_activity</span> Replacing file…</>
                        ) : (
                          <><span className="material-symbols-outlined text-[14px]">upload_file</span> Choose Replacement File (.pdf, .docx, .txt)</>
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-[#e4e2e5] flex gap-3 shrink-0 bg-white">
                <button
                  onClick={() => setEditingKbItem(null)}
                  className="flex-1 py-2.5 rounded-xl border border-[#e4e2e5] text-xs font-bold text-[#44474e] hover:bg-[#f5f3f6] transition-colors cursor-pointer bg-white"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveKbEdit}
                  disabled={savingKbEdit}
                  className="flex-1 py-2.5 rounded-xl bg-[#031635] text-white text-xs font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {savingKbEdit ? (
                    <><span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span> Saving…</>
                  ) : (
                    <><span className="material-symbols-outlined text-[16px]">check_circle</span>
                    {isCaseLaw ? "Save Precedent Changes" : "Save Changes"}</>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── View Uploaded Document Content Modal ─── */}
      {viewingDocContent && (
        <div className="fixed inset-0 bg-black/50 z-[220] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-[#e4e2e5] flex items-center justify-between shrink-0 bg-slate-900 text-white">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2 text-white">
                  <span className="material-symbols-outlined text-blue-400">description</span>
                  {viewingDocContent.filename}
                </h2>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Uploaded Session Document · {viewingDocContent.total_chunks || viewingDocContent.chunks?.length || 0} Chunks · {viewingDocContent.word_count?.toLocaleString() || "N/A"} Words
                </p>
              </div>
              <button
                onClick={() => setViewingDocContent(null)}
                className="material-symbols-outlined text-slate-400 hover:text-white cursor-pointer border-none bg-transparent"
              >
                close
              </button>
            </div>

            <div className="p-6 overflow-y-auto custom-scrollbar space-y-4 flex-1 text-left bg-slate-50">
              <div className="bg-white p-4 rounded-xl border border-[#e4e2e5] shadow-sm">
                <h3 className="text-xs font-bold text-[#031635] mb-2 flex items-center gap-1 border-b pb-1">
                  <span className="material-symbols-outlined text-[14px]">article</span>
                  Document Extracted Content
                </h3>
                {viewingDocContent.full_text ? (
                  <pre className="text-xs text-[#1b1b1e] whitespace-pre-wrap font-mono leading-relaxed max-h-[50vh] overflow-y-auto p-2 bg-slate-50 rounded-lg border border-slate-200">
                    {viewingDocContent.full_text}
                  </pre>
                ) : (
                  <p className="text-xs text-[#75777f] italic">No text content extracted for this document.</p>
                )}
              </div>

              {viewingDocContent.chunks && viewingDocContent.chunks.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-[#031635] mb-2 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">segment</span>
                    Document Chunks ({viewingDocContent.chunks.length})
                  </h3>
                  <div className="space-y-2">
                    {viewingDocContent.chunks.map((chunk: any, idx: number) => (
                      <div key={idx} className="p-3 bg-white border border-[#e4e2e5] rounded-xl text-xs space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-[#bd8a12]">
                          <span>Chunk #{chunk.chunk_index + 1}</span>
                          {chunk.page_start && <span>Pages {chunk.page_start}-{chunk.page_end}</span>}
                        </div>
                        <p className="text-[#1b1b1e] leading-relaxed font-mono text-[11px] whitespace-pre-wrap">{chunk.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[#e4e2e5] flex justify-end shrink-0 bg-white">
              <button
                onClick={() => setViewingDocContent(null)}
                className="py-2 px-6 rounded-xl bg-[#031635] text-white text-xs font-bold hover:bg-[#1a2b4b] transition-colors cursor-pointer border-none"
              >
                Close Document Viewer
              </button>
            </div>
          </div>
        </div>
      )}

      <SearchOverlay isOpen={showSearch} onClose={() => setShowSearch(false)} />
    </>
  );
}
