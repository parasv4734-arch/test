import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { convertToMarkdown } from '../services/fileConverter';
import useRAGStream from '../hooks/useRAGStream';
import {
  Upload, FileText, AlertTriangle, CheckCircle, RefreshCw,
  ChevronDown, ChevronUp, Check, FileCheck, ShieldAlert,
  Loader2, Mail, X, Send, Inbox, ArrowLeft, Play, Building2,
  Landmark, Scale, TrendingUp, Gauge, MessageSquare, Users,
  GitBranch, Lightbulb, Paperclip, Download, Circle
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const TABS = [
  { key: 'documents', label: 'Documents & Risks', icon: FileCheck },
  { key: 'corporate', label: 'Corporate', icon: Building2 },
  { key: 'regulatory', label: 'Regulatory', icon: Landmark },
  { key: 'insolvency', label: 'Insolvency', icon: Scale },
  { key: 'financials', label: 'Financials', icon: TrendingUp },
  { key: 'riskscore', label: 'Risk Score', icon: Gauge },
  { key: 'chat', label: 'Chat', icon: MessageSquare },
];

// ─── Shared small building blocks (no new primitives — plain Tailwind, matching existing palette) ───

function StatBox({ label, value, colorClass = "text-slate-200" }) {
  return (
    <div className="flex flex-col items-center justify-center border-r border-slate-850/60 last:border-r-0 p-3">
      <span className="text-[10px] uppercase font-bold text-slate-450 tracking-wider">{label}</span>
      <span className={`text-2xl font-black mt-1 ${colorClass}`}>{value}</span>
    </div>
  );
}

function SeverityBadge({ severity }) {
  const map = {
    Critical: 'bg-red-950/50 text-red-400 border-red-900/50',
    High: 'bg-orange-950/50 text-orange-400 border-orange-900/50',
    Medium: 'bg-amber-950/50 text-amber-400 border-amber-900/50',
    Low: 'bg-slate-800/60 text-slate-350 border-slate-700/50',
  };
  const dot = { Critical: '🔴', High: '🟠', Medium: '🟡', Low: '⚪' };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${map[severity] || map.Low}`}>
      <span>{dot[severity] || '⚪'}</span>{severity}
    </span>
  );
}

function SourceBadge({ source }) {
  const map = {
    SEBI: 'bg-blue-950/50 text-blue-400 border-blue-900/50',
    MCA: 'bg-indigo-950/50 text-indigo-400 border-indigo-900/50',
    NCLT: 'bg-purple-950/50 text-purple-400 border-purple-900/50',
    NCLAT: 'bg-purple-950/50 text-purple-400 border-purple-900/50',
    RBI: 'bg-green-950/50 text-green-400 border-green-900/50',
    CCI: 'bg-orange-950/50 text-orange-400 border-orange-900/50',
    HighCourt: 'bg-slate-800/60 text-slate-350 border-slate-700/50',
    SupremeCourt: 'bg-red-950/50 text-red-400 border-red-900/50',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${map[source] || 'bg-slate-800/60 text-slate-350 border-slate-700/50'}`}>
      {source}
    </span>
  );
}

function FlagTypeChip({ flagType }) {
  const map = {
    IrregularAllotment: 'bg-red-950/50 text-red-400 border-red-900/50',
    MissingApproval: 'bg-orange-950/50 text-orange-400 border-orange-900/50',
    RelatedPartyAllotment: 'bg-amber-950/50 text-amber-400 border-amber-900/50',
    PriceDiscrepancy: 'bg-yellow-950/50 text-yellow-400 border-yellow-900/50',
    Regular: 'bg-green-950/50 text-green-400 border-green-900/50',
  };
  if (!flagType) return <span className="text-slate-600 text-[10px]">—</span>;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${map[flagType] || map.Regular}`}>
      {flagType}
    </span>
  );
}

function RiskClassBadge({ classification }) {
  const map = {
    LowRisk: { label: 'LOW RISK', cls: 'text-green-400', icon: '🟢' },
    ModerateRisk: { label: 'MODERATE RISK', cls: 'text-amber-400', icon: '🟡' },
    HighRisk: { label: 'HIGH RISK', cls: 'text-red-400', icon: '🔴' },
    CriticalRisk: { label: 'CRITICAL RISK', cls: 'text-red-500', icon: '🔴' },
  };
  const m = map[classification] || map.LowRisk;
  return <span className={`text-base font-black tracking-wide ${m.cls}`}>{m.icon}&nbsp; {m.label}</span>;
}

function scoreBarColor(score) {
  if (score >= 75) return 'bg-red-600';
  if (score >= 50) return 'bg-red-500';
  if (score >= 25) return 'bg-amber-500';
  return 'bg-green-500';
}

function ratioColor(value, thresholds, invert = false) {
  // thresholds = [lowBound, highBound]; below low = good (green) unless invert
  if (value === null || value === undefined) return 'text-slate-500';
  const [lo, hi] = thresholds;
  if (invert) {
    if (value > hi) return 'text-green-400';
    if (value >= lo) return 'text-amber-400';
    return 'text-red-400';
  }
  if (value < lo) return 'text-green-400';
  if (value <= hi) return 'text-amber-400';
  return 'text-red-400';
}

// ─── Lightweight dependency-free SVG charts (recharts is not installed in this frontend) ───

function ComposedRevenueChart({ years, revenue, ebitdaMargin }) {
  const w = 560, h = 220, padL = 44, padR = 44, padB = 28, padT = 12;
  const chartW = w - padL - padR, chartH = h - padT - padB;
  const maxRev = Math.max(1, ...revenue.map(v => v || 0));
  const maxMargin = Math.max(1, ...ebitdaMargin.map(v => Math.abs(v || 0)));
  const barW = chartW / years.length * 0.5;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
      {years.map((y, i) => {
        const x = padL + (chartW / years.length) * (i + 0.5) - barW / 2;
        const barH = (revenue[i] / maxRev) * chartH;
        return (
          <rect key={`bar-${i}`} x={x} y={padT + chartH - barH} width={barW} height={barH} rx={2} fill="#3b82f6" opacity="0.85" />
        );
      })}
      <polyline
        fill="none"
        stroke="#f59e0b"
        strokeWidth="2"
        points={years.map((y, i) => {
          const x = padL + (chartW / years.length) * (i + 0.5);
          const val = ebitdaMargin[i] || 0;
          const yPos = padT + chartH - ((val + maxMargin) / (2 * maxMargin)) * chartH;
          return `${x},${yPos}`;
        }).join(' ')}
      />
      {years.map((y, i) => (
        <text key={`label-${i}`} x={padL + (chartW / years.length) * (i + 0.5)} y={h - 8} fontSize="9" fill="#64748b" textAnchor="middle">{y}</text>
      ))}
      <text x={4} y={16} fontSize="9" fill="#3b82f6" fontWeight="bold">Revenue</text>
      <text x={w - 60} y={16} fontSize="9" fill="#f59e0b" fontWeight="bold">EBITDA margin %</text>
    </svg>
  );
}

function DebtAreaChart({ years, debt }) {
  const w = 560, h = 180, padL = 44, padR = 20, padB = 28, padT = 12;
  const chartW = w - padL - padR, chartH = h - padT - padB;
  const maxDebt = Math.max(1, ...debt.map(v => v || 0));
  const increasing = debt.length >= 2 && debt[debt.length - 1] > debt[0];
  const fill = increasing ? '#ef4444' : '#22c55e';

  const points = years.map((y, i) => {
    const x = padL + (chartW / (years.length - 1 || 1)) * i;
    const yPos = padT + chartH - ((debt[i] || 0) / maxDebt) * chartH;
    return [x, yPos];
  });
  const pathTop = points.map(p => p.join(',')).join(' L ');
  const areaPath = `M ${padL},${padT + chartH} L ${pathTop} L ${padL + chartW},${padT + chartH} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
      <path d={areaPath} fill={fill} opacity="0.18" />
      <polyline fill="none" stroke={fill} strokeWidth="2" points={points.map(p => p.join(',')).join(' ')} />
      {years.map((y, i) => (
        <text key={i} x={padL + (chartW / (years.length - 1 || 1)) * i} y={h - 8} fontSize="9" fill="#64748b" textAnchor="middle">{y}</text>
      ))}
    </svg>
  );
}

function ProfitabilityBarChart({ years, revenue, pat }) {
  const w = 560, h = 200, padL = 44, padR = 20, padB = 28, padT = 12;
  const chartW = w - padL - padR, chartH = h - padT - padB;
  const maxVal = Math.max(1, ...revenue.map(v => v || 0), ...pat.map(v => Math.abs(v || 0)));
  const groupW = chartW / years.length;
  const barW = groupW * 0.32;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
      <line x1={padL} x2={padL + chartW} y1={padT + chartH * 0.5} y2={padT + chartH * 0.5} stroke="#1e293b" strokeWidth="1" strokeDasharray="2,2" />
      {years.map((y, i) => {
        const gx = padL + groupW * i;
        const revH = ((revenue[i] || 0) / maxVal) * chartH;
        const patVal = pat[i] || 0;
        const patH = (Math.abs(patVal) / maxVal) * chartH;
        const patColor = patVal < 0 ? '#ef4444' : '#22c55e';
        return (
          <g key={i}>
            <rect x={gx + groupW * 0.15} y={padT + chartH - revH} width={barW} height={revH} fill="#3b82f6" rx="1.5" />
            <rect x={gx + groupW * 0.53} y={padT + chartH - patH} width={barW} height={patH} fill={patColor} rx="1.5" />
            <text x={gx + groupW * 0.5} y={h - 8} fontSize="9" fill="#64748b" textAnchor="middle">{y}</text>
          </g>
        );
      })}
      <text x={4} y={16} fontSize="9" fill="#3b82f6" fontWeight="bold">Revenue</text>
      <text x={70} y={16} fontSize="9" fill="#22c55e" fontWeight="bold">PAT</text>
    </svg>
  );
}

export default function DiligenceProject() {
  const { projectId } = useParams();
  const [project, setProject] = useState(null);
  const [loadingProject, setLoadingProject] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const [activeTab, setActiveTab] = useState('documents');

  // Upload state
  const [uploadingFiles, setUploadingFiles] = useState({});

  // Selected document risk details
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [selectedDocDetails, setSelectedDocDetails] = useState(null);
  const [loadingDocDetails, setLoadingDocDetails] = useState(false);

  // Accordion open state
  const [sectionsExpanded, setSectionsExpanded] = useState({
    Critical: true,
    Medium: true,
    Informational: false
  });
  const [expandedRisks, setExpandedRisks] = useState({});

  // Share/Forward Modal State
  const [isForwardModalOpen, setIsForwardModalOpen] = useState(false);
  const [forwardRiskItem, setForwardRiskItem] = useState(null);
  const [recipientEmails, setRecipientEmails] = useState('');
  const [attorneyNote, setAttorneyNote] = useState('');
  const [forwarding, setForwarding] = useState(false);
  const [forwardError, setForwardError] = useState('');

  // ─── Run Full Analysis state ───
  const [suiteStatus, setSuiteStatus] = useState('idle'); // idle | running | complete | timeout
  const scorecardPollRef = useRef(null);
  const suitePollCountRef = useRef(0);

  // ─── New tab data state (lazy-loaded per tab) ───
  const [corporate, setCorporate] = useState({ data: null, loading: false, error: null, loaded: false });
  const [regulatory, setRegulatory] = useState({ data: null, loading: false, error: null, loaded: false });
  const [insolvency, setInsolvency] = useState({ data: null, loading: false, error: null, loaded: false });
  const [financial, setFinancial] = useState({ data: null, loading: false, error: null, loaded: false });
  const [scorecard, setScorecard] = useState({ data: null, loading: false, error: null, loaded: false });

  const [regFilters, setRegFilters] = useState({ severity: '', alert_source: '', entity_type: '', status: '' });
  const [expandedAllotments, setExpandedAllotments] = useState({});

  // ─── Chat tab state ───
  const [chatConversationId, setChatConversationId] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const chatScrollRef = useRef(null);

  const chatOnDone = useCallback((messageId, finalContent) => {
    if (!chatConversationId) return;
    loadChatHistory(chatConversationId, false);
  }, [chatConversationId]);

  const { streaming: chatStreaming, streamingContent, sources: chatSources, sendMessage: sendChatMessage } = useRAGStream(chatConversationId, chatOnDone);

  // Keep track of active intervals to avoid duplicates
  const pollingIntervals = useRef({});

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  const authHeaders = (extra = {}) => {
    const token = localStorage.getItem("lexdocx_token");
    return { "Authorization": `Bearer ${token}`, ...extra };
  };

  const apiGet = async (path) => {
    const res = await fetch(`${API_BASE}${path}`, { headers: authHeaders() });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.detail || `Request failed (${res.status})`);
    }
    return res.json();
  };

  // Fetch Project Details on Mount
  const fetchProjectDetails = useCallback(async (showLoader = true) => {
    if (showLoader) setLoadingProject(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load project details.");
      const data = await res.json();
      setProject(data);
    } catch (err) {
      setError(err.message);
    } finally {
      if (showLoader) setLoadingProject(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchProjectDetails();
    return () => {
      Object.values(pollingIntervals.current).forEach(clearInterval);
      if (scorecardPollRef.current) clearInterval(scorecardPollRef.current);
    };
  }, [fetchProjectDetails]);

  // Fetch Risk Details of a completed document
  const fetchDocRisks = async (docId, showLoader = true) => {
    if (showLoader) setLoadingDocDetails(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/documents/${docId}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load document risk analysis.");
      const data = await res.json();
      setSelectedDocDetails(data);
      setSelectedDocId(docId);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (showLoader) setLoadingDocDetails(false);
    }
  };

  // Polling loop for active documents (Pending, Chunking, Analyzing)
  const setupDocumentPolling = useCallback((doc) => {
    if (pollingIntervals.current[doc.id]) return;

    pollingIntervals.current[doc.id] = setInterval(async () => {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/diligence/documents/${doc.id}/status`, {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          setProject(prev => {
            if (!prev) return prev;
            const updatedDocs = prev.documents.map(d => {
              if (d.id === doc.id) {
                return { ...d, status: data.status, chunks_processed: data.chunks_processed, total_chunks: data.total_chunks, critical_flag_count: data.critical_flag_count };
              }
              return d;
            });
            return { ...prev, documents: updatedDocs };
          });

          if (data.status === 'Complete' || data.status === 'Failed') {
            clearInterval(pollingIntervals.current[doc.id]);
            delete pollingIntervals.current[doc.id];
            fetchProjectDetails(false);

            if (data.status === 'Complete') {
              showToast(`Document "${doc.filename}" risk analysis complete.`);
              if (!selectedDocId) {
                fetchDocRisks(doc.id);
              } else if (selectedDocId === doc.id) {
                fetchDocRisks(doc.id, false);
              }
            } else {
              showToast(`Document "${doc.filename}" risk analysis failed.`, 'error');
            }
          }
        }
      } catch (err) {
        console.error("Polling error for doc:", doc.id, err);
      }
    }, 3000);
  }, [fetchProjectDetails, selectedDocId]);

  useEffect(() => {
    if (!project || !project.documents) return;
    project.documents.forEach(doc => {
      const status = doc.status.value || doc.status;
      if (['Pending', 'Chunking', 'Analyzing'].includes(status)) {
        setupDocumentPolling(doc);
      }
    });
  }, [project, setupDocumentPolling]);

  // Dropzone File Drop Handler
  const onDrop = useCallback(async (acceptedFiles) => {
    if (acceptedFiles.length === 0) return;
    const token = localStorage.getItem("lexdocx_token");

    for (const file of acceptedFiles) {
      setUploadingFiles(prev => ({ ...prev, [file.name]: { progress: 20, status: "Converting..." } }));

      try {
        const markdown = await convertToMarkdown(file);
        const blob = new Blob([markdown], { type: "text/markdown" });
        const mdFile = new File([blob], file.name + ".md", { type: "text/markdown" });

        setUploadingFiles(prev => ({ ...prev, [file.name]: { progress: 50, status: "Uploading..." } }));

        const formData = new FormData();
        formData.append("file", mdFile);

        const response = await fetch(`${API_BASE}/diligence/projects/${projectId}/documents/upload`, {
          method: "POST",
          headers: { "Authorization": `Bearer ${token}` },
          body: formData
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.detail || "Upload failed");
        }

        await response.json();
        setUploadingFiles(prev => ({ ...prev, [file.name]: { progress: 100, status: "Analyzing..." } }));

        setTimeout(() => {
          setUploadingFiles(prev => {
            const copy = { ...prev };
            delete copy[file.name];
            return copy;
          });
          fetchProjectDetails(false);
        }, 800);

      } catch (err) {
        setUploadingFiles(prev => {
          const copy = { ...prev };
          delete copy[file.name];
          return copy;
        });
        showToast(`Upload failed for ${file.name}: ${err.message}`, 'error');
      }
    }
  }, [projectId, fetchProjectDetails]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
    },
    multiple: true
  });

  const getGroupedDocs = () => {
    const groups = { Pending: [], Analyzing: [], Complete: [], Failed: [] };
    if (!project || !project.documents) return groups;
    project.documents.forEach(doc => {
      const status = doc.status.value || doc.status;
      if (status === 'Pending') groups.Pending.push(doc);
      else if (status === 'Chunking' || status === 'Analyzing') groups.Analyzing.push(doc);
      else if (status === 'Complete') groups.Complete.push(doc);
      else if (status === 'Failed') groups.Failed.push(doc);
    });
    return groups;
  };

  const toggleRisk = (riskId) => {
    setExpandedRisks(prev => ({ ...prev, [riskId]: !prev[riskId] }));
  };

  const openForwardModal = (risk) => {
    setForwardRiskItem(risk);
    setRecipientEmails('');
    setAttorneyNote('');
    setForwardError('');
    setIsForwardModalOpen(true);
  };

  const handleForwardRisk = async (e) => {
    e.preventDefault();
    setForwardError('');

    if (!recipientEmails.trim()) {
      setForwardError("Recipient email list is required.");
      return;
    }

    const emails = recipientEmails.split(',').map(e => e.trim()).filter(e => e.length > 0);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmail = emails.find(email => !emailRegex.test(email));
    if (invalidEmail) {
      setForwardError(`"${invalidEmail}" is not a valid email address.`);
      return;
    }

    setForwarding(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/risks/${forwardRiskItem.id}/forward`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ recipient_emails: emails, note: attorneyNote })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to forward risk item.");
      }

      showToast("Risk item forwarded successfully.");
      setIsForwardModalOpen(false);
    } catch (err) {
      setForwardError(err.message);
    } finally {
      setForwarding(false);
    }
  };

  const getCategoryLabel = (cat) => {
    const labels = {
      ChangeOfControl: "Change Of Control",
      OnerousIndemnities: "Onerous Indemnities",
      RestrictiveCovenants: "Restrictive Covenants",
      NonCompete: "Non-Compete",
      RegulatoryEncumbrance: "Regulatory Encumbrance",
      Other: "Other"
    };
    return labels[cat] || cat;
  };

  const getScoreRingClass = (score) => {
    if (score === null || score === undefined) return "border-slate-800 text-slate-500 bg-slate-900/40";
    if (score >= 0 && score <= 3.9) return "border-green-500 text-green-400 bg-green-950/20";
    if (score >= 4 && score <= 6.9) return "border-amber-500 text-amber-400 bg-amber-950/20";
    return "border-red-500 text-red-400 bg-red-950/20";
  };

  const groupedDocs = getGroupedDocs();
  const readyDocCount = groupedDocs.Complete.length;

  // ─── Run Full Analysis ───

  const startScorecardPolling = () => {
    if (scorecardPollRef.current) clearInterval(scorecardPollRef.current);
    suitePollCountRef.current = 0;

    scorecardPollRef.current = setInterval(async () => {
      suitePollCountRef.current += 1;
      try {
        const data = await apiGet(`/diligence/${projectId}/scorecard`);
        setScorecard({ data, loading: false, error: null, loaded: true });
        setSuiteStatus('complete');
        clearInterval(scorecardPollRef.current);
        scorecardPollRef.current = null;
        showToast(`Analysis complete. Risk Score: ${Math.round(data.overall_risk_score)}/100`);
        setActiveTab('riskscore');
      } catch (err) {
        // Not ready yet — keep polling, up to ~10 minutes (120 * 5s)
        if (suitePollCountRef.current >= 120) {
          clearInterval(scorecardPollRef.current);
          scorecardPollRef.current = null;
          setSuiteStatus('timeout');
        }
      }
    }, 5000);
  };

  const handleRunFullAnalysis = async () => {
    if (readyDocCount === 0) return;
    setSuiteStatus('running');
    try {
      await fetch(`${API_BASE}/diligence/${projectId}/run-full-suite`, {
        method: "POST",
        headers: authHeaders()
      });
      startScorecardPolling();
    } catch (err) {
      showToast("Failed to start full analysis.", "error");
      setSuiteStatus('idle');
    }
  };

  // ─── Tab data loaders ───

  const loadCorporate = async (force = false) => {
    if (corporate.loaded && !force) return;
    setCorporate(prev => ({ ...prev, loading: true, error: null }));
    try {
      const data = await apiGet(`/diligence/${projectId}/corporate-profile`);
      setCorporate({ data, loading: false, error: null, loaded: true });
    } catch (err) {
      setCorporate({ data: null, loading: false, error: err.message, loaded: true });
    }
  };

  const loadRegulatory = async (force = false) => {
    if (regulatory.loaded && !force) return;
    setRegulatory(prev => ({ ...prev, loading: true, error: null }));
    try {
      const params = new URLSearchParams();
      Object.entries(regFilters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const qs = params.toString();
      const data = await apiGet(`/diligence/${projectId}/regulatory-alerts${qs ? `?${qs}` : ''}`);
      setRegulatory({ data, loading: false, error: null, loaded: true });
    } catch (err) {
      setRegulatory({ data: null, loading: false, error: err.message, loaded: true });
    }
  };

  const loadInsolvency = async (force = false) => {
    if (insolvency.loaded && !force) return;
    setInsolvency(prev => ({ ...prev, loading: true, error: null }));
    try {
      const data = await apiGet(`/diligence/${projectId}/insolvency`);
      setInsolvency({ data, loading: false, error: null, loaded: true });
    } catch (err) {
      setInsolvency({ data: null, loading: false, error: err.message, loaded: true });
    }
  };

  const loadFinancial = async (force = false) => {
    if (financial.loaded && !force) return;
    setFinancial(prev => ({ ...prev, loading: true, error: null }));
    try {
      const data = await apiGet(`/diligence/${projectId}/financial-risk`);
      setFinancial({ data, loading: false, error: null, loaded: true });
    } catch (err) {
      setFinancial({ data: null, loading: false, error: err.message, loaded: true });
    }
  };

  const loadScorecard = async (force = false) => {
    if (scorecard.loaded && !force) return;
    setScorecard(prev => ({ ...prev, loading: true, error: null }));
    try {
      const data = await apiGet(`/diligence/${projectId}/scorecard`);
      setScorecard({ data, loading: false, error: null, loaded: true });
    } catch (err) {
      setScorecard({ data: null, loading: false, error: err.message, loaded: true });
    }
  };

  const initChat = async () => {
    if (chatConversationId) return;
    setChatLoading(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/${projectId}/chat`, {
        method: "POST",
        headers: authHeaders()
      });
      if (!res.ok) throw new Error("Failed to start chat session.");
      const data = await res.json();
      setChatConversationId(data.conversation_id);
      await loadChatHistory(data.conversation_id, false);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setChatLoading(false);
    }
  };

  const loadChatHistory = async (convId, showLoader = true) => {
    if (showLoader) setChatLoading(true);
    try {
      const data = await apiGet(`/diligence/chat/${convId}/history`);
      setChatMessages(data.messages || []);
    } catch (err) {
      console.error(err);
    } finally {
      if (showLoader) setChatLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'corporate') loadCorporate();
    else if (activeTab === 'regulatory') loadRegulatory();
    else if (activeTab === 'insolvency') loadInsolvency();
    else if (activeTab === 'financials') loadFinancial();
    else if (activeTab === 'riskscore') loadScorecard();
    else if (activeTab === 'chat') initChat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, streamingContent]);

  const handleSendChat = (query) => {
    if (!query.trim() || chatStreaming || !chatConversationId) return;
    const tempUserMsg = {
      id: `temp-${Date.now()}`,
      role: 'User',
      content: query,
      sequence_number: chatMessages.length + 1,
      created_at: new Date().toISOString()
    };
    setChatMessages(prev => [...prev, tempUserMsg]);
    sendChatMessage(query);
    setChatInput('');
  };

  const SUGGESTED_QUERIES = [
    "Does this company have change of control clauses?",
    "Are there any avoidance transactions?",
    "What are the related party transactions?",
    "Are there pending regulatory actions against directors?",
    "What is the total debt and who are the creditors?",
    "Are there any going concern warnings?",
    "What are the key termination provisions?",
    "Identify all indemnity obligations",
  ];

  // ─── Render helpers per tab ───

  const renderRunAnalysisBanner = () => {
    if (suiteStatus === 'idle') return null;
    if (suiteStatus === 'running') {
      return (
        <div className="max-w-7xl mx-auto mb-4 bg-blue-950/30 border border-blue-900/50 text-blue-300 px-4 py-3 rounded-xl flex items-center gap-3 animate-pulse">
          <Loader2 size={16} className="animate-spin text-blue-400 shrink-0" />
          <span className="text-xs font-semibold">
            🔄 Full diligence suite running — Corporate, Regulatory, Financial, and Insolvency engines active...
          </span>
        </div>
      );
    }
    if (suiteStatus === 'complete') {
      return (
        <div className="max-w-7xl mx-auto mb-4 bg-green-950/30 border border-green-900/50 text-green-300 px-4 py-3 rounded-xl flex items-center gap-3">
          <CheckCircle size={16} className="text-green-400 shrink-0" />
          <span className="text-xs font-semibold">
            ✓ Analysis complete. Risk Score: {Math.round(scorecard.data?.overall_risk_score || 0)}/100
          </span>
        </div>
      );
    }
    if (suiteStatus === 'timeout') {
      return (
        <div className="max-w-7xl mx-auto mb-4 bg-amber-950/30 border border-amber-900/50 text-amber-300 px-4 py-3 rounded-xl flex items-center gap-3">
          <AlertTriangle size={16} className="text-amber-400 shrink-0" />
          <span className="text-xs font-semibold">
            Analysis is taking longer than expected. Check the Risk Score tab shortly, or retry.
          </span>
        </div>
      );
    }
    return null;
  };

  // ── Corporate tab ──
  const renderCorporateTab = () => {
    if (corporate.loading) {
      return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-blue-500" size={32} /></div>;
    }
    if (corporate.error || !corporate.data) {
      return (
        <div className="border border-slate-850 rounded-2xl py-24 text-center flex flex-col items-center bg-slate-900/10">
          <Building2 className="text-slate-700 mb-3" size={40} />
          <h3 className="text-base font-bold text-slate-350">No corporate profile yet</h3>
          <p className="text-slate-550 text-xs max-w-sm mt-2 mb-4">
            Run the full diligence suite to extract corporate structure data from the uploaded documents.
          </p>
          <button
            onClick={handleRunFullAnalysis}
            disabled={readyDocCount === 0 || suiteStatus === 'running'}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold py-2 px-4 rounded-lg text-xs flex items-center gap-1.5"
          >
            <Play size={12} /> Run Corporate Analysis
          </button>
        </div>
      );
    }
    const c = corporate.data;
    const totalPct = (c.shareholders || []).reduce((sum, s) => sum + (s.percentage || 0), 0);

    return (
      <div className="flex flex-col gap-6">
        {/* Identity card */}
        <div className="bg-slate-900/30 border border-slate-850 rounded-2xl p-5">
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <h2 className="text-xl font-bold text-slate-100">{c.company_name}</h2>
            {c.cin && <span className="bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[10px] px-2 py-0.5 rounded">CIN: {c.cin}</span>}
            {c.pan && <span className="bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[10px] px-2 py-0.5 rounded">PAN: {c.pan}</span>}
            {c.gstin && <span className="bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[10px] px-2 py-0.5 rounded">GSTIN: {c.gstin}</span>}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs text-slate-400">
            <div><span className="text-slate-550">Incorporated:</span> <span className="text-slate-250 font-semibold">{c.date_of_incorporation || 'N/A'}</span></div>
            <div><span className="text-slate-550">Type:</span> <span className="bg-blue-950/40 text-blue-400 border border-blue-900/40 px-1.5 py-0.5 rounded ml-1">{c.company_type || 'N/A'}</span></div>
            <div><span className="text-slate-550">Authorized Capital:</span> <span className="text-slate-250 font-semibold">{c.authorized_capital != null ? `₹${c.authorized_capital.toLocaleString('en-IN')}` : 'N/A'}</span></div>
            <div><span className="text-slate-550">Paid-up Capital:</span> <span className="text-slate-250 font-semibold">{c.paid_up_capital != null ? `₹${c.paid_up_capital.toLocaleString('en-IN')}` : 'N/A'}</span></div>
          </div>
          {c.registered_office && <p className="text-xs text-slate-450 mt-3">Registered Office: {c.registered_office}</p>}
        </div>

        {/* 3-column grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Directors */}
          <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Users size={13} /> Directors ({(c.directors || []).length})
            </h3>
            <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
              {(c.directors || []).map((d, i) => (
                <div key={i} className="flex items-center justify-between text-[11px] border-b border-slate-850/50 pb-1.5">
                  <div className="min-w-0">
                    <p className="text-slate-200 font-semibold truncate">{d.name}</p>
                    <p className="text-slate-550">{d.designation} {d.din ? `· DIN ${d.din}` : ''}</p>
                  </div>
                  <span className={`w-2 h-2 rounded-full shrink-0 ml-2 ${d.is_active ? 'bg-green-500' : 'bg-slate-600'}`} title={d.is_active ? 'Active' : 'Inactive'} />
                </div>
              ))}
              {(c.directors || []).length === 0 && <p className="text-slate-600 text-[10px] text-center py-4">No directors extracted.</p>}
            </div>
          </div>

          {/* Shareholders */}
          <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">Shareholders ({(c.shareholders || []).length})</h3>
            <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
              {(c.shareholders || []).map((s, i) => {
                const catColor = s.category === 'Promoter' ? 'bg-blue-950/40 text-blue-400 border-blue-900/40' : s.category === 'FII' ? 'bg-purple-950/40 text-purple-400 border-purple-900/40' : 'bg-slate-800 text-slate-350 border-slate-700';
                return (
                  <div key={i} className="text-[11px]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-slate-200 font-semibold truncate">{s.name}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${catColor}`}>{s.category}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-slate-900 rounded-full h-1.5 overflow-hidden">
                        <div className="bg-blue-500 h-1.5 rounded-full" style={{ width: `${Math.min(s.percentage || 0, 100)}%` }} />
                      </div>
                      <span className="text-slate-450 font-mono shrink-0">{s.percentage != null ? `${s.percentage}%` : 'N/A'}</span>
                    </div>
                  </div>
                );
              })}
              {(c.shareholders || []).length === 0 && <p className="text-slate-600 text-[10px] text-center py-4">No shareholders extracted.</p>}
              {(c.shareholders || []).length > 0 && (
                <div className={`flex justify-between text-[10px] font-bold pt-2 border-t border-slate-800 ${Math.abs(totalPct - 100) < 1 ? 'text-green-400' : 'text-amber-400'}`}>
                  <span>Total</span><span>{totalPct.toFixed(1)}%</span>
                </div>
              )}
            </div>
          </div>

          {/* Group structure */}
          <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <GitBranch size={13} /> Corporate Structure
            </h3>
            <div className="flex flex-col gap-3 text-[11px]">
              {(c.holding_companies || []).length > 0 && (
                <div>
                  <p className="text-slate-550 text-[9px] uppercase font-bold mb-1">Holding Companies</p>
                  {c.holding_companies.map((h, i) => (
                    <div key={i} className="bg-slate-950/40 border border-slate-850 rounded-lg p-2 mb-1">
                      <p className="text-slate-200 font-semibold">{h.name}</p>
                      <p className="text-slate-550">{h.percentage != null ? `${h.percentage}% holding` : ''} {h.cin ? `· ${h.cin}` : ''}</p>
                    </div>
                  ))}
                </div>
              )}
              <div className="bg-blue-950/20 border border-blue-900/40 rounded-lg p-2 text-center font-bold text-blue-300">
                {c.company_name}
              </div>
              {(c.subsidiaries || []).length > 0 && (
                <div>
                  <p className="text-slate-550 text-[9px] uppercase font-bold mb-1">Subsidiaries</p>
                  {c.subsidiaries.map((s, i) => (
                    <div key={i} className="bg-slate-950/40 border border-slate-850 rounded-lg p-2 mb-1">
                      <p className="text-slate-200 font-semibold">{s.name}</p>
                      <p className="text-slate-550">{s.holding_percentage != null ? `${s.holding_percentage}% held` : ''} {s.cin ? `· ${s.cin}` : ''}</p>
                    </div>
                  ))}
                </div>
              )}
              {(c.holding_companies || []).length === 0 && (c.subsidiaries || []).length === 0 && (
                <p className="text-slate-600 text-[10px] text-center py-4">No group structure detected.</p>
              )}
            </div>
          </div>
        </div>

        {/* Share allotment flags */}
        <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">Share Allotment Review</h3>
          {(() => {
            const flags = c.share_allotment_flags || [];
            const irregular = flags.filter(f => f.flag_type && f.flag_type !== 'Regular');
            return (
              <>
                {irregular.length > 0 && (
                  <div className="bg-red-950/30 border border-red-900/50 text-red-300 text-xs font-bold px-3 py-2 rounded-lg mb-3">
                    {irregular.length} irregularities detected
                  </div>
                )}
                {flags.length === 0 ? (
                  <p className="text-slate-600 text-[10px] text-center py-4">No allotment records extracted.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-[11px] text-left">
                      <thead className="text-slate-450 uppercase text-[9px] font-bold border-b border-slate-850">
                        <tr><th className="py-1.5 pr-3">Date</th><th className="py-1.5 pr-3">Allottee</th><th className="py-1.5 pr-3">Category</th><th className="py-1.5 pr-3">Shares</th><th className="py-1.5 pr-3">Consideration</th><th className="py-1.5 pr-3">Flag</th></tr>
                      </thead>
                      <tbody>
                        {flags.map((f) => {
                          const isFlagged = f.flag_type && f.flag_type !== 'Regular';
                          const isOpen = expandedAllotments[f.id];
                          return (
                            <React.Fragment key={f.id}>
                              <tr
                                onClick={() => setExpandedAllotments(prev => ({ ...prev, [f.id]: !prev[f.id] }))}
                                className={`cursor-pointer border-b border-slate-850/50 ${isFlagged ? 'bg-red-950/10' : ''} hover:bg-slate-900/30`}
                              >
                                <td className="py-1.5 pr-3 text-slate-350">{f.allotment_date || 'N/A'}</td>
                                <td className="py-1.5 pr-3 text-slate-200 font-semibold">{f.allottee_name}</td>
                                <td className="py-1.5 pr-3 text-slate-400">{f.allottee_category}</td>
                                <td className="py-1.5 pr-3 text-slate-400">{f.shares_allotted ?? 'N/A'}</td>
                                <td className="py-1.5 pr-3 text-slate-400">—</td>
                                <td className="py-1.5 pr-3"><FlagTypeChip flagType={f.flag_type} /></td>
                              </tr>
                              {isOpen && (
                                <tr className="bg-slate-950/40">
                                  <td colSpan={6} className="p-3 text-slate-400 text-[10px]">{f.flag_reason || 'No additional detail available.'}</td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>
    );
  };

  // ── Regulatory tab ──
  const renderRegulatoryTab = () => {
    if (regulatory.loading) {
      return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-blue-500" size={32} /></div>;
    }
    if (regulatory.error) {
      return (
        <div className="border border-slate-850 rounded-2xl py-24 text-center bg-slate-900/10">
          <Landmark className="text-slate-700 mx-auto mb-3" size={40} />
          <p className="text-slate-550 text-xs">{regulatory.error}</p>
        </div>
      );
    }
    const alerts = regulatory.data?.alerts || [];
    const summary = regulatory.data?.summary || {};
    const critical = alerts.filter(a => a.severity === 'Critical').length;
    const high = alerts.filter(a => a.severity === 'High').length;

    const entityRows = {};
    alerts.forEach(a => {
      if (!entityRows[a.entity_name]) entityRows[a.entity_name] = { type: a.entity_type, count: 0, critical: 0, high: 0, status: a.status };
      entityRows[a.entity_name].count += 1;
      if (a.severity === 'Critical') entityRows[a.entity_name].critical += 1;
      if (a.severity === 'High') entityRows[a.entity_name].high += 1;
    });

    return (
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-slate-900/20 border border-slate-850 rounded-xl">
          <StatBox label="Total Alerts" value={alerts.length} />
          <StatBox label="Critical" value={critical} colorClass="text-red-500" />
          <StatBox label="High" value={high} colorClass="text-orange-400" />
          <StatBox label="Risk Score" value={`${Math.round(summary.score || 0)}/100`} colorClass="text-blue-400" />
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { key: 'severity', label: 'Severity', options: ['Critical', 'High', 'Medium', 'Low'] },
            { key: 'alert_source', label: 'Source', options: ['MCA', 'SEBI', 'NCLT', 'NCLAT', 'RBI', 'CCI', 'HighCourt', 'SupremeCourt', 'IBBI', 'ED', 'IT', 'GST', 'ROC'] },
            { key: 'entity_type', label: 'Entity Type', options: ['Company', 'Director', 'Promoter', 'RelatedEntity'] },
            { key: 'status', label: 'Status', options: ['Active', 'Disposed', 'Appealed', 'Stayed', 'Closed'] },
          ].map(f => (
            <select
              key={f.key}
              value={regFilters[f.key]}
              onChange={(e) => setRegFilters(prev => ({ ...prev, [f.key]: e.target.value }))}
              className="bg-slate-900 border border-slate-850 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-350"
            >
              <option value="">{f.label}: All</option>
              {f.options.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          ))}
          <button onClick={() => loadRegulatory(true)} className="bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold px-3 py-1.5 rounded-lg flex items-center gap-1">
            <RefreshCw size={11} /> Apply
          </button>
        </div>

        <div className="flex flex-col gap-3">
          {alerts.length === 0 ? (
            <div className="border border-slate-850 rounded-2xl py-16 text-center bg-slate-900/10">
              <p className="text-slate-550 text-xs">No regulatory alerts match the current filters.</p>
            </div>
          ) : alerts.map(a => {
            const borderMap = { Critical: 'border-l-red-600 bg-red-950/10', High: 'border-l-orange-500 bg-orange-950/10', Medium: 'border-l-amber-400 bg-amber-950/10', Low: 'border-l-slate-500 bg-slate-900/20' };
            return (
              <div key={a.id} className={`border border-slate-850 border-l-4 rounded-xl p-4 ${borderMap[a.severity] || borderMap.Low}`}>
                <div className="flex items-center gap-2 mb-2">
                  <SeverityBadge severity={a.severity} />
                  <SourceBadge source={a.alert_source} />
                  <span className="text-[10px] text-slate-450 font-semibold">{a.entity_type}</span>
                </div>
                <h4 className="text-sm font-bold text-slate-100 mb-2">{a.alert_type.replace(/([A-Z])/g, ' $1').trim()}</h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-400 mb-2">
                  <span>Entity: <span className="text-slate-200 font-semibold">{a.entity_name}</span></span>
                  <span>Status: <span className="text-slate-200 font-semibold">{a.status}</span></span>
                  {a.case_number && <span>Case No: <span className="text-slate-200 font-semibold">{a.case_number}</span></span>}
                  {a.order_date && <span>Date: <span className="text-slate-200 font-semibold">{a.order_date}</span></span>}
                </div>
                <p className="text-xs text-slate-350 leading-relaxed mb-2">{a.description}</p>
                <div className="flex items-center justify-between">
                  {a.penalty_amount != null && <span className="text-xs font-bold text-red-400">Penalty: ₹{a.penalty_amount.toLocaleString('en-IN')}</span>}
                  {a.source_url ? (
                    <a href={a.source_url} target="_blank" rel="noreferrer" className="ml-auto text-[10px] font-bold text-blue-400 hover:text-blue-300">Verify →</a>
                  ) : (
                    <span className="ml-auto text-[9px] text-slate-550">
                      Search: <a className="text-blue-400 hover:underline" href="https://www.mca.gov.in" target="_blank" rel="noreferrer">MCA Portal</a> · <a className="text-blue-400 hover:underline" href="https://www.sebi.gov.in/enforcement/orders.html" target="_blank" rel="noreferrer">SEBI Orders</a> · <a className="text-blue-400 hover:underline" href="https://nclt.gov.in" target="_blank" rel="noreferrer">NCLT Causelists</a>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {Object.keys(entityRows).length > 0 && (
          <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">Entity Summary</h3>
            <table className="min-w-full text-[11px] text-left">
              <thead className="text-slate-450 uppercase text-[9px] font-bold border-b border-slate-850">
                <tr><th className="py-1.5 pr-3">Entity</th><th className="py-1.5 pr-3">Type</th><th className="py-1.5 pr-3">Alerts</th><th className="py-1.5 pr-3">Critical</th><th className="py-1.5 pr-3">High</th><th className="py-1.5 pr-3">Status</th></tr>
              </thead>
              <tbody>
                {Object.entries(entityRows).map(([name, row]) => (
                  <tr key={name} className="border-b border-slate-850/50">
                    <td className="py-1.5 pr-3 text-slate-200 font-semibold">{name}</td>
                    <td className="py-1.5 pr-3 text-slate-400">{row.type}</td>
                    <td className="py-1.5 pr-3 text-slate-400">{row.count}</td>
                    <td className="py-1.5 pr-3 text-red-400 font-bold">{row.critical}</td>
                    <td className="py-1.5 pr-3 text-orange-400 font-bold">{row.high}</td>
                    <td className="py-1.5 pr-3 text-slate-400">{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  // ── Insolvency tab ──
  const renderInsolvencyTab = () => {
    if (insolvency.loading) {
      return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-blue-500" size={32} /></div>;
    }
    if (insolvency.error || !insolvency.data) {
      return (
        <div className="border border-slate-850 rounded-2xl py-16 text-center bg-slate-900/10 flex flex-col items-center px-6">
          <Scale className="text-slate-700 mb-3" size={40} />
          <p className="text-slate-350 text-sm font-bold mb-1">No CIRP-related documents detected.</p>
          <p className="text-slate-550 text-xs max-w-md">Upload NCLT orders, resolution professional reports, or claims matrices to enable insolvency analysis.</p>
        </div>
      );
    }
    const { analysis, avoidance_transactions } = insolvency.data;
    const shortfall = (analysis.total_liabilities || 0) - (analysis.total_assets || 0);
    const typeColorMap = { Preferential: 'border-l-red-600', Undervalued: 'border-l-orange-500', Fraudulent: 'border-l-red-800', Extortionate: 'border-l-amber-500' };

    return (
      <div className="flex flex-col gap-5">
        <div className="bg-slate-900/30 border border-slate-850 rounded-2xl p-5">
          <h2 className="text-lg font-bold text-slate-100 mb-3">{analysis.corporate_debtor_name}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs text-slate-400">
            <div><span className="text-slate-550">CIRP Date:</span> <span className="text-slate-200 font-semibold">{analysis.cirp_commencement_date || 'N/A'}</span></div>
            <div><span className="text-slate-550">NCLT Bench:</span> <span className="text-slate-200 font-semibold">{analysis.nclt_bench || 'N/A'}</span></div>
            <div><span className="text-slate-550">CP Number:</span> <span className="text-slate-200 font-semibold">{analysis.cp_number || 'N/A'}</span></div>
            <div><span className="text-slate-550">Plan Status:</span> <span className="bg-blue-950/40 text-blue-400 border border-blue-900/40 px-1.5 py-0.5 rounded">{analysis.resolution_plan_status || 'N/A'}</span></div>
            <div><span className="text-slate-550">Resolution Professional:</span> <span className="text-slate-200 font-semibold">{analysis.resolution_professional || 'N/A'}</span></div>
            <div><span className="text-slate-550">RP Reg No:</span> <span className="text-slate-200 font-semibold">{analysis.rp_registration_number || 'N/A'}</span></div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[
            { title: 'Financial Creditors', list: analysis.financial_creditors, cols: ['name', 'claim_amount', 'security_interest', 'debt_default_date'] },
            { title: 'Operational Creditors', list: analysis.operational_creditors, cols: ['name', 'claim_amount'] },
            { title: 'Related Party Creditors', list: analysis.related_party_creditors, cols: ['name', 'claim_amount', 'relationship'], warn: true },
          ].map((block, idx) => (
            <div key={idx} className={`bg-slate-900/20 border rounded-xl p-4 ${block.warn ? 'border-amber-900/50' : 'border-slate-850'}`}>
              <h3 className={`text-xs font-bold uppercase tracking-wider mb-2 ${block.warn ? 'text-amber-400' : 'text-slate-300'}`}>{block.title}</h3>
              {block.warn && <p className="text-[9px] text-amber-500 mb-2">Related party claims subject to S.29A scrutiny</p>}
              <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto text-[11px]">
                {(block.list || []).length === 0 && <p className="text-slate-600 text-[10px] py-3 text-center">None recorded.</p>}
                {(block.list || []).map((row, i) => (
                  <div key={i} className="border-b border-slate-850/50 pb-1.5">
                    <p className="text-slate-200 font-semibold truncate">{row.name}</p>
                    <p className="text-slate-450">₹{(row.claim_amount || 0).toLocaleString('en-IN')} {row.relationship ? `· ${row.relationship}` : ''} {row.security_interest ? `· ${row.security_interest}` : ''}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-4 bg-slate-900/20 border border-slate-850 rounded-xl">
          <StatBox label="Total Admitted" value={`₹${(analysis.total_claims_admitted || 0).toLocaleString('en-IN')}`} />
          <StatBox label="Total Assets" value={`₹${(analysis.total_assets || 0).toLocaleString('en-IN')}`} />
          <StatBox label="Shortfall" value={`₹${shortfall.toLocaleString('en-IN')}`} colorClass={shortfall > 0 ? 'text-red-500' : 'text-green-400'} />
        </div>

        <div>
          <h3 className="text-sm font-bold text-slate-200 mb-1">Avoidance Transaction Analysis</h3>
          <p className="text-[10px] text-slate-550 mb-3">Transactions flagged for potential challenge under IBC 2016</p>
          <div className="flex flex-col gap-3">
            {(avoidance_transactions || []).length === 0 && (
              <p className="text-slate-600 text-xs text-center py-8 border border-dashed border-slate-850 rounded-xl">No avoidance transactions flagged.</p>
            )}
            {(avoidance_transactions || []).map(t => (
              <div key={t.id} className={`border border-slate-850 border-l-4 rounded-xl p-4 bg-slate-900/20 ${typeColorMap[t.transaction_type] || 'border-l-slate-600'}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-100 uppercase">⚠ Potential {t.transaction_type} Transaction</span>
                  <SeverityBadge severity={t.risk_level} />
                </div>
                <p className="text-[10px] text-slate-450 mb-2">IBC Section: {t.ibc_section.replace('Section', '')}</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-400 mb-2">
                  <span>Payment: <span className="text-slate-200 font-semibold">₹{t.amount.toLocaleString('en-IN')}</span></span>
                  <span>Recipient: <span className="text-slate-200 font-semibold">{t.counterparty_name} ({t.counterparty_relationship})</span></span>
                  <span>Date: <span className="text-slate-200 font-semibold">{t.transaction_date}</span></span>
                  <span>Days before CIRP: <span className="text-slate-200 font-semibold">{t.days_before_cirp ?? 'N/A'}</span></span>
                  <span>Within Window: <span className={t.within_lookback_window ? 'text-red-400 font-bold' : 'text-slate-400'}>{t.within_lookback_window ? '✓ YES' : 'No'}</span></span>
                </div>
                <p className="text-[10px] text-slate-550 uppercase font-bold mt-2">Legal Basis</p>
                <p className="text-xs text-slate-350 leading-relaxed">{t.legal_basis}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // ── Financials tab ──
  const renderFinancialsTab = () => {
    if (financial.loading) {
      return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-blue-500" size={32} /></div>;
    }
    if (financial.error || !financial.data) {
      return (
        <div className="border border-slate-850 rounded-2xl py-24 text-center bg-slate-900/10">
          <TrendingUp className="text-slate-700 mx-auto mb-3" size={40} />
          <p className="text-slate-550 text-xs">No financial risk profile extracted yet. Run the full suite first.</p>
        </div>
      );
    }
    const f = financial.data;
    const years = (f.revenue_data || []).map(r => r.year).sort();
    const revenueByYear = years.map(y => (f.revenue_data.find(r => r.year === y) || {}).amount || 0);
    const ebitdaMarginByYear = years.map(y => (f.ebitda_data.find(r => r.year === y) || {}).margin_pct || 0);
    const debtByYear = years.map(y => (f.total_debt.find(r => r.year === y) || {}).amount || 0);
    const patByYear = years.map(y => (f.pat_data.find(r => r.year === y) || {}).amount || 0);

    return (
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-slate-900/20 border border-slate-850 rounded-xl">
          <StatBox label="Debt / Equity" value={f.debt_to_equity != null ? f.debt_to_equity.toFixed(2) : 'N/A'} colorClass={ratioColor(f.debt_to_equity, [1, 2])} />
          <StatBox label="Current Ratio" value={f.current_ratio != null ? f.current_ratio.toFixed(2) : 'N/A'} colorClass={ratioColor(f.current_ratio, [1, 1.5], true)} />
          <StatBox label="Revenue CAGR" value={f.revenue_cagr != null ? `${(f.revenue_cagr * 100).toFixed(1)}%` : 'N/A'} colorClass={f.revenue_cagr > 0.10 ? 'text-green-400' : f.revenue_cagr >= 0 ? 'text-amber-400' : 'text-red-400'} />
          <StatBox label="EBITDA Margin" value={f.ebitda_margin_avg != null ? `${f.ebitda_margin_avg.toFixed(1)}%` : 'N/A'} />
        </div>

        {years.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Revenue &amp; EBITDA Trend</h3>
              <ComposedRevenueChart years={years} revenue={revenueByYear} ebitdaMargin={ebitdaMarginByYear} />
            </div>
            <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Debt Trajectory</h3>
              <DebtAreaChart years={years} debt={debtByYear} />
            </div>
            <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Profitability</h3>
              <ProfitabilityBarChart years={years} revenue={revenueByYear} pat={patByYear} />
            </div>
          </div>
        ) : (
          <p className="text-slate-600 text-xs text-center py-6 border border-dashed border-slate-850 rounded-xl">No multi-year financial data extracted.</p>
        )}

        <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">Related Party Transactions</h3>
          {(f.related_party_transactions || []).length === 0 ? (
            <p className="text-slate-600 text-[10px] text-center py-4">None recorded.</p>
          ) : (
            <table className="min-w-full text-[11px] text-left">
              <thead className="text-slate-450 uppercase text-[9px] font-bold border-b border-slate-850">
                <tr><th className="py-1.5 pr-3">Party</th><th className="py-1.5 pr-3">Relationship</th><th className="py-1.5 pr-3">Type</th><th className="py-1.5 pr-3">Amount</th><th className="py-1.5 pr-3">Year</th></tr>
              </thead>
              <tbody>
                {f.related_party_transactions.map((rpt, i) => {
                  const yrRev = revenueByYear[years.indexOf(rpt.year)] || 0;
                  const isHigh = yrRev > 0 && (rpt.amount / yrRev) > 0.2;
                  return (
                    <tr key={i} className={`border-b border-slate-850/50 ${isHigh ? 'bg-amber-950/10' : ''}`}>
                      <td className="py-1.5 pr-3 text-slate-200 font-semibold">{rpt.party_name}</td>
                      <td className="py-1.5 pr-3 text-slate-400">{rpt.relationship}</td>
                      <td className="py-1.5 pr-3 text-slate-400">{rpt.transaction_type}</td>
                      <td className="py-1.5 pr-3 text-slate-400">₹{(rpt.amount || 0).toLocaleString('en-IN')}</td>
                      <td className="py-1.5 pr-3 text-slate-400">{rpt.year}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div>
          <h3 className="text-sm font-bold text-slate-200 mb-3">Financial Red Flags Detected</h3>
          <div className="flex flex-col gap-3">
            {(f.red_flags || []).length === 0 && <p className="text-slate-600 text-xs text-center py-8 border border-dashed border-slate-850 rounded-xl">No red flags detected.</p>}
            {(f.red_flags || []).map((flag, i) => {
              const dotMap = { Critical: '🔴', High: '🟠', Medium: '🟡', Low: '⚪' };
              return (
                <div key={i} className="border border-slate-850 rounded-xl p-4 bg-slate-900/20">
                  <p className="text-sm font-bold text-slate-100 mb-2">{dotMap[flag.severity] || '⚪'} {flag.flag_type.replace(/([A-Z])/g, ' $1').trim()}</p>
                  <p className="text-xs text-slate-350 leading-relaxed mb-2">{flag.description}</p>
                  <div className="flex items-center gap-3 text-[10px] text-slate-450">
                    <SeverityBadge severity={flag.severity} />
                    {flag.year_identified && <span>Year: FY {flag.year_identified}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // ── Risk Score tab ──
  const renderRiskScoreTab = () => {
    if (scorecard.loading) {
      return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-blue-500" size={32} /></div>;
    }
    if (scorecard.error || !scorecard.data) {
      return (
        <div className="border border-slate-850 rounded-2xl py-24 text-center bg-slate-900/10">
          <Gauge className="text-slate-700 mx-auto mb-3" size={40} />
          <p className="text-slate-550 text-xs">No scorecard computed yet. Run the full suite first.</p>
        </div>
      );
    }
    const s = scorecard.data;
    const overall = Math.round(s.overall_risk_score);

    const components = [
      { label: 'Contract Risk', value: s.contract_risk_score, weight: 30 },
      { label: 'Regulatory Risk', value: s.regulatory_risk_score, weight: 25 },
      { label: 'Financial Risk', value: s.financial_risk_score, weight: 25 },
      { label: 'Corporate Risk', value: s.corporate_risk_score, weight: 20 },
    ];

    const expectedDocs = [
      { label: 'MOA/AOA', key: 'moa_aoa' },
      { label: 'Financial Statements', key: 'financials' },
      { label: 'Board Resolutions', key: 'board_resolutions' },
      { label: 'Register of Members', key: 'register_of_members' },
      { label: 'Auditor Report', key: 'auditor_report' },
      { label: 'Litigation Documents', key: 'litigation' },
    ];

    return (
      <div className="flex flex-col gap-6">
        <div className="bg-slate-900/30 border border-slate-850 rounded-2xl p-8 flex flex-col items-center text-center">
          <p className="text-[10px] uppercase font-bold text-slate-450 tracking-widest mb-1">Target Company</p>
          <p className="text-sm font-bold text-slate-200 mb-4">{project?.title}</p>
          <p className="text-[10px] uppercase font-bold text-slate-450 tracking-widest mb-1">Risk Score</p>
          <p className="text-5xl font-black text-slate-100 mb-3">{overall} <span className="text-lg text-slate-500">/ 100</span></p>
          <div className="w-full max-w-sm bg-slate-900 rounded-full h-3 overflow-hidden mb-4">
            <div className={`h-3 rounded-full ${scoreBarColor(overall)}`} style={{ width: `${overall}%` }} />
          </div>
          <RiskClassBadge classification={s.risk_classification} />
          <p className="text-[10px] text-slate-550 mt-4">Confidence: {Math.round(s.overall_confidence)}% &nbsp;·&nbsp; Data: {Math.round(s.data_completeness)}% complete</p>
        </div>

        <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4 flex flex-col gap-3">
          {components.map(c => (
            <button key={c.label} onClick={() => setActiveTab(c.label.includes('Contract') ? 'documents' : c.label.includes('Regulatory') ? 'regulatory' : c.label.includes('Financial') ? 'financials' : 'corporate')} className="text-left bg-transparent border-none p-0 cursor-pointer">
              <div className="flex justify-between text-[11px] text-slate-350 mb-1">
                <span className="font-semibold">{c.label}</span>
                <span>{Math.round(c.value)}/100 &nbsp;·&nbsp; Weight: {c.weight}%</span>
              </div>
              <div className="w-full bg-slate-900 rounded-full h-2.5 overflow-hidden">
                <div className={`h-2.5 rounded-full ${scoreBarColor(c.value)}`} style={{ width: `${Math.min(c.value, 100)}%` }} />
              </div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-4 bg-slate-900/20 border border-slate-850 rounded-xl">
          <StatBox label="Legal Impact" value={`${Math.round(s.legal_impact_score)}/100`} />
          <StatBox label="Financial Impact" value={`${Math.round(s.financial_impact_score)}/100`} />
          <StatBox label="Operational Impact" value={`${Math.round(s.operational_impact_score)}/100`} />
        </div>

        <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">Findings Summary</h3>
          <table className="min-w-full text-[11px] text-left">
            <thead className="text-slate-450 uppercase text-[9px] font-bold border-b border-slate-850">
              <tr><th className="py-1.5 pr-3">Severity</th><th className="py-1.5 pr-3">Count</th></tr>
            </thead>
            <tbody>
              {[['Critical', s.critical_count, 'text-red-400'], ['High', s.high_count, 'text-orange-400'], ['Medium', s.medium_count, 'text-amber-400'], ['Low', s.low_count, 'text-slate-350']].map(([label, count, cls]) => (
                <tr key={label} className="border-b border-slate-850/50">
                  <td className={`py-1.5 pr-3 font-bold ${cls}`}>{label}</td>
                  <td className="py-1.5 pr-3 text-slate-300">{count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-slate-900/20 border border-slate-850 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">Data Completeness</h3>
          <p className="text-[10px] text-slate-550 mb-3">Analysis confidence is based on document coverage:</p>
          <div className="grid grid-cols-2 gap-2">
            {expectedDocs.map((d, i) => {
              const detected = i < Math.round((s.data_completeness / 100) * expectedDocs.length);
              return (
                <div key={d.key} className={`flex items-center gap-1.5 text-[11px] ${detected ? 'text-slate-200' : 'text-slate-550'}`}>
                  {detected ? <CheckCircle size={12} className="text-green-500 shrink-0" /> : <X size={12} className="text-slate-600 shrink-0" />}
                  <span>{d.label}{!detected && ' — not detected'}</span>
                  {!detected && <span className="text-[9px] text-slate-650 ml-1">(Upload to improve accuracy)</span>}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-850 pt-4">
          <span className="text-[10px] text-slate-550">Computed at: {new Date(s.computed_at).toLocaleString()}</span>
          <button
            onClick={async () => {
              try {
                const token = localStorage.getItem("lexdocx_token");
                const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/report/generate`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
                  body: JSON.stringify({ report_type: "Full" })
                });
                if (!res.ok) throw new Error("Report generation failed.");
                showToast("Risk report generated. Check the Report section for the download link.");
              } catch (err) {
                showToast(err.message, "error");
              }
            }}
            className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 px-4 rounded-lg text-xs flex items-center gap-1.5"
          >
            <Download size={12} /> Download Risk Report
          </button>
        </div>
      </div>
    );
  };

  // ── Chat tab ──
  const renderChatTab = () => {
    const docCount = (project?.documents || []).length;

    return (
      <div className="flex gap-5 h-[calc(100vh-260px)] min-h-[500px]">
        {/* LEFT 70% */}
        <div className="flex-[7] flex flex-col bg-slate-900/20 border border-slate-850 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-850 flex items-center justify-between shrink-0">
            <div>
              <h3 className="text-sm font-bold text-slate-100">Ask the Documents</h3>
              <p className="text-[10px] text-slate-550">{docCount} documents indexed · RAG active</p>
            </div>
          </div>

          <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
            {chatMessages.length === 0 && !chatStreaming ? (
              <div className="flex flex-col items-center justify-center h-full gap-4">
                <MessageSquare className="text-slate-700" size={36} />
                <p className="text-xs text-slate-550">Ask a question or pick a suggestion:</p>
                <div className="flex flex-wrap gap-2 justify-center max-w-lg">
                  {SUGGESTED_QUERIES.map((q, i) => (
                    <button key={i} onClick={() => handleSendChat(q)} className="bg-slate-900 hover:bg-slate-850 border border-slate-800 text-slate-300 text-[10px] px-3 py-1.5 rounded-full transition">
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {chatMessages.map((m) => {
                  const isUser = m.role === 'User';
                  return (
                    <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} w-full`}>
                      <div className={`max-w-[85%] p-3.5 rounded-xl border text-xs leading-relaxed ${isUser ? 'bg-blue-600/90 text-white border-blue-600 rounded-tr-none' : 'bg-slate-950/40 border-slate-850 text-slate-200 rounded-tl-none'}`}>
                        {isUser ? (
                          <p className="whitespace-pre-wrap">{m.content}</p>
                        ) : (
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                        )}
                      </div>
                      <span className="text-[9px] text-slate-600 mt-1">{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  );
                })}
                {chatStreaming && (
                  <div className="flex flex-col items-start w-full">
                    <div className="max-w-[85%] p-3.5 rounded-xl border bg-slate-950/40 border-slate-850 text-slate-200 rounded-tl-none text-xs leading-relaxed">
                      {streamingContent ? (
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamingContent}</ReactMarkdown>
                      ) : (
                        <span className="flex items-center gap-1.5 text-slate-450">
                          <Loader2 size={11} className="animate-spin" /> Searching {docCount} documents...
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="border-t border-slate-850 p-4 shrink-0">
            <div className="bg-slate-900 border border-slate-850 rounded-xl p-2.5 flex items-end gap-2">
              <textarea
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendChat(chatInput); } }}
                disabled={chatStreaming || !chatConversationId}
                placeholder="Ask anything about the uploaded documents..."
                rows={1}
                className="flex-1 bg-transparent text-slate-100 text-xs placeholder-slate-600 focus:outline-none resize-none max-h-[100px]"
              />
              <button
                onClick={() => handleSendChat(chatInput)}
                disabled={!chatInput.trim() || chatStreaming || !chatConversationId}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white p-2 rounded-lg shrink-0"
              >
                <Send size={13} />
              </button>
            </div>
            <p className="text-[9px] text-slate-600 mt-2">AI answers are grounded in uploaded documents only. Always verify cited clauses before reliance.</p>
          </div>
        </div>

        {/* RIGHT 30% — Sources */}
        <div className="flex-[3] flex flex-col bg-slate-900/20 border border-slate-850 rounded-2xl overflow-hidden">
          <div className="px-4 py-4 border-b border-slate-850 shrink-0">
            <h3 className="text-xs font-bold text-slate-200">Retrieved Sources</h3>
            <p className="text-[9px] text-slate-550">Documents searched for last query</p>
          </div>
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
            {chatSources.length === 0 ? (
              <p className="text-slate-600 text-[10px] text-center py-8">No sources retrieved yet.</p>
            ) : chatSources.slice().sort((a, b) => b.relevance_score - a.relevance_score).map((src, i) => (
              <div key={i} className="bg-blue-950/20 border border-blue-900/30 rounded-lg p-2.5 text-[10px]">
                <p className="font-bold text-slate-200 truncate">{src.document_filename}</p>
                <span className="inline-block bg-slate-800 text-slate-350 text-[8px] px-1.5 py-0.5 rounded mt-1">Page {src.page_number ?? 'N/A'}</span>
                <div className="w-full bg-slate-900 rounded-full h-1 mt-1.5 overflow-hidden">
                  <div className="bg-green-500 h-1 rounded-full" style={{ width: `${Math.min((src.relevance_score || 0) * 20, 100)}%` }} />
                </div>
                <p className="text-slate-450 italic mt-1.5 leading-relaxed">{(src.excerpt || '').slice(0, 150)}...</p>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-850 p-3 shrink-0 max-h-40 overflow-y-auto">
            <p className="text-[9px] font-bold text-slate-450 uppercase mb-2">Document Index</p>
            {(project?.documents || []).map(d => (
              <div key={d.id} className="text-[9px] text-slate-500 flex justify-between py-0.5">
                <span className="truncate pr-2">{d.filename}</span>
                <span className={d.status === 'Complete' || (d.status?.value === 'Complete') ? 'text-green-500' : 'text-slate-600'}>
                  {d.status === 'Complete' || (d.status?.value === 'Complete') ? 'Ready ✓' : d.status?.value || d.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#070b13] text-[#e2e8f0] p-6 md:p-10 font-sans">

      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] border p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-pulse ${
          toast.type === 'success' ? 'bg-green-950/90 border-green-700 text-green-200' : 'bg-red-950/90 border-red-700 text-red-200'
        }`}>
          {toast.type === 'success' ? <CheckCircle className="text-green-400" size={18} /> : <AlertTriangle className="text-red-400" size={18} />}
          <span className="font-semibold text-xs">{toast.message}</span>
        </div>
      )}

      {/* Header Breadcrumbs */}
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-800 pb-6 mb-6">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
            <Link to="/due-diligence" className="hover:text-white transition flex items-center gap-1">
              <ArrowLeft size={12} /> Diligence Projects
            </Link>
            <span>/</span>
            <span className="text-slate-350 truncate max-w-xs">{project ? project.title : 'Loading Project...'}</span>
          </div>
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight">
            {project ? project.title : 'Loading Project...'}
          </h1>
          <p className="text-slate-450 text-xs mt-1">
            Linked Case Matter ID: <span className="font-mono text-slate-300">{project ? project.matter_id : '...'}</span>
          </p>
        </div>

        <button
          onClick={handleRunFullAnalysis}
          disabled={readyDocCount === 0 || suiteStatus === 'running'}
          className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-blue-900/30 shrink-0"
          title={readyDocCount === 0 ? "Upload and complete at least one document first" : "Run the full corporate/regulatory/financial/insolvency suite"}
        >
          {suiteStatus === 'running' ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
          Run Full Analysis
        </button>
      </div>

      {renderRunAnalysisBanner()}

      {error && (
        <div className="max-w-7xl mx-auto bg-red-950/40 border border-red-900 text-red-300 p-4 rounded-xl mb-6 flex items-center gap-3">
          <AlertTriangle className="text-red-400 font-bold shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loadingProject ? (
        <div className="flex justify-center items-center py-36">
          <Loader2 className="text-blue-500 animate-spin" size={44} />
        </div>
      ) : (
        <div className="max-w-7xl mx-auto">

          {/* Tab bar */}
          <div className="flex items-center gap-1 border-b border-slate-850 mb-6 overflow-x-auto">
            {TABS.map(t => {
              const Icon = t.icon;
              const isActive = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`flex items-center gap-1.5 px-4 py-3 text-xs font-bold whitespace-nowrap border-b-2 transition ${
                    isActive ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-500 hover:text-slate-300'
                  }`}
                >
                  <Icon size={13} /> {t.label}
                </button>
              );
            })}
          </div>

          {activeTab === 'documents' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

              {/* LEFT PANEL — Document Queue */}
              <div className="lg:col-span-4 bg-slate-900/20 border border-slate-850 rounded-2xl p-5 backdrop-blur-xl flex flex-col gap-6">

                <div>
                  <h2 className="text-sm font-bold text-slate-200 flex items-center gap-1.5 mb-2 uppercase tracking-wider">
                    <Upload className="text-blue-400" size={16} />
                    Document Uploader
                  </h2>
                  <div
                    {...getRootProps()}
                    className={`border border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                      isDragActive ? 'border-blue-500 bg-blue-950/20 text-blue-200' : 'border-slate-800 hover:border-slate-700 hover:bg-slate-800/10 text-slate-400'
                    }`}
                  >
                    <input {...getInputProps()} />
                    <FileText size={24} className="text-slate-600 mb-2" />
                    <p className="font-bold text-xs text-slate-350">
                      {isDragActive ? "Drop files here..." : "Drag & drop files, or browse"}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1">PDF or DOCX documents up to 50MB</p>
                  </div>
                </div>

                {Object.keys(uploadingFiles).length > 0 && (
                  <div className="flex flex-col gap-2">
                    <h3 className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Uploading</h3>
                    {Object.entries(uploadingFiles).map(([filename, fileState]) => {
                      const progressVal = fileState.progress || 0;
                      const statusText = fileState.status || `${progressVal}%`;
                      return (
                        <div key={filename} className="bg-slate-950/40 border border-slate-900 p-3 rounded-lg flex flex-col gap-1.5">
                          <div className="flex justify-between items-center text-[10px] font-semibold text-slate-400">
                            <span className="truncate pr-4">{filename}</span>
                            <span className="text-blue-400 shrink-0 font-bold">{statusText}</span>
                          </div>
                          <div className="w-full bg-slate-900 rounded-full h-1.5 overflow-hidden">
                            <div className="bg-blue-600 h-1.5 rounded-full transition-all duration-150" style={{ width: `${progressVal}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-col gap-4">
                  <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider">Document Queue</h2>

                  {project.documents && project.documents.length > 0 ? (
                    <div className="flex flex-col gap-4">
                      {['Pending', 'Analyzing', 'Complete', 'Failed'].map(group => {
                        const docs = groupedDocs[group];
                        if (docs.length === 0) return null;

                        return (
                          <div key={group} className="flex flex-col gap-2">
                            <div className="flex items-center justify-between border-b border-slate-850 pb-1.5">
                              <span className={`text-[10px] uppercase font-bold tracking-wider ${
                                group === 'Complete' ? 'text-green-400' : group === 'Analyzing' ? 'text-amber-400 animate-pulse' : group === 'Failed' ? 'text-red-400' : 'text-slate-450'
                              }`}>
                                {group} ({docs.length})
                              </span>
                            </div>

                            <div className="flex flex-col gap-2">
                              {docs.map(doc => {
                                const isSelected = selectedDocId === doc.id;
                                const status = doc.status.value || doc.status;
                                return (
                                  <div
                                    key={doc.id}
                                    onClick={() => status === 'Complete' && fetchDocRisks(doc.id)}
                                    className={`border p-3 rounded-xl transition flex flex-col gap-1.5 relative ${
                                      status !== 'Complete' ? 'cursor-not-allowed border-slate-900 bg-slate-950/20' :
                                      isSelected ? 'border-blue-500 bg-blue-950/10' : 'border-slate-850 hover:border-slate-700 bg-slate-900/10 cursor-pointer'
                                    }`}
                                  >
                                    <div className="flex justify-between items-start gap-2">
                                      <span className={`text-xs font-bold truncate ${isSelected ? 'text-blue-400' : 'text-slate-200'}`}>
                                        {doc.filename}
                                      </span>
                                      {status === 'Complete' && doc.aggregate_risk_score !== null && (
                                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                          doc.aggregate_risk_score >= 7 ? 'bg-red-950/40 text-red-400 border border-red-900/30' :
                                          doc.aggregate_risk_score >= 4 ? 'bg-amber-950/40 text-amber-400 border border-amber-900/30' :
                                          'bg-green-950/40 text-green-400 border border-green-900/30'
                                        }`}>
                                          Risk: {doc.aggregate_risk_score.toFixed(1)}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                                      <span>{(doc.file_size_kb / 1024).toFixed(2)} MB</span>

                                      {status === 'Pending' && <span className="text-slate-450 font-semibold">Pending</span>}
                                      {status === 'Chunking' && (
                                        <span className="flex items-center gap-1 text-amber-500 font-semibold">
                                          <Loader2 size={10} className="animate-spin" /> Chunking...
                                        </span>
                                      )}
                                      {status === 'Analyzing' && (
                                        <span className="flex items-center gap-1 text-amber-500 font-semibold animate-pulse">
                                          <Loader2 size={10} className="animate-spin" /> Analyzing ({doc.chunks_processed || 0}/{doc.total_chunks || 0} chunks)
                                        </span>
                                      )}
                                      {status === 'Complete' && <span className="text-green-400 font-semibold">Complete</span>}

                                      {group === 'Failed' && (
                                        <div className="relative group/tooltip flex items-center gap-1 text-red-400 cursor-help font-semibold">
                                          <AlertTriangle size={10} /> Failed
                                          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-slate-950 border border-red-900/80 text-red-200 p-2.5 rounded-lg w-52 opacity-0 pointer-events-none group-hover/tooltip:opacity-100 transition-opacity z-50 text-xs shadow-xl leading-relaxed">
                                            {doc.error_message || "Unknown analysis pipeline error."}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="border border-slate-850 rounded-xl py-10 text-center flex flex-col items-center justify-center bg-slate-950/20">
                      <Inbox className="text-slate-700 mb-2" size={24} />
                      <p className="text-xs text-slate-500">No documents uploaded. Drop files above.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT PANEL — Risk Analysis View */}
              <div className="lg:col-span-8 flex flex-col gap-6">

                {loadingDocDetails ? (
                  <div className="bg-slate-900/20 border border-slate-850 rounded-2xl p-24 text-center flex justify-center items-center">
                    <Loader2 className="text-blue-500 animate-spin" size={36} />
                  </div>
                ) : selectedDocDetails ? (
                  <div className="flex flex-col gap-6 animate-fade-in">

                    <div className="bg-slate-900/40 border border-slate-850 p-5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                      <div>
                        <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                          <FileCheck className="text-blue-400" size={20} />
                          {selectedDocDetails.document.filename}
                        </h2>
                        <p className="text-slate-450 text-xs mt-1">
                          Analysis completed at {new Date(selectedDocDetails.document.processing_completed_at).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs text-slate-400">Overall Document Risk:</span>
                        <div className={`w-11 h-11 rounded-full border-2 flex items-center justify-center font-bold text-sm shrink-0 ${getScoreRingClass(selectedDocDetails.document.aggregate_risk_score)}`}>
                          {selectedDocDetails.document.aggregate_risk_score !== null ? selectedDocDetails.document.aggregate_risk_score.toFixed(1) : 'N/A'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4 bg-slate-900/20 border border-slate-850 p-4 rounded-xl">
                      <div className="flex flex-col items-center justify-center border-r border-slate-850/60 p-2">
                        <span className="text-[10px] uppercase font-bold text-slate-450 tracking-wider">Critical Flags</span>
                        <span className="text-2xl font-black text-red-500 mt-1">
                          {selectedDocDetails.risks.Critical ? selectedDocDetails.risks.Critical.length : 0}
                        </span>
                      </div>
                      <div className="flex flex-col items-center justify-center border-r border-slate-850/60 p-2">
                        <span className="text-[10px] uppercase font-bold text-slate-450 tracking-wider">Medium Flags</span>
                        <span className="text-2xl font-black text-amber-500 mt-1">
                          {selectedDocDetails.risks.Medium ? selectedDocDetails.risks.Medium.length : 0}
                        </span>
                      </div>
                      <div className="flex flex-col items-center justify-center p-2">
                        <span className="text-[10px] uppercase font-bold text-slate-450 tracking-wider">Informational</span>
                        <span className="text-2xl font-black text-blue-500 mt-1">
                          {selectedDocDetails.risks.Informational ? selectedDocDetails.risks.Informational.length : 0}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-4">
                      {['Critical', 'Medium', 'Informational'].map(severity => {
                        const risks = selectedDocDetails.risks[severity] || [];
                        const isSectionOpen = sectionsExpanded[severity];
                        if (risks.length === 0) return null;

                        const headerBgClass =
                          severity === 'Critical' ? 'bg-red-700/90 hover:bg-red-700 text-white' :
                          severity === 'Medium' ? 'bg-amber-600/90 hover:bg-amber-600 text-white' :
                          'bg-blue-600/90 hover:bg-blue-600 text-white';

                        const icon = severity === 'Critical' ? '🚨' : severity === 'Medium' ? '⚠' : 'ℹ';

                        return (
                          <div key={severity} className="flex flex-col gap-2">
                            <div
                              onClick={() => setSectionsExpanded(prev => ({ ...prev, [severity]: !prev[severity] }))}
                              className={`px-4 py-3 rounded-xl flex justify-between items-center cursor-pointer font-bold text-sm transition-all duration-150 ${headerBgClass}`}
                            >
                              <span className="flex items-center gap-2">
                                <span>{icon}</span> {severity} Risk Flags ({risks.length})
                              </span>
                              {isSectionOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </div>

                            {isSectionOpen && (
                              <div className="flex flex-col gap-3 pl-1">
                                {risks.map(risk => {
                                  const isRiskExpanded = !!expandedRisks[risk.id];
                                  return (
                                    <div key={risk.id} className="border border-slate-850 rounded-xl overflow-hidden bg-slate-950/20">
                                      <div
                                        onClick={() => toggleRisk(risk.id)}
                                        className="p-4 cursor-pointer hover:bg-slate-900/20 transition flex items-center justify-between gap-4"
                                      >
                                        <div className="flex flex-wrap items-center gap-3 min-w-0">
                                          <span className="bg-slate-900 border border-slate-800 text-slate-350 text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wider shrink-0">
                                            {getCategoryLabel(risk.category)}
                                          </span>
                                          <span className="text-xs font-semibold text-slate-200 truncate">{risk.title}</span>
                                        </div>
                                        <div className="flex items-center gap-3 shrink-0 text-slate-500 text-xs font-semibold">
                                          <span>Page {risk.page_number || 'N/A'}</span>
                                          {isRiskExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                        </div>
                                      </div>

                                      {isRiskExpanded && (
                                        <div className="border-t border-slate-900 bg-slate-950/40 p-4 flex flex-col gap-4">
                                          <div className="flex flex-col gap-1.5">
                                            <span className="text-[10px] font-bold text-slate-450 uppercase tracking-wider">Extracted Clause Verbatim</span>
                                            <blockquote className="bg-slate-950/70 border-l-4 border-slate-700 p-4 rounded-r-lg font-mono text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                                              {risk.extracted_text}
                                            </blockquote>
                                          </div>

                                          {risk.statutory_reference && (
                                            <p className="text-xs text-slate-400 italic font-semibold">
                                              Statutory Reference: <span className="text-slate-300 font-sans">{risk.statutory_reference}</span>
                                            </p>
                                          )}

                                          <div className="flex flex-col gap-1.5">
                                            <span className="text-[10px] font-bold text-green-450 uppercase tracking-wider">AI Attorney recommendation</span>
                                            <div className="bg-green-950/20 border border-green-900/40 p-4 rounded-xl text-xs text-green-300 leading-relaxed">
                                              {risk.ai_recommendation}
                                            </div>
                                          </div>

                                          <div className="flex justify-end pt-2 border-t border-slate-900/60">
                                            <button
                                              onClick={() => openForwardModal(risk)}
                                              className="border border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-200 hover:text-white font-bold py-2 px-4 rounded-lg transition text-xs flex items-center gap-1.5"
                                            >
                                              <Mail size={12} /> Forward Risk
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="border border-slate-850 rounded-2xl py-36 text-center flex flex-col items-center justify-center bg-slate-900/10">
                    <ShieldAlert className="text-slate-700 mb-4" size={48} />
                    <h3 className="text-lg font-bold text-slate-350">No Document Selected</h3>
                    <p className="text-slate-550 text-sm max-w-sm mt-2">
                      Select a completed document from the queue on the left to review parsed AI risk analysis.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'corporate' && renderCorporateTab()}
          {activeTab === 'regulatory' && renderRegulatoryTab()}
          {activeTab === 'insolvency' && renderInsolvencyTab()}
          {activeTab === 'financials' && renderFinancialsTab()}
          {activeTab === 'riskscore' && renderRiskScoreTab()}
          {activeTab === 'chat' && renderChatTab()}

        </div>
      )}

      {/* SHARE / FORWARD RISK MODAL */}
      {isForwardModalOpen && forwardRiskItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-950 border border-slate-850 rounded-2xl w-full max-w-md p-6 relative shadow-2xl">
            <button
              onClick={() => setIsForwardModalOpen(false)}
              className="absolute top-4 right-4 p-1 text-slate-500 hover:text-slate-300 transition"
              disabled={forwarding}
            >
              <X size={18} />
            </button>

            <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2 mb-2">
              <Mail className="text-blue-500" size={20} />
              Forward Risk Clause
            </h2>
            <p className="text-slate-450 text-xs mb-6">
              Dispatch the verbatim clause and recommendation via email for review.
            </p>

            {forwardError && (
              <div className="bg-red-950/40 border border-red-900 text-red-300 p-3 rounded-lg text-xs mb-4 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{forwardError}</span>
              </div>
            )}

            <form onSubmit={handleForwardRisk} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Recipient Email Addresses <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={recipientEmails}
                  onChange={(e) => setRecipientEmails(e.target.value)}
                  placeholder="e.g. partner@firm.com, client@domain.com"
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition"
                  required
                  disabled={forwarding}
                />
                <span className="text-[10px] text-slate-550 leading-normal">
                  Separate multiple email addresses with commas.
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">Attorney Consultation Note</label>
                <textarea
                  value={attorneyNote}
                  onChange={(e) => setAttorneyNote(e.target.value)}
                  placeholder="Provide context or queries regarding this clause..."
                  rows={4}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition resize-none"
                  disabled={forwarding}
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-850 pt-4 mt-4">
                <button
                  type="button"
                  onClick={() => setIsForwardModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-200 transition bg-transparent border-none"
                  disabled={forwarding}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={forwarding}
                  className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center gap-1.5 shadow-lg shadow-blue-900/30"
                >
                  {forwarding && <Loader2 size={12} className="animate-spin" />}
                  Forward Clause
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
