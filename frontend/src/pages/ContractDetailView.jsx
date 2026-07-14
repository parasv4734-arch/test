import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { 
  ArrowLeft, Edit3, Download, Bell, MoreHorizontal, Loader2, AlertCircle,
  FileText, Shield, User, Clock, CheckCircle2, AlertTriangle, 
  MapPin, Mail, Landmark, Calendar, Trash2, Plus, Sparkles, Check, Play, RefreshCw, X
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const STATUS_COLORS = {
  Draft: "bg-slate-850/80 text-slate-350 border-slate-700/60",
  InternalReview: "bg-blue-950/40 text-blue-300 border-blue-900/50",
  LegalReview: "bg-indigo-950/40 text-indigo-300 border-indigo-900/50",
  Negotiation: "bg-amber-950/40 text-amber-300 border-amber-900/50",
  PendingSignature: "bg-orange-950/40 text-orange-300 border-orange-900/50",
  PartiallyExecuted: "bg-yellow-950/40 text-yellow-300 border-yellow-900/50",
  FullyExecuted: "bg-green-950/40 text-green-300 border-green-900/50",
  Expired: "bg-red-950/40 text-red-300 border-red-900/50",
  Terminated: "bg-red-950/60 text-red-400 border-red-900/60",
  Archived: "bg-slate-900/40 text-slate-400 border-slate-800/50"
};

export default function ContractDetailView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");

  // AI & action processing states
  const [extracting, setExtracting] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [actionReason, setActionReason] = useState("");
  const [showRenewalModal, setShowRenewalModal] = useState(false);
  const [renewalAction, setRenewalAction] = useState("Renew");
  const [extensionDate, setExtensionDate] = useState("");
  
  // Tag creation modal
  const [showTagModal, setShowTagModal] = useState(false);
  const [tagName, setTagName] = useState("");
  const [tagColor, setTagColor] = useState("#3b82f6");

  // Approval workflows action states
  const [approvalComments, setApprovalComments] = useState("");

  // Manual Obligation Form Modal
  const [showObForm, setShowObForm] = useState(false);
  const [obTitle, setObTitle] = useState("");
  const [obDesc, setObDesc] = useState("");
  const [obType, setObType] = useState("Deliverable");
  const [obParty, setObParty] = useState("");
  const [obDueDate, setObDueDate] = useState("");
  const [obNotes, setObNotes] = useState("");

  useEffect(() => {
    fetchContractDetails();
  }, [id]);

  const fetchContractDetails = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/contracts/${id}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load contract details.");
      const payload = await res.json();
      setData(payload);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/contracts/${id}/status`, {
        method: "PATCH",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ status: newStatus, reason: "Manual workflow advancement" })
      });
      if (res.ok) fetchContractDetails();
    } catch (err) {
      alert("Error updating status: " + err.message);
    }
  };

  const handleAIExtractObligations = async () => {
    setExtracting(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/contracts/${id}/obligations/extract`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) fetchContractDetails();
    } catch (err) {
      alert("Error extracting obligations: " + err.message);
    } finally {
      setExtracting(false);
    }
  };

  const handleCreateObligation = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/contracts/${id}/obligations`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          title: obTitle,
          description: obDesc,
          obligation_type: obType,
          responsible_party: obParty,
          due_date: obDueDate || null,
          notes: obNotes
        })
      });
      if (res.ok) {
        setShowObForm(false);
        setObTitle("");
        setObDesc("");
        setObParty("");
        setObDueDate("");
        setObNotes("");
        fetchContractDetails();
      }
    } catch (err) {
      alert("Error creating obligation: " + err.message);
    }
  };

  const handleCompleteObligation = async (obId) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/obligations/${obId}`, {
        method: "PATCH",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ status: "Completed" })
      });
      if (res.ok) fetchContractDetails();
    } catch (err) {
      alert("Error updating obligation: " + err.message);
    }
  };

  const handleRenewalAction = async () => {
    setRenewing(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const body = {
        action: renewalAction,
        notes: actionReason,
        extension_date: extensionDate || null
      };
      const res = await fetch(`${API_BASE}/management/contracts/${id}/renewal`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });
      if (res.ok) {
        setShowRenewalModal(false);
        setActionReason("");
        setExtensionDate("");
        fetchContractDetails();
      }
    } catch (err) {
      alert("Error executing renewal: " + err.message);
    } finally {
      setRenewing(false);
    }
  };

  const handleAddTag = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/contracts/${id}/tags`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ tag_name: tagName, color: tagColor })
      });
      if (res.ok) {
        setShowTagModal(false);
        setTagName("");
        fetchContractDetails();
      }
    } catch (err) {
      alert("Error adding tag: " + err.message);
    }
  };

  const handleDeleteTag = async (tagId) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/contracts/${id}/tags/${tagId}`, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) fetchContractDetails();
    } catch (err) {
      alert("Error deleting tag: " + err.message);
    }
  };

  const handleApprovalAction = async (stepId, action) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/contracts/${id}/approval/${stepId}/action`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ action, comments: approvalComments })
      });
      if (res.ok) {
        setApprovalComments("");
        fetchContractDetails();
      }
    } catch (err) {
      alert("Error submitting approval step: " + err.message);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 bg-[#070b13] flex items-center justify-center">
        <Loader2 className="animate-spin text-blue-500" size={40} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex-1 bg-[#070b13] p-8 flex items-center justify-center">
        <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center max-w-md w-full">
          <AlertCircle className="text-red-500 mx-auto mb-4" size={40} />
          <h3 className="text-white font-bold text-lg mb-2">Contract Not Found</h3>
          <p className="text-slate-400 text-sm mb-4">{error || "The specified contract does not exist."}</p>
          <button onClick={() => navigate('/management/contracts')} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition text-sm">
            Back to Repository
          </button>
        </div>
      </div>
    );
  }

  const { contract, tags, renewal_tracker, signature_requests, approval_workflow, obligations, audit_logs } = data;
  const today = new Date();
  const expiryDateObj = contract.expiry_date ? new Date(contract.expiry_date) : null;
  const daysRemaining = expiryDateObj ? Math.ceil((expiryDateObj - today) / (1000 * 60 * 60 * 24)) : 0;

  return (
    <div className="flex-1 bg-[#070b13] p-8 overflow-y-auto max-h-screen text-slate-100">
      
      {/* Header Back Link */}
      <Link to="/management/contracts" className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-slate-350 mb-6 uppercase tracking-wider transition">
        <ArrowLeft size={14} /> Back to Repository
      </Link>

      {/* Header Panel */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 pb-6 border-b border-slate-900 mb-8">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-white font-headline-md">{contract.title}</h1>
            <span className={`text-xxs font-extrabold px-2.5 py-0.5 rounded-full border uppercase ${STATUS_COLORS[contract.status]}`}>
              {contract.status}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span className="text-xxs font-mono text-slate-500 font-semibold">{contract.contract_number}</span>
            <span className="text-slate-800">•</span>
            <div className="flex gap-1.5 items-center">
              {tags.map((t) => (
                <span 
                  key={t.id} 
                  className="text-[9px] font-bold px-2 py-0.5 rounded border flex items-center gap-1 group"
                  style={{ backgroundColor: `${t.color}15`, borderColor: `${t.color}30`, color: t.color }}
                >
                  {t.name}
                  <button onClick={() => handleDeleteTag(t.id)} className="hover:text-red-400 transition ml-0.5">×</button>
                </span>
              ))}
              <button 
                onClick={() => setShowTagModal(true)}
                className="text-[9px] font-bold px-2 py-0.5 bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-400 rounded transition"
              >
                + Add Tag
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 w-full lg:w-auto shrink-0 justify-end">
          <Link 
            to={`/drafting/contracts/${contract.id}`}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-850 text-slate-300 rounded-xl font-bold text-sm border border-slate-800 transition flex items-center gap-2"
          >
            <Edit3 size={16} /> Edit in Studio
          </Link>
          
          <button className="px-4 py-2 bg-slate-900 hover:bg-slate-850 text-slate-300 rounded-xl font-bold text-sm border border-slate-800 transition flex items-center gap-2">
            <Download size={16} /> Download
          </button>
        </div>
      </div>

      {/* Info Cards Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { title: "Counterparty", value: contract.parties[0]?.name || "N/A" },
          { title: "Contract Value", value: `₹${(contract.contract_value || 0).toLocaleString('en-IN')}` },
          { title: "Effective Date", value: contract.effective_date ? new Date(contract.effective_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short', year: 'numeric'}) : "N/A" },
          { title: "Expiry Date", value: contract.expiry_date ? new Date(contract.expiry_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short', year: 'numeric'}) : "N/A" }
        ].map((c, i) => (
          <div key={i} className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between">
            <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest">{c.title}</span>
            <span className="text-sm font-bold text-white mt-1 truncate">{c.value}</span>
          </div>
        ))}
      </div>

      {/* Layout Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column Tabs (65%) */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          
          {/* Tabs bar */}
          <div className="flex border-b border-slate-900 pb-px gap-6">
            {[
              { id: "overview", label: "Overview" },
              { id: "timeline", label: "Timeline" },
              { id: "obligations", label: "Obligations" },
              { id: "approval", label: "Approvals" }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`pb-3 text-sm font-bold border-b-2 transition relative ${
                  activeTab === tab.id 
                    ? "border-blue-500 text-white" 
                    : "border-transparent text-slate-500 hover:text-slate-300"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          {activeTab === "overview" && (
            <div className="flex flex-col gap-6">
              
              {/* Party list */}
              <div>
                <h3 className="text-sm font-bold text-slate-350 uppercase tracking-wider mb-4">Covenanting Parties</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {contract.parties.map((p, idx) => (
                    <div key={idx} className="bg-slate-900/40 border border-slate-850/80 rounded-2xl p-5 flex flex-col gap-3">
                      <div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-950 border border-slate-850 text-slate-400 uppercase tracking-wide">Party {idx + 1}</span>
                        <h4 className="text-sm font-bold text-white mt-2">{p.name}</h4>
                        {p.designation && <p className="text-xxs font-semibold text-slate-500">{p.designation}</p>}
                      </div>
                      
                      <div className="flex flex-col gap-1.5 text-xs text-slate-400 mt-2 border-t border-slate-850/40 pt-3">
                        {p.email && <div className="flex items-center gap-2"><Mail size={12} className="text-slate-500" /> {p.email}</div>}
                        {p.address && <div className="flex items-center gap-2"><MapPin size={12} className="text-slate-500" /> {p.address}</div>}
                        {p.gstin && <div className="flex items-center gap-2"><Landmark size={12} className="text-slate-500" /> GST: {p.gstin}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Key Terms KV */}
              <div>
                <h3 className="text-sm font-bold text-slate-350 uppercase tracking-wider mb-4">Key Terms Summary</h3>
                <div className="bg-slate-900/40 border border-slate-850/80 rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-y-4 gap-x-8">
                  {[
                    { label: "Governing Law", val: contract.governing_law },
                    { label: "Jurisdiction", val: contract.jurisdiction },
                    { label: "Notice Period", val: contract.notice_period_days ? `${contract.notice_period_days} Days` : "N/A" },
                    { label: "Auto Renewal", val: contract.auto_renewal ? "Enabled" : "Disabled" },
                    { label: "Payment Terms", val: "N/A" },
                    { label: "Dispute Resolution", val: "Arbitration as per governing laws" }
                  ].map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center py-2 border-b border-slate-850/20 text-xs">
                      <span className="text-slate-400 font-medium">{item.label}</span>
                      <span className="text-white font-bold text-right">{item.val}</span>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          )}

          {activeTab === "timeline" && (
            <div className="bg-slate-900/40 border border-slate-850/80 rounded-2xl p-6">
              <h3 className="text-sm font-bold text-white mb-6">Contract Lifecycle Timeline</h3>
              <div className="flex flex-col gap-6 pl-4 border-l border-slate-850 relative">
                {audit_logs.map((log) => (
                  <div key={log.id} className="relative flex flex-col sm:flex-row justify-between items-start gap-2 text-xs">
                    <div className="w-2.5 h-2.5 bg-blue-500 rounded-full absolute -left-[21px] top-1.5 border-2 border-[#070b13]" />
                    <div className="flex-1">
                      <h4 className="font-bold text-white">{log.event_type}</h4>
                      <p className="text-slate-400 mt-1">Performed by: {log.actor}</p>
                      {log.metadata?.reason && <p className="text-xxs text-slate-500 italic mt-0.5">"{log.metadata.reason}"</p>}
                    </div>
                    <span className="text-xxs text-slate-500 font-semibold">{new Date(log.created_at).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "obligations" && (
            <div className="flex flex-col gap-6">
              
              {/* Strip stats */}
              <div className="grid grid-cols-4 gap-4 bg-slate-900/40 border border-slate-850/80 rounded-2xl p-4 text-center">
                {[
                  { title: "Total", count: obligations.length, col: "text-slate-400" },
                  { title: "Completed", count: obligations.filter(o => o.status === "Completed").length, col: "text-green-400" },
                  { title: "Pending", count: obligations.filter(o => o.status === "Pending" || o.status === "InProgress").length, col: "text-blue-400" },
                  { title: "Overdue", count: obligations.filter(o => {
                    const due = o.due_date ? new Date(o.due_date) : null;
                    return o.status !== "Completed" && due && due < new Date();
                  }).length, col: "text-red-400" }
                ].map((item, idx) => (
                  <div key={idx} className="flex flex-col">
                    <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider">{item.title}</span>
                    <span className={`text-base font-extrabold mt-1 ${item.col}`}>{item.count}</span>
                  </div>
                ))}
              </div>

              {/* Form buttons */}
              <div className="flex justify-between items-center">
                <button 
                  onClick={() => setShowObForm(true)}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-850 text-slate-300 rounded-xl font-bold text-xs border border-slate-800 transition flex items-center gap-1.5"
                >
                  <Plus size={14} /> Add Obligation
                </button>
                
                <button 
                  onClick={handleAIExtractObligations}
                  disabled={extracting}
                  className="px-3.5 py-1.5 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 rounded-xl font-bold text-xs border border-blue-900/30 transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {extracting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Extracting...
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} /> Extract from Contract
                    </>
                  )}
                </button>
              </div>

              {/* Obligation Creation Form */}
              {showObForm && (
                <form onSubmit={handleCreateObligation} className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 flex flex-col gap-4">
                  <div className="flex justify-between items-center mb-1">
                    <h4 className="text-xs font-extrabold text-white uppercase tracking-wider">New Contractual Obligation</h4>
                    <button type="button" onClick={() => setShowObForm(false)} className="text-slate-500 hover:text-slate-300"><X size={16} /></button>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase">Obligation Title</label>
                      <input 
                        type="text" 
                        required
                        value={obTitle}
                        onChange={(e) => setObTitle(e.target.value)}
                        placeholder="e.g. Phase 1 Deliverable"
                        className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none placeholder-slate-650"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase">Obligation Type</label>
                      <select
                        value={obType}
                        onChange={(e) => setObType(e.target.value)}
                        className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                      >
                        <option value="Deliverable">Deliverable</option>
                        <option value="Payment">Payment</option>
                        <option value="Notice">Notice</option>
                        <option value="Renewal">Renewal</option>
                        <option value="Reporting">Reporting</option>
                        <option value="Compliance">Compliance</option>
                        <option value="Restriction">Restriction</option>
                        <option value="Milestone">Milestone</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase">Responsible Party</label>
                      <input 
                        type="text" 
                        required
                        value={obParty}
                        onChange={(e) => setObParty(e.target.value)}
                        placeholder="e.g. Client Corporation"
                        className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none placeholder-slate-650"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase">Due Date</label>
                      <input 
                        type="date" 
                        value={obDueDate}
                        onChange={(e) => setObDueDate(e.target.value)}
                        className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Obligation Description</label>
                    <textarea 
                      required
                      value={obDesc}
                      onChange={(e) => setObDesc(e.target.value)}
                      placeholder="Covenant details and deliverables..."
                      rows="3"
                      className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none placeholder-slate-650 resize-none"
                    />
                  </div>

                  <div className="flex justify-end gap-2 mt-2">
                    <button type="button" onClick={() => setShowObForm(false)} className="px-3.5 py-1.5 bg-slate-950 text-slate-400 rounded-lg text-xs font-bold transition">Cancel</button>
                    <button type="submit" className="px-3.5 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold transition">Create</button>
                  </div>
                </form>
              )}

              {/* Obligations list */}
              <div className="flex flex-col gap-4">
                {obligations.map((o) => {
                  const isObOverdue = o.due_date && new Date(o.due_date) < new Date() && o.status !== "Completed";
                  return (
                    <div key={o.id} className={`bg-slate-900/40 border rounded-2xl p-5 flex flex-col sm:flex-row justify-between gap-4 transition ${isObOverdue ? 'border-red-900/40 bg-red-950/5' : 'border-slate-850/80'}`}>
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase border ${
                            o.status === 'Completed' ? 'bg-green-950/40 text-green-300 border-green-900/40' :
                            isObOverdue ? 'bg-red-950/40 text-red-300 border-red-900/40' :
                            'bg-blue-950/40 text-blue-300 border-blue-900/40'
                          }`}>
                            {o.status === 'Completed' ? 'Completed' : isObOverdue ? 'Overdue' : o.status}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500">• Type: {o.obligation_type}</span>
                        </div>
                        <h4 className="text-sm font-bold text-white mt-2">{o.title}</h4>
                        <p className="text-xs text-slate-400 mt-1">{o.description}</p>
                        <div className="flex flex-wrap gap-4 text-[10px] mt-4 text-slate-500 font-semibold">
                          <span>Responsible: <strong className="text-slate-350">{o.responsible_party}</strong></span>
                          {o.due_date && <span>Due Date: <strong className={isObOverdue ? 'text-red-400' : 'text-slate-350'}>{new Date(o.due_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short', year: 'numeric'})}</strong></span>}
                          {o.extracted_by_ai && <span className="text-blue-400 font-bold bg-blue-950/20 px-2 rounded-full border border-blue-900/20">AI Extracted</span>}
                        </div>
                      </div>
                      
                      {o.status !== "Completed" && (
                        <div className="shrink-0 flex items-end">
                          <button 
                            onClick={() => handleCompleteObligation(o.id)}
                            className="px-3 py-1.5 bg-green-600/10 hover:bg-green-600/20 text-green-400 border border-green-900/30 rounded-xl text-xxs font-bold transition flex items-center gap-1"
                          >
                            <Check size={12} /> Mark Complete
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

            </div>
          )}

          {activeTab === "approval" && (
            <div className="bg-slate-900/40 border border-slate-850/80 rounded-2xl p-6">
              <h3 className="text-sm font-bold text-white mb-6">Approval Workflow</h3>
              <div className="flex flex-col gap-6 pl-4 border-l border-slate-850 relative mb-6">
                {approval_workflow.map((w, idx) => (
                  <div key={w.id} className="relative flex flex-col justify-between items-start gap-2 text-xs">
                    <div className={`w-3.5 h-3.5 rounded-full absolute -left-[23px] top-1 flex items-center justify-center border-2 border-[#070b13] text-[8px] font-bold ${
                      w.status === "Approved" ? "bg-green-500 text-white" :
                      w.status === "Pending" ? "bg-amber-500 text-white" :
                      w.status === "Rejected" ? "bg-red-500 text-white" :
                      "bg-slate-800 text-slate-400"
                    }`}>
                      {w.status === "Approved" ? "✓" : idx + 1}
                    </div>
                    <div className="flex-1">
                      <h4 className="font-bold text-white flex items-center gap-2">
                        Step {w.step_number}: {w.approver_name}
                        <span className="text-[10px] text-slate-500">({w.approver_role})</span>
                      </h4>
                      <p className="text-slate-400 mt-1">Status: <strong className="text-white">{w.status}</strong></p>
                      {w.comments && <p className="text-xxs text-slate-500 italic mt-1">Comments: "{w.comments}"</p>}
                    </div>

                    {/* Show approval actions if current step is pending for current user */}
                    {w.status === "Pending" && (
                      <div className="w-full mt-4 bg-slate-950 border border-slate-850 p-4 rounded-xl flex flex-col gap-3">
                        <textarea
                          placeholder="Provide approval comments or rejection reasons..."
                          rows="2"
                          value={approvalComments}
                          onChange={(e) => setApprovalComments(e.target.value)}
                          className="bg-slate-900 border border-slate-800 rounded-lg p-2 text-xs text-white focus:outline-none resize-none placeholder-slate-650"
                        />
                        <div className="flex justify-end gap-2">
                          <button 
                            onClick={() => handleApprovalAction(w.id, "Reject")}
                            className="px-3 py-1 bg-red-950/40 hover:bg-red-950/60 border border-red-900/30 text-red-400 rounded-lg text-xxs font-bold transition"
                          >
                            Reject
                          </button>
                          <button 
                            onClick={() => handleApprovalAction(w.id, "Approve")}
                            className="px-3 py-1 bg-green-600/10 hover:bg-green-600/20 border border-green-900/30 text-green-400 rounded-lg text-xxs font-bold transition"
                          >
                            Approve
                          </button>
                        </div>
                      </div>
                    )}

                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Right Column Sidebar Panels (35%) */}
        <div className="flex flex-col gap-6">
          
          {/* Signature Tracker */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
            <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest mb-4">Signature Tracker</h3>
            
            <div className="mb-4">
              <div className="flex justify-between items-center text-xs mb-1.5">
                <span className="text-slate-400">Execution Progress</span>
                <span className="font-bold text-white">
                  {signature_requests.filter(s => s.status === 'Signed').length}/{signature_requests.length} signed
                </span>
              </div>
              <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden">
                <div 
                  className="bg-green-500 h-full transition-all"
                  style={{ width: `${signature_requests.length > 0 ? (signature_requests.filter(s => s.status === 'Signed').length / signature_requests.length) * 100 : 0}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {signature_requests.map((s) => (
                <div key={s.id} className="bg-[#0b1322] border border-slate-850 p-3 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <h5 className="font-bold text-white">{s.signer_name}</h5>
                    <p className="text-[10px] text-slate-500 mt-0.5">{s.signer_role} • {s.signer_email}</p>
                  </div>
                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded border uppercase ${
                    s.status === 'Signed' ? 'bg-green-950/40 text-green-300 border-green-900/40' : 'bg-slate-850 text-slate-450'
                  }`}>
                    {s.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Renewal Tracker Panel */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
            <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest mb-4">Renewal Panel</h3>
            
            <div className="flex flex-col gap-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Notice Required By:</span>
                <span className="text-white font-bold">
                  {renewal_tracker ? new Date(renewal_tracker.notice_required_by).toLocaleDateString('en-IN', {day: '2-digit', month: 'short', year: 'numeric'}) : "N/A"}
                </span>
              </div>

              <div className="flex justify-between">
                <span className="text-slate-400">Days Remaining:</span>
                <span className={`font-bold ${daysRemaining <= 7 ? 'text-red-400' : daysRemaining <= 30 ? 'text-amber-400' : 'text-green-400'}`}>
                  {daysRemaining} Days
                </span>
              </div>

              {/* Actions trigger */}
              <button 
                onClick={() => {
                  setRenewalAction("Renew");
                  setShowRenewalModal(true);
                }}
                className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition mt-2"
              >
                Perform Renewal Action
              </button>
            </div>
          </div>

        </div>

      </div>

      {/* Renewal Action Modal */}
      {showRenewalModal && (
        <div className="fixed inset-0 z-50 bg-[#070b13]/85 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full flex flex-col gap-4">
            <h3 className="text-sm font-bold text-white">Execute Renewal Option</h3>
            
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Renewal Action</label>
              <select
                value={renewalAction}
                onChange={(e) => setRenewalAction(e.target.value)}
                className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
              >
                <option value="Renew">Renew Contract (Clones Draft)</option>
                <option value="Extend">Extend Contract (Updates Expiry Date)</option>
                <option value="NotRenew">Do Not Renew (Expirations Notice)</option>
              </select>
            </div>

            {renewalAction === "Extend" && (
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Extension Date</label>
                <input 
                  type="date"
                  required
                  value={extensionDate}
                  onChange={(e) => setExtensionDate(e.target.value)}
                  className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Notes / Comments</label>
              <textarea 
                placeholder="Reasoning, covenants changes, or conditions..."
                rows="3"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none placeholder-slate-650 resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 mt-2">
              <button 
                type="button" 
                onClick={() => setShowRenewalModal(false)}
                className="px-3.5 py-1.5 bg-slate-950 text-slate-400 rounded-lg text-xs font-bold transition"
              >
                Cancel
              </button>
              <button 
                onClick={handleRenewalAction}
                disabled={renewing}
                className="px-3.5 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold transition disabled:opacity-50"
              >
                {renewing ? "Executing..." : "Confirm Action"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tag creation modal */}
      {showTagModal && (
        <div className="fixed inset-0 z-50 bg-[#070b13]/80 flex items-center justify-center p-4">
          <form onSubmit={handleAddTag} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-sm w-full flex flex-col gap-4">
            <h3 className="text-sm font-bold text-white">Attach Tag</h3>
            
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Tag Name</label>
              <input 
                type="text" 
                required
                value={tagName}
                onChange={(e) => setTagName(e.target.value)}
                placeholder="e.g. Critical, Finance"
                className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-2 text-xs text-white focus:outline-none placeholder-slate-650"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Tag Color (Hex)</label>
              <div className="flex gap-2 items-center">
                <input 
                  type="color" 
                  value={tagColor}
                  onChange={(e) => setTagColor(e.target.value)}
                  className="bg-transparent w-8 h-8 rounded cursor-pointer"
                />
                <input 
                  type="text" 
                  value={tagColor}
                  onChange={(e) => setTagColor(e.target.value)}
                  className="bg-slate-950 border border-slate-850 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-2">
              <button type="button" onClick={() => setShowTagModal(false)} className="px-3.5 py-1.5 bg-slate-950 text-slate-400 rounded-lg text-xs font-bold transition">Cancel</button>
              <button type="submit" className="px-3.5 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold transition">Confirm</button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}
