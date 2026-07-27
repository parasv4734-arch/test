import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Loader2, Plus, X, FolderGit2, AlertTriangle, CheckCircle, Shield, Briefcase, FileText } from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function DiligenceDashboard() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [matters, setMatters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [projectTitle, setProjectTitle] = useState('');
  const [selectedMatterId, setSelectedMatterId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Helper to show Toast
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // Decode JWT to get role
  useEffect(() => {
    const token = localStorage.getItem("lexdocx_token");
    if (token) {
      try {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(
          window.atob(base64)
            .split('')
            .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
            .join('')
        );
        const payload = JSON.parse(jsonPayload);
        setIsAdmin((payload.role || "").toUpperCase() === "ADMIN");
      } catch (err) {
        console.error("Token decoding failed:", err);
      }
    }
  }, []);

  // Fetch Projects on Mount
  const fetchProjects = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/projects/`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to load diligence projects.");
      const data = await res.json();
      setProjects(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Fetch Matters for Create Modal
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
        if (data.length > 0) {
          setSelectedMatterId(data[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to load matters:", err);
    }
  };

  useEffect(() => {
    fetchProjects();
    fetchMatters();
  }, []);

  // Handle New Project submission
  const handleCreateProject = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!projectTitle.trim()) {
      setModalError("Project title is required.");
      return;
    }
    if (!selectedMatterId) {
      setModalError("Matter selection is required.");
      return;
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/projects/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          title: projectTitle,
          matter_id: selectedMatterId
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to create diligence project.");
      }

      showToast("Due diligence project created successfully.");
      setIsModalOpen(false);
      setProjectTitle('');
      fetchProjects();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Score Ring style helper
  const getScoreRingClass = (score) => {
    if (score === null || score === undefined) return "border-slate-800 text-slate-500 bg-slate-900/40";
    if (score >= 0 && score <= 3.9) return "border-green-500 text-green-400 bg-green-950/20";
    if (score >= 4 && score <= 6.9) return "border-amber-500 text-amber-400 bg-amber-950/20";
    return "border-red-500 text-red-400 bg-red-950/20";
  };

  // Status badge class helper
  const getStatusBadgeClass = (status) => {
    const s = (status || "").toLowerCase();
    if (s === 'active') return "bg-green-950/40 text-green-400 border border-green-900/50";
    if (s === 'completed') return "bg-blue-950/40 text-blue-400 border border-blue-900/50";
    return "bg-slate-950/40 text-slate-400 border border-slate-800";
  };

  return (
    <div className="min-h-screen bg-[#070b13] text-[#e2e8f0] p-6 md:p-10 font-sans">
      
      {/* Toast Alert overlay */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] border p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-pulse ${
          toast.type === 'success' 
            ? 'bg-green-950/90 border-green-700 text-green-200' 
            : 'bg-red-950/90 border-red-700 text-red-200'
        }`}>
          {toast.type === 'success' ? (
            <CheckCircle className="text-green-400" size={18} />
          ) : (
            <AlertTriangle className="text-red-400" size={18} />
          )}
          <span className="font-semibold text-xs">{toast.message}</span>
        </div>
      )}

      {/* Page Header */}
      <div className="max-w-6xl mx-auto border-b border-slate-800 pb-6 mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight flex items-center gap-2">
            <Shield className="text-blue-500" size={28} />
            Due Diligence Projects
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Review practice matter transaction risks, verify compliance terms, and audit contract clauses using GPT-OSS 120B.
          </p>
        </div>
        
        {isAdmin && (
          <button
            onClick={() => setIsModalOpen(true)}
            className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center gap-1.5 shadow-lg shadow-blue-900/30"
          >
            <Plus size={14} />
            New Project
          </button>
        )}
      </div>

      {error && (
        <div className="max-w-6xl mx-auto bg-red-950/40 border border-red-900 text-red-300 p-4 rounded-xl mb-6 flex items-center gap-3">
          <AlertTriangle className="text-red-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="max-w-6xl mx-auto">
        {loading ? (
          <div className="flex justify-center items-center py-24">
            <Loader2 className="text-blue-500 animate-spin" size={44} />
          </div>
        ) : projects.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((proj) => {
              const score = proj.aggregate_risk_score;
              return (
                <div
                  key={proj.id}
                  onClick={() => navigate(`/due-diligence/${proj.id}`)}
                  className="bg-slate-900/30 border border-slate-850 hover:border-blue-500 hover:bg-slate-800/10 cursor-pointer rounded-2xl p-6 transition flex flex-col justify-between hover:shadow-xl group"
                >
                  <div className="flex justify-between items-start gap-4 mb-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase font-bold tracking-wider ${getStatusBadgeClass(proj.status)}`}>
                          {proj.status}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-100 mb-1 group-hover:text-blue-400 transition truncate" title={proj.title}>
                        {proj.title}
                      </h3>
                      <p className="text-slate-400 text-xs flex items-center gap-1 mt-1 truncate">
                        <Briefcase size={12} className="text-slate-500 shrink-0" />
                        {proj.matter_name}
                      </p>
                    </div>

                    {/* Aggregate Risk Score Ring */}
                    <div className={`w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center shrink-0 transition-transform group-hover:scale-105 duration-200 ${getScoreRingClass(score)}`} title="Aggregate Risk Score">
                      <span className="text-[10px] text-slate-450 uppercase leading-none font-semibold">Risk</span>
                      <span className="text-xs font-bold leading-none mt-0.5">
                        {score !== null && score !== undefined ? score.toFixed(1) : 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="border-t border-slate-800/60 pt-4 mt-6 flex justify-between items-center text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <FileText size={12} />
                      {proj.document_count} {proj.document_count === 1 ? 'document' : 'documents'}
                    </span>
                    <span className="text-blue-450 group-hover:translate-x-1 transition-transform">
                      Open Project &rarr;
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-slate-900/10 border border-slate-850 rounded-2xl py-20 text-center flex flex-col items-center justify-center">
            <FolderGit2 className="text-slate-600 mb-4" size={48} />
            <h3 className="text-lg font-bold text-slate-350">No Due Diligence Projects</h3>
            <p className="text-slate-550 text-sm max-w-md mt-2">
              {isAdmin 
                ? "You haven't set up any due diligence audits yet. Click 'New Project' above to associate a case and start risk analysis."
                : "No active due diligence projects exist for your assigned matters."}
            </p>
          </div>
        )}
      </div>

      {/* CREATE PROJECT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-950 border border-slate-850 rounded-2xl w-full max-w-md p-6 relative shadow-2xl">
            
            <button 
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 p-1 text-slate-500 hover:text-slate-300 transition"
            >
              <X size={18} />
            </button>

            <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2 mb-2">
              <Shield className="text-blue-500" size={20} />
              New Diligence Project
            </h2>
            <p className="text-slate-450 text-xs mb-6">
              Create an AI-powered due diligence project linked to a practice matter.
            </p>

            {modalError && (
              <div className="bg-red-950/40 border border-red-900 text-red-300 p-3 rounded-lg text-xs mb-4 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateProject} className="flex flex-col gap-4">
              
              {/* Project Title */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Project Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="e.g. M&A Target Lease Audit"
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition"
                  required
                />
              </div>

              {/* Matter Selection */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Linked Case / Practice Matter <span className="text-red-500">*</span>
                </label>
                {matters.length > 0 ? (
                  <select
                    value={selectedMatterId}
                    onChange={(e) => setSelectedMatterId(e.target.value)}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                  >
                    {matters.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.caseNumber || m.id})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="text-xs text-red-400 bg-red-950/20 border border-red-900/30 p-2.5 rounded-lg">
                    No active matters found. Please create a case in the Matter Directory first.
                  </div>
                )}
              </div>

              {/* Modal Buttons */}
              <div className="flex justify-end gap-3 border-t border-slate-850 pt-4 mt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-200 transition bg-transparent border-none"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || matters.length === 0}
                  className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center gap-1.5 shadow-lg shadow-blue-900/30"
                >
                  {submitting && <Loader2 size={12} className="animate-spin" />}
                  Create Project
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
