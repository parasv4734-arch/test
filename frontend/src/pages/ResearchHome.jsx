import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  Plus, X, AlertTriangle, Loader2, BookOpen, Scale, FileText, 
  Paperclip, Calendar, ChevronRight, MessageSquare, ShieldAlert
} from 'lucide-react';

const API_BASE = "http://localhost:8000";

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

export default function ResearchHome() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [matters, setMatters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [sessionTitle, setSessionTitle] = useState('');
  const [selectedResearchType, setSelectedResearchType] = useState('CaseLaw');
  const [selectedJurisdiction, setSelectedJurisdiction] = useState('SupremeCourt');
  const [customJurisdictionText, setCustomJurisdictionText] = useState('');
  const [selectedMatterId, setSelectedMatterId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Pagination
  const [visibleCount, setVisibleCount] = useState(6);

  useEffect(() => {
    fetchSessions();
    fetchMatters();
  }, []);

  const fetchSessions = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/research/sessions/`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to load research sessions.");
      const data = await res.json();
      setSessions(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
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
      console.error("Failed to load matters:", err);
    }
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!sessionTitle.trim()) {
      setModalError("Session title is required.");
      return;
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const payload = {
        title: sessionTitle,
        research_type: selectedResearchType,
        jurisdiction: selectedJurisdiction,
        matter_id: selectedMatterId || null
      };

      if (selectedJurisdiction === 'Custom') {
        payload.jurisdiction_custom = customJurisdictionText;
      }

      const res = await fetch(`${API_BASE}/research/sessions/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to create research session.");
      }

      const newSession = await res.json();
      navigate(`/legal-research/${newSession.id}`);
    } catch (err) {
      setModalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const getResearchTypeBadgeClass = (type) => {
    switch (type) {
      case 'CaseLaw': return 'bg-blue-950/40 text-blue-400 border border-blue-900/50';
      case 'Statute': return 'bg-purple-950/40 text-purple-400 border border-purple-900/50';
      case 'Constitutional': return 'bg-amber-950/40 text-amber-400 border border-amber-900/50';
      case 'ContractualPrinciples': return 'bg-emerald-950/40 text-emerald-400 border border-emerald-900/50';
      default: return 'bg-slate-850 text-slate-350 border border-slate-750';
    }
  };

  const formatTimestamp = (isoString) => {
    try {
      const dateObj = new Date(isoString);
      return dateObj.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (_) {
      return isoString;
    }
  };

  return (
    <div className="min-h-screen bg-[#070b13] text-[#e2e8f0] p-6 md:p-10 font-sans">
      <div className="max-w-4xl mx-auto">
        
        {/* Header */}
        <div className="border-b border-slate-800 pb-6 mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight flex items-center gap-2">
              <Scale className="text-blue-500" size={28} />
              Legal Research
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              AI-powered research assistant for Indian law
            </p>
          </div>
          
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              onClick={() => navigate('/legal-research/admin')}
              className="bg-purple-800/60 hover:bg-purple-700/60 text-purple-200 font-bold py-2.5 px-4 rounded-lg transition text-xs flex items-center gap-1.5 border border-purple-700/40"
            >
              ⚙ Admin
            </button>
            <button
              onClick={() => setIsModalOpen(true)}
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center gap-1.5 shadow-lg shadow-blue-900/30"
            >
              <Plus size={14} />
              New Research Session
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-950/40 border border-red-900 text-red-300 p-4 rounded-xl mb-6 flex items-center gap-3">
            <AlertTriangle className="text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Recent Sessions List */}
        <div>
          <h2 className="text-lg font-bold text-slate-200 mb-4">Recent Sessions</h2>
          
          {loading ? (
            <div className="flex justify-center items-center py-20">
              <Loader2 className="text-blue-500 animate-spin" size={36} />
            </div>
          ) : sessions.length > 0 ? (
            <div className="flex flex-col gap-4">
              {sessions.slice(0, visibleCount).map((session) => {
                const linkedMatter = matters.find(m => m.id === session.matter_id);
                return (
                  <div
                    key={session.id}
                    onClick={() => navigate(`/legal-research/${session.id}`)}
                    className="bg-slate-900/30 border border-slate-850 hover:border-blue-500 hover:bg-slate-800/10 cursor-pointer rounded-xl p-5 transition flex flex-col md:flex-row md:items-center justify-between gap-4 hover:shadow-xl group"
                  >
                    {/* Left Column */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider ${getResearchTypeBadgeClass(session.research_type)}`}>
                          {RESEARCH_TYPE_LABELS[session.research_type] || session.research_type}
                        </span>
                        {linkedMatter && (
                          <span className="text-[10px] text-slate-500 flex items-center gap-1">
                            <FileText size={10} />
                            {linkedMatter.name}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-slate-100 group-hover:text-blue-450 transition truncate">
                        {session.title}
                      </h3>
                    </div>

                    {/* Middle Column */}
                    <div className="flex items-center gap-4 shrink-0 flex-wrap">
                      <span className="text-xs bg-slate-800/50 text-slate-300 border border-slate-700/50 px-2.5 py-0.5 rounded-full">
                        {session.jurisdiction === 'Custom' ? session.jurisdiction_custom || "Custom" : JURISDICTION_LABELS[session.jurisdiction] || session.jurisdiction}
                      </span>
                      
                      {/* Placeholder stats */}
                      <span className="text-slate-500 text-xs flex items-center gap-1">
                        <MessageSquare size={12} />
                        Active
                      </span>
                    </div>

                    {/* Right Column */}
                    <div className="flex items-center justify-between md:justify-end gap-4 shrink-0 border-t border-slate-800/40 md:border-none pt-3 md:pt-0">
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <Calendar size={12} />
                        {formatTimestamp(session.created_at)}
                      </span>
                      <button
                        className="bg-slate-800 text-slate-200 group-hover:bg-blue-600 group-hover:text-white p-2 rounded-lg transition"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {sessions.length > visibleCount && (
                <button
                  onClick={() => setVisibleCount(prev => prev + 6)}
                  className="w-full py-3 mt-2 bg-slate-900/40 hover:bg-slate-900/60 border border-slate-850 hover:border-slate-800 text-slate-400 hover:text-slate-200 rounded-xl transition text-xs font-semibold"
                >
                  Load More Sessions
                </button>
              )}
            </div>
          ) : (
            <div className="bg-slate-900/10 border border-slate-850 rounded-2xl py-20 text-center flex flex-col items-center justify-center">
              <BookOpen className="text-slate-650 mb-4" size={48} />
              <h3 className="text-lg font-bold text-slate-350">No Research Sessions</h3>
              <p className="text-slate-550 text-xs max-w-sm mt-2 leading-relaxed">
                Start a research session with LEXIS to generate legal arguments, search for case law, analyze statutes, or draft formal pleadings.
              </p>
              <button
                onClick={() => setIsModalOpen(true)}
                className="mt-6 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-800/30 font-semibold py-2 px-4 rounded-lg transition text-xs flex items-center gap-1.5"
              >
                <Plus size={12} />
                Create Session
              </button>
            </div>
          )}
        </div>

      </div>

      {/* CREATE SESSION MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-slate-950 border border-slate-850 rounded-2xl w-full max-w-md p-6 relative shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            
            <button 
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 p-1 text-slate-500 hover:text-slate-300 transition"
            >
              <X size={18} />
            </button>

            <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2 mb-2">
              <Scale className="text-blue-500" size={20} />
              Start Research Session
            </h2>
            <p className="text-slate-450 text-xs mb-6">
              Initialize a new AI-guided Indian law research workspace.
            </p>

            {modalError && (
              <div className="bg-red-950/40 border border-red-900 text-red-300 p-3 rounded-lg text-xs mb-4 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateSession} className="flex flex-col gap-4">
              
              {/* Title */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-350">
                  Session Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder="e.g. Section 138 NI Act defence — Sharma matter"
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-500 transition"
                  required
                />
              </div>

              {/* Research Type */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-350">
                  Research Focus / Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedResearchType}
                  onChange={(e) => setSelectedResearchType(e.target.value)}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                >
                  <option value="CaseLaw">Case Law Research</option>
                  <option value="Statute">Statute Analysis</option>
                  <option value="Constitutional">Constitutional Law</option>
                  <option value="ContractualPrinciples">Contract Analysis</option>
                  <option value="CriminalLaw">Criminal Law</option>
                  <option value="FamilyLaw">Family Law</option>
                  <option value="InsolvencyIBC">IBC / Insolvency</option>
                  <option value="TaxGST">GST / Tax Law</option>
                  <option value="ArbitrationADR">Arbitration / ADR</option>
                  <option value="IPLaw">IP Law</option>
                  <option value="Custom">Custom / Other</option>
                </select>
              </div>

              {/* Jurisdiction */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-350">
                  Jurisdiction <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedJurisdiction}
                  onChange={(e) => setSelectedJurisdiction(e.target.value)}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                >
                  <option value="SupremeCourt">Supreme Court of India</option>
                  <option value="HighCourt">High Courts (Delhi / Bombay / Madras etc.)</option>
                  <option value="DistrictCourt">District Courts</option>
                  <option value="NCLAT">NCLAT</option>
                  <option value="NCLT">NCLT</option>
                  <option value="SAT">SAT</option>
                  <option value="ITAT">ITAT</option>
                  <option value="AllIndianCourts">All Indian Courts</option>
                  <option value="Custom">Custom / Specific Tribunal</option>
                </select>
              </div>

              {/* Custom Jurisdiction Text */}
              {selectedJurisdiction === 'Custom' && (
                <div className="flex flex-col gap-1.5 animate-in slide-in-from-top-2 duration-100">
                  <label className="text-xs font-semibold text-slate-350">
                    Specify Custom Jurisdiction <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={customJurisdictionText}
                    onChange={(e) => setCustomJurisdictionText(e.target.value)}
                    placeholder="e.g. Green Tribunal / DRT Delhi"
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition"
                    required
                  />
                </div>
              )}

              {/* Matter Link */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-350">
                  Link to Matter (Optional)
                </label>
                <select
                  value={selectedMatterId}
                  onChange={(e) => setSelectedMatterId(e.target.value)}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                >
                  <option value="">-- Select Case Matter --</option>
                  {matters.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.caseNumber || m.id})
                    </option>
                  ))}
                </select>
              </div>

              {/* Modal Buttons */}
              <div className="flex justify-end gap-3 border-t border-slate-850 pt-4 mt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-200 transition bg-transparent border-none cursor-pointer"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center gap-1.5 shadow-lg shadow-blue-900/30 border-none cursor-pointer"
                >
                  {submitting && <Loader2 size={12} className="animate-spin" />}
                  Create Session
                </button>
              </div>

            </form>
          </div>
        </div>
      )}
    </div>
  );
}
