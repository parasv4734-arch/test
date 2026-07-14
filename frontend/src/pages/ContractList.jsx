import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  Plus, Search, List, Kanban, Calendar, ArrowUpRight, ArrowDownRight,
  Loader2, Filter, AlertTriangle, Eye, Edit, Trash2, CalendarDays
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const STATUS_STAGES = [
  "Draft", "InternalReview", "LegalReview", "Negotiation", 
  "PendingSignature", "FullyExecuted"
];

const STATUS_COLORS = {
  Draft: "bg-slate-800/80 text-slate-300 border-slate-700/60",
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

export default function ContractList() {
  const navigate = useNavigate();
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [viewMode, setViewMode] = useState("table"); // 'table' | 'kanban'

  const fetchContracts = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const params = new URLSearchParams();
      if (statusFilter) params.append("status", statusFilter);
      if (categoryFilter) params.append("category", categoryFilter);
      if (search) params.append("search", search);

      const res = await fetch(`${API_BASE}/drafting/contracts/?${params.toString()}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load drafting contracts.");
      const data = await res.json();
      setContracts(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContracts();
  }, [statusFilter, categoryFilter, search]);

  // Handle drag and drop status transition
  const handleDragStart = (e, contractId) => {
    e.dataTransfer.setData("text/plain", contractId);
  };

  const handleDrop = async (e, targetStatus) => {
    e.preventDefault();
    const contractId = e.dataTransfer.getData("text/plain");
    if (!contractId) return;

    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/contracts/${contractId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ status: targetStatus, change_summary: `Status updated to ${targetStatus} via Kanban board.` })
      });
      if (res.ok) {
        // Refetch or update state
        fetchContracts();
      }
    } catch (err) {
      console.error("Failed to update status", err);
    }
  };

  // Stats computation
  const stats = {
    total: contracts.length,
    draft: contracts.filter(c => c.status === 'Draft').length,
    inReview: contracts.filter(c => c.status === 'InternalReview' || c.status === 'LegalReview').length,
    pendingSig: contracts.filter(c => c.status === 'PendingSignature').length,
    executed: contracts.filter(c => c.status === 'FullyExecuted' || c.status === 'PartiallyExecuted').length
  };

  const checkExpiryWarning = (expiryDateStr) => {
    if (!expiryDateStr) return false;
    const expiry = new Date(expiryDateStr);
    const now = new Date();
    const diff = (expiry - now) / (1000 * 60 * 60 * 24);
    return diff >= 0 && diff < 30;
  };

  const isExpired = (expiryDateStr) => {
    if (!expiryDateStr) return false;
    return new Date(expiryDateStr) < new Date();
  };

  return (
    <div className="flex-1 bg-[#070b13] p-6 md:p-10 flex flex-col gap-6 max-w-full">
      {/* Header */}
      <div className="flex justify-between items-center border-b border-slate-900 pb-5 shrink-0">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Drafting Directory</h1>
          <p className="text-slate-500 text-xs mt-1">Manage and track your active legal drafting transactions.</p>
        </div>
        <button
          onClick={() => navigate("/drafting/new")}
          className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-1.5 transition shadow-lg shadow-blue-500/10"
        >
          <Plus size={14} /> New Contract
        </button>
      </div>

      {/* STATS ROW */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 shrink-0 select-none">
        {[
          { label: "Total Transactions", val: stats.total, color: "text-blue-400" },
          { label: "Draft Stage", val: stats.draft, color: "text-slate-400" },
          { label: "In Review", val: stats.inReview, color: "text-indigo-400" },
          { label: "Pending Signatures", val: stats.pendingSig, color: "text-orange-400" },
          { label: "Executed Contracts", val: stats.executed, color: "text-green-400" }
        ].map((s, idx) => (
          <div key={idx} className="bg-slate-950 border border-slate-900 p-4 rounded-xl flex flex-col gap-1 hover:border-slate-800 transition">
            <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider">{s.label}</span>
            <span className={`text-2xl font-extrabold ${s.color} mt-1`}>{s.val}</span>
          </div>
        ))}
      </div>

      {/* FILTER ROW */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-950/40 border border-slate-900 p-4 rounded-xl shrink-0">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Search */}
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
            <input
              type="text"
              placeholder="Search contract number or title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-slate-900 border border-slate-850 rounded-xl pl-9 pr-4 py-2 w-full text-xs text-slate-200 focus:outline-none focus:border-blue-500 transition"
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-900 border border-slate-850 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {STATUS_STAGES.map(s => <option key={s} value={s}>{s}</option>)}
            <option value="PartiallyExecuted">PartiallyExecuted</option>
            <option value="Expired">Expired</option>
            <option value="Terminated">Terminated</option>
            <option value="Archived">Archived</option>
          </select>

          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-900 border border-slate-850 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none"
          >
            <option value="">All Categories</option>
            <option value="NDA">NDA</option>
            <option value="MSA">MSA</option>
            <option value="SLA">SLA</option>
            <option value="EmploymentAgreement">Employment</option>
            <option value="ServiceAgreement">Service Agreement</option>
          </select>
        </div>

        {/* View Toggle */}
        <div className="flex bg-slate-900 border border-slate-850 rounded-xl p-1 shrink-0 select-none">
          <button
            onClick={() => setViewMode("table")}
            className={`p-1.5 rounded-lg transition ${viewMode === 'table' ? "bg-blue-600 text-white shadow" : "text-slate-400 hover:text-slate-200"}`}
          >
            <List size={14} />
          </button>
          <button
            onClick={() => setViewMode("kanban")}
            className={`p-1.5 rounded-lg transition ${viewMode === 'kanban' ? "bg-blue-600 text-white shadow" : "text-slate-400 hover:text-slate-200"}`}
          >
            <Kanban size={14} />
          </button>
        </div>
      </div>

      {/* ERROR MESSAGE */}
      {error && (
        <div className="bg-red-950/40 border border-red-900/50 text-red-300 p-4 rounded-xl flex items-center gap-3">
          <AlertTriangle className="text-red-400" />
          <span className="text-xs">{error}</span>
        </div>
      )}

      {/* TABLE/KANBAN CONTENTS */}
      {loading ? (
        <div className="flex-1 flex justify-center items-center py-20">
          <Loader2 className="text-blue-500 animate-spin" size={32} />
        </div>
      ) : contracts.length === 0 ? (
        <div className="flex-1 border border-slate-900 bg-slate-950/10 rounded-2xl flex flex-col justify-center items-center py-24 text-slate-500 gap-2 shrink-0">
          <Plus size={28} className="text-slate-600" />
          <p className="text-sm font-semibold">No contracts found</p>
          <p className="text-xxs text-slate-600">Create a new draft or modify filters to get started.</p>
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW */
        <div className="flex-1 overflow-x-auto border border-slate-900 bg-slate-950/30 rounded-2xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-900 text-slate-400 font-bold bg-slate-950/60 select-none">
                <th className="p-4 w-28">Ref Number</th>
                <th className="p-4">Title</th>
                <th className="p-4 w-28">Category</th>
                <th className="p-4 w-36">Counterparty</th>
                <th className="p-4 w-32">Status</th>
                <th className="p-4 w-24">Created</th>
                <th className="p-4 w-28">Expiry</th>
                <th className="p-4 w-24 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => {
                const isWarn = checkExpiryWarning(c.expiry_date);
                const expired = isExpired(c.expiry_date);
                const counterparty = c.parties[1] ? c.parties[1].name : "N/A";
                return (
                  <tr key={c.id} className="border-b border-slate-900/60 hover:bg-slate-900/10 transition group text-slate-300">
                    <td className="p-4 font-mono font-bold text-slate-500">{c.contract_number}</td>
                    <td className="p-4 font-semibold text-slate-200 group-hover:text-blue-400 transition truncate max-w-xs">
                      <Link to={`/drafting/contracts/${c.id}`}>{c.title}</Link>
                    </td>
                    <td className="p-4">
                      <span className="bg-slate-900 text-slate-400 px-2 py-0.5 rounded border border-slate-850 font-semibold text-xxs uppercase">{c.category}</span>
                    </td>
                    <td className="p-4 truncate max-w-xxs">{counterparty}</td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold tracking-wider ${STATUS_COLORS[c.status] || STATUS_COLORS.Draft}`}>
                        {c.status}
                      </span>
                    </td>
                    <td className="p-4 text-slate-500 font-medium">
                      {new Date(c.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    </td>
                    <td className="p-4">
                      {c.expiry_date ? (
                        <span className={`flex items-center gap-1 font-bold ${expired ? "text-red-500" : isWarn ? "text-amber-500 animate-pulse" : "text-slate-500"}`}>
                          <CalendarDays size={12} />
                          {new Date(c.expiry_date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </span>
                      ) : (
                        <span className="text-slate-650">—</span>
                      )}
                    </td>
                    <td className="p-4 text-right flex items-center justify-end gap-2.5">
                      <Link to={`/drafting/contracts/${c.id}`} className="text-slate-500 hover:text-blue-400 transition" title="Open Drafting Studio">
                        <Edit size={14} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* KANBAN VIEW */
        <div className="flex-1 grid grid-cols-1 md:grid-cols-6 gap-4 overflow-x-auto min-w-[1200px] select-none pb-4">
          {STATUS_STAGES.map((colStatus) => {
            const colContracts = contracts.filter(c => c.status === colStatus);
            return (
              <div
                key={colStatus}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDrop(e, colStatus)}
                className="bg-slate-950/40 border border-slate-900/60 rounded-2xl p-4 flex flex-col gap-3 min-h-[400px] hover:border-slate-800 transition"
              >
                {/* Column Header */}
                <div className="flex justify-between items-center border-b border-slate-900 pb-2">
                  <h3 className="text-xs font-bold text-slate-200 truncate">{colStatus.replace("Review", " Review")}</h3>
                  <span className="bg-slate-900 border border-slate-850 px-1.5 py-0.5 rounded text-xxs font-bold text-slate-500">{colContracts.length}</span>
                </div>

                {/* Column Cards */}
                <div className="flex flex-col gap-3 flex-1 overflow-y-auto max-h-[500px] custom-scrollbar">
                  {colContracts.map((c) => {
                    const counterparty = c.parties[1] ? c.parties[1].name : "N/A";
                    const isWarn = checkExpiryWarning(c.expiry_date);
                    return (
                      <div
                        key={c.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, c.id)}
                        onClick={() => navigate(`/drafting/contracts/${c.id}`)}
                        className="bg-slate-900 border border-slate-850 hover:border-blue-500 rounded-xl p-3.5 flex flex-col gap-2.5 cursor-grab active:cursor-grabbing hover:bg-slate-900/50 transition hover:shadow-xl group"
                      >
                        <span className="text-[9px] font-mono text-slate-500 font-bold">{c.contract_number}</span>
                        <h4 className="text-xs font-bold text-slate-200 group-hover:text-blue-450 transition line-clamp-2">{c.title}</h4>
                        
                        <div className="flex flex-col gap-1 border-t border-slate-900 pt-2 text-[10px] text-slate-400">
                          <span className="truncate"><b>CP:</b> {counterparty}</span>
                          {c.expiry_date && (
                            <span className={`flex items-center gap-1 font-semibold ${isWarn ? "text-amber-500 animate-pulse" : "text-slate-500"}`}>
                              <Calendar size={10} /> Exp: {new Date(c.expiry_date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                            </span>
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
      )}
    </div>
  );
}
