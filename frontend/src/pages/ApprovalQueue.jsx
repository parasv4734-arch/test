import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  Loader2, AlertCircle, CheckCircle2, Shield, 
  MessageSquare, User, Clock, AlertTriangle, ChevronRight, X
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function ApprovalQueue() {
  const navigate = useNavigate();
  const [pendingApprovals, setPendingApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState("pending");

  // Approval Modal States
  const [selectedWorkflow, setSelectedWorkflow] = useState(null);
  const [actionType, setActionType] = useState("Approve"); // 'Approve' | 'Reject'
  const [comments, setComments] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchApprovals();
  }, []);

  const fetchApprovals = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/dashboard`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load approvals.");
      const data = await res.json();
      setPendingApprovals(data.needs_attention?.pending_approvals || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleApprovalSubmit = async () => {
    setSubmitting(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const { contract_id, workflow_id } = selectedWorkflow;

      const res = await fetch(`${API_BASE}/management/contracts/${contract_id}/approval/${workflow_id}/action`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ action: actionType, comments })
      });

      if (!res.ok) throw new Error("Failed to submit approval action.");
      
      setSelectedWorkflow(null);
      setComments("");
      fetchApprovals();
    } catch (err) {
      alert("Error: " + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 bg-[#070b13] p-8 overflow-y-auto max-h-screen text-slate-100">
      
      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white font-headline-md">Approval Queue</h1>
          <p className="text-xs text-slate-400 mt-1">Review pending covenant changes and authorize execution workflows.</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-900 pb-px gap-6 mb-6">
        {[
          { id: "pending", label: `Pending My Approval (${pendingApprovals.length})` },
          { id: "completed", label: "Completed Approvals" }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 text-sm font-bold border-b-2 transition relative ${
              activeTab === tab.id 
                ? "border-blue-500 text-white" 
                : "border-transparent text-slate-500 hover:text-slate-350"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main List */}
      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </div>
      ) : error ? (
        <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center max-w-md mx-auto">
          <AlertCircle className="text-red-500 mx-auto mb-3" size={32} />
          <p className="text-sm font-semibold text-white">Error Loading Approvals</p>
          <p className="text-xs text-slate-400 mt-1">{error}</p>
        </div>
      ) : activeTab === "pending" ? (
        <div className="flex flex-col gap-4">
          {pendingApprovals.length > 0 ? (
            pendingApprovals.map((w) => (
              <div key={w.workflow_id} className="bg-slate-900/40 border border-slate-850/80 rounded-2xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:border-slate-700 transition">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="bg-blue-900/20 text-blue-400 text-[10px] font-bold px-2 py-0.5 rounded border border-blue-900/30 uppercase tracking-wide">
                      Step {w.step_number} • {w.approver_role}
                    </span>
                    <span className="text-[10px] text-slate-500 font-bold flex items-center gap-1">
                      <Clock size={12} /> Deadline: {w.deadline ? new Date(w.deadline).toLocaleDateString('en-IN', {day: '2-digit', month: 'short'}) : "N/A"}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-white leading-snug">{w.contract_title}</h3>
                  <p className="text-xs text-slate-400 mt-1">Requested Review: Covenant review workflow validation.</p>
                </div>

                <div className="flex gap-2 shrink-0 w-full sm:w-auto justify-end">
                  <Link 
                    to={`/management/contracts/${w.contract_id}`}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-850 text-slate-350 rounded-xl text-xs font-bold border border-slate-800 transition flex items-center gap-1"
                  >
                    View Contract
                  </Link>

                  <button 
                    onClick={() => {
                      setSelectedWorkflow(w);
                      setActionType("Reject");
                    }}
                    className="px-3 py-1.5 bg-red-900/20 hover:bg-red-900/30 text-red-400 rounded-xl text-xs font-bold border border-red-900/25 transition"
                  >
                    Reject
                  </button>

                  <button 
                    onClick={() => {
                      setSelectedWorkflow(w);
                      setActionType("Approve");
                    }}
                    className="px-3 py-1.5 bg-green-600/10 hover:bg-green-600/20 text-green-400 rounded-xl text-xs font-bold border border-green-900/30 transition"
                  >
                    Approve
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="py-16 text-center bg-slate-900/10 border border-slate-800/80 rounded-2xl">
              <CheckCircle2 size={36} className="text-green-500 mx-auto mb-3 animate-bounce" />
              <h4 className="text-sm font-bold text-white">Queue Empty</h4>
              <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">No pending contracts are currently awaiting your workflow sign-off.</p>
            </div>
          )}
        </div>
      ) : (
        <div className="py-16 text-center bg-slate-900/10 border border-slate-800/80 rounded-2xl">
          <CheckCircle2 size={36} className="text-slate-650 mx-auto mb-3" />
          <h4 className="text-sm font-bold text-slate-400">No completed approvals logged</h4>
          <p className="text-xs text-slate-500 mt-1">Authorized covenants list will populate here as workflow actions are performed.</p>
        </div>
      )}

      {/* Action Decision Modal */}
      {selectedWorkflow && (
        <div className="fixed inset-0 z-50 bg-[#070b13]/85 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                {actionType === "Approve" ? (
                  <CheckCircle2 className="text-green-400" size={18} />
                ) : (
                  <AlertTriangle className="text-red-400" size={18} />
                )}
                Confirm {actionType} Step
              </h3>
              <p className="text-xxs text-slate-400 mt-1">{selectedWorkflow.contract_title}</p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Comments / Reasons</label>
              <textarea 
                required={actionType === "Reject"}
                placeholder={actionType === "Reject" ? "Provide rejection details and mandatory redlines..." : "Provide approval sign-off remarks..."}
                rows="4"
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none placeholder-slate-650 resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 mt-2">
              <button 
                type="button" 
                onClick={() => {
                  setSelectedWorkflow(null);
                  setComments("");
                }}
                className="px-3.5 py-1.5 bg-slate-950 text-slate-400 rounded-lg text-xs font-bold transition"
              >
                Cancel
              </button>
              <button 
                onClick={handleApprovalSubmit}
                disabled={submitting || (actionType === "Reject" && !comments.trim())}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition disabled:opacity-50 ${
                  actionType === "Approve" ? "bg-green-600 text-white" : "bg-red-650 text-white"
                }`}
              >
                {submitting ? "Submitting..." : `Confirm ${actionType}`}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
