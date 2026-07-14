"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { apiFetch } from '@/lib/apiFetch';
import { 
  Plus, Search, List, Kanban, Calendar,
  Loader2, AlertTriangle, Edit, CalendarDays
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const STATUS_STAGES = [
  "Draft", "InternalReview", "LegalReview", "Negotiation", 
  "PendingSignature", "FullyExecuted"
];

const STATUS_COLORS: Record<string, string> = {
  Draft: "bg-slate-50 text-slate-600 border-slate-200",
  InternalReview: "bg-indigo-50 text-indigo-700 border-indigo-200",
  LegalReview: "bg-violet-50 text-violet-700 border-violet-200",
  Negotiation: "bg-amber-50 text-amber-700 border-amber-200",
  PendingSignature: "bg-orange-50 text-orange-700 border-orange-200",
  FullyExecuted: "bg-green-50 text-green-700 border-green-200",
  PartiallyExecuted: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Expired: "bg-rose-50 text-rose-700 border-rose-200",
  Terminated: "bg-red-50 text-red-700 border-red-200",
  Archived: "bg-slate-100 text-slate-600 border-slate-200"
};

export default function ContractList() {
  const router = useRouter();
  const { token } = useAuthStore();
  const { sidebarCollapsed } = useUIStore();
  const [mounted, setMounted] = useState(false);
  const [contracts, setContracts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isCollapsed = mounted ? sidebarCollapsed : false;

  
  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [viewMode, setViewMode] = useState("table"); // 'table' | 'kanban'

  const fetchContracts = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (statusFilter) params.append("status", statusFilter);
    if (categoryFilter) params.append("category", categoryFilter);
    if (search) params.append("search", search);
    const { data, error: err } = await apiFetch(`/drafting/contracts/?${params.toString()}`, { token: token ?? undefined });
    if (err) setError(err);
    else setContracts(data ?? []);
    setLoading(false);
  }, [token, statusFilter, categoryFilter, search]);

  useEffect(() => { fetchContracts(); }, [fetchContracts]);

  // Handle drag and drop status transition
  const handleDragStart = (e: React.DragEvent, contractId: string) => {
    e.dataTransfer.setData("text/plain", contractId);
  };

  const handleDrop = async (e: React.DragEvent, targetStatus: string) => {
    e.preventDefault();
    const contractId = e.dataTransfer.getData("text/plain");
    if (!contractId) return;
    await apiFetch(`/drafting/contracts/${contractId}`, {
      method: "PATCH",
      token: token ?? undefined,
      body: JSON.stringify({
        status: targetStatus,
        change_summary: `Status updated to ${targetStatus} via Kanban board.`
      })
    });
    fetchContracts();
  };

  // Stats computation
  const stats = {
    total: contracts.length,
    draft: contracts.filter(c => c.status === 'Draft').length,
    inReview: contracts.filter(c => c.status === 'InternalReview' || c.status === 'LegalReview').length,
    pendingSig: contracts.filter(c => c.status === 'PendingSignature').length,
    executed: contracts.filter(c => c.status === 'FullyExecuted' || c.status === 'PartiallyExecuted').length
  };

  const checkExpiryWarning = (expiryDateStr: string) => {
    if (!expiryDateStr) return false;
    const diff = new Date(expiryDateStr).getTime() - new Date().getTime();
    return diff > 0 && diff < 30 * 24 * 60 * 60 * 1000;
  };

  const isExpired = (expiryDateStr: string) => {
    if (!expiryDateStr) return false;
    return new Date(expiryDateStr) < new Date();
  };

  return (
    <div className={`flex-1 min-h-0 overflow-y-auto bg-[#fbf8fc] p-6 md:p-8 flex flex-col gap-5 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
      {/* Header */}
      <div className="flex justify-between items-center border-b border-[#e4e2e5] pb-5 shrink-0 select-none">
        <div>
          <h1 className="text-xl font-bold text-[#031635] tracking-tight">Drafting Directory</h1>
          <p className="text-[#75777f] text-xs mt-1">Manage and track your active legal drafting transactions.</p>
        </div>
        <button
          onClick={() => router.push("/drafting/new")}
          className="bg-[#031635] hover:bg-[#031635]/90 text-white font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-1.5 transition shadow-sm"
        >
          <Plus size={14} /> New Contract
        </button>
      </div>

      {/* STATS ROW */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 shrink-0 select-none">
        {[
          { label: "Total Transactions", val: stats.total, color: "text-[#031635]" },
          { label: "Draft Stage", val: stats.draft, color: "text-slate-500" },
          { label: "In Review", val: stats.inReview, color: "text-indigo-650" },
          { label: "Pending Signatures", val: stats.pendingSig, color: "text-orange-655" },
          { label: "Executed Contracts", val: stats.executed, color: "text-green-700" }
        ].map((s, idx) => (
          <div key={idx} className="bg-white border border-[#e4e2e5] p-4 rounded-xl flex flex-col gap-1 hover:shadow-sm transition">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{s.label}</span>
            <span className={`text-2xl font-extrabold ${s.color} mt-1`}>{s.val}</span>
          </div>
        ))}
      </div>

      {/* FILTER ROW */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white border border-[#e4e2e5] p-4 rounded-xl shrink-0 select-none">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Search */}
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search contract number or title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-white border border-[#e4e2e5] rounded-xl pl-9 pr-4 py-2 w-full text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635] transition"
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-white border border-[#e4e2e5] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none"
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
            className="bg-white border border-[#e4e2e5] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none"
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
        <div className="flex bg-slate-50 border border-[#e4e2e5] rounded-xl p-1 shrink-0">
          <button
            onClick={() => setViewMode("table")}
            className={`p-1.5 rounded-lg transition ${viewMode === 'table' ? "bg-[#031635] text-white" : "text-slate-400 hover:text-slate-700"}`}
          >
            <List size={14} />
          </button>
          <button
            onClick={() => setViewMode("kanban")}
            className={`p-1.5 rounded-lg transition ${viewMode === 'kanban' ? "bg-[#031635] text-white" : "text-slate-400 hover:text-slate-700"}`}
          >
            <Kanban size={14} />
          </button>
        </div>
      </div>

      {/* ERROR MESSAGE */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-xl flex items-center gap-3">
          <AlertTriangle className="text-rose-600" />
          <span className="text-xs">{error}</span>
        </div>
      )}

      {/* TABLE/KANBAN CONTENTS */}
      {loading ? (
        <div className="flex-1 flex justify-center items-center py-20">
          <Loader2 className="text-[#031635] animate-spin" size={32} />
        </div>
      ) : contracts.length === 0 ? (
        <div className="flex-1 border border-[#e4e2e5] bg-white rounded-2xl flex flex-col justify-center items-center py-24 text-slate-400 gap-2 shrink-0">
          <Plus size={28} className="text-slate-300" />
          <p className="text-sm font-semibold text-[#031635]">No contracts found</p>
          <p className="text-[10px] text-slate-455">Create a new draft or modify filters to get started.</p>
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW */
        <div className="flex-1 overflow-x-auto border border-[#e4e2e5] bg-white rounded-2xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#e4e2e5] text-slate-500 font-bold bg-slate-50 select-none">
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
                  <tr key={c.id} className="border-b border-[#e4e2e5] hover:bg-slate-50/50 transition group text-slate-700">
                    <td className="p-4 font-mono font-bold text-slate-500">{c.contract_number}</td>
                    <td className="p-4 font-semibold text-[#031635] group-hover:text-[#bd8a12] transition truncate max-w-xs">
                      <Link href={`/drafting/contracts/${c.id}`}>{c.title}</Link>
                    </td>
                    <td className="p-4">
                      <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded border border-[#e4e2e5] font-semibold text-[10px] uppercase">{c.category}</span>
                    </td>
                    <td className="p-4 truncate max-w-xxs">{counterparty}</td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded-full border text-[9px] font-bold tracking-wider ${STATUS_COLORS[c.status] || STATUS_COLORS.Draft}`}>
                        {c.status}
                      </span>
                    </td>
                    <td className="p-4 text-slate-500 font-medium">
                      {new Date(c.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    </td>
                    <td className="p-4">
                      {c.expiry_date ? (
                        <span className={`flex items-center gap-1 font-bold ${expired ? "text-rose-600" : isWarn ? "text-amber-600 animate-pulse" : "text-slate-500"}`}>
                          <CalendarDays size={12} />
                          {new Date(c.expiry_date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </span>
                      ) : (
                        <span className="text-slate-350">—</span>
                      )}
                    </td>
                    <td className="p-4 text-right flex items-center justify-end gap-2.5">
                      <Link href={`/drafting/contracts/${c.id}`} className="text-slate-400 hover:text-[#031635] transition" title="Open Drafting Studio">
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
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-4 min-w-max select-none">
          {STATUS_STAGES.map((colStatus) => {
            const colContracts = contracts.filter(c => c.status === colStatus);
            return (
              <div
                key={colStatus}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDrop(e, colStatus)}
                className="bg-white border border-[#e4e2e5] rounded-2xl p-4 flex flex-col gap-3 min-h-[400px] hover:shadow-sm transition"
              >
                {/* Column Header */}
                <div className="flex justify-between items-center border-b border-[#e4e2e5] pb-2">
                  <h3 className="text-xs font-bold text-[#031635] truncate">{colStatus.replace("Review", " Review")}</h3>
                  <span className="bg-slate-100 border border-[#e4e2e5] px-1.5 py-0.5 rounded text-[10px] font-bold text-slate-500">{colContracts.length}</span>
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
                        onClick={() => router.push(`/drafting/contracts/${c.id}`)}
                        className="bg-slate-50 border border-[#e4e2e5] hover:border-[#031635] rounded-xl p-3.5 flex flex-col gap-2.5 cursor-grab active:cursor-grabbing hover:bg-white transition hover:shadow-sm group"
                      >
                        <span className="text-[9px] font-mono text-slate-400 font-bold">{c.contract_number}</span>
                        <h4 className="text-xs font-bold text-[#031635] group-hover:text-[#bd8a12] transition line-clamp-2">{c.title}</h4>
                        
                        <div className="flex flex-col gap-1 border-t border-[#e4e2e5] pt-2 text-[10px] text-slate-500">
                          <span className="truncate"><b>CP:</b> {counterparty}</span>
                          {c.expiry_date && (
                            <span className={`flex items-center gap-1 font-semibold ${isWarn ? "text-amber-600 animate-pulse" : "text-slate-455"}`}>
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
        </div>
      )}
    </div>
  );
}
