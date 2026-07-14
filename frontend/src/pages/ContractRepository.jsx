import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  Search, Filter, List, Grid, Kanban, Plus, 
  Loader2, AlertCircle, Calendar, DollarSign, 
  MoreVertical, Check, Download, Trash2, ArrowUpDown,
  Tag, UserCheck, Shield, ChevronDown, CheckCircle2, ChevronRight, X
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const STATUS_OPTIONS = [
  "Draft", "InternalReview", "LegalReview", "Negotiation", 
  "PendingSignature", "PartiallyExecuted", "FullyExecuted", 
  "Expired", "Terminated", "Archived"
];

const CATEGORY_OPTIONS = [
  "NDA", "MSA", "SLA", "EmploymentAgreement", "ServiceAgreement", 
  "VendorAgreement", "LeaseAgreement", "LoanAgreement", "MOU", "Custom"
];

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

export default function ContractRepository() {
  const navigate = useNavigate();
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [total, setTotal] = useState(0);

  // Filters & State
  const [search, setSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [expiryDays, setExpiryDays] = useState("");
  const [valMin, setValMin] = useState("");
  const [valMax, setValMax] = useState("");
  const [hasOverdueObs, setHasOverdueObs] = useState(false);
  const [tagFilter, setTagFilter] = useState("");
  
  // View & Pagination
  const [viewMode, setViewMode] = useState("table"); // 'table' | 'grid' | 'kanban'
  const [sortBy, setSortBy] = useState("created_at");
  const [sortDir, setSortDir] = useState("desc");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);

  // Bulk Actions Selection
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    fetchContracts();
  }, [search, selectedStatuses, selectedCategories, expiryDays, valMin, valMax, hasOverdueObs, tagFilter, sortBy, sortDir, page]);

  const fetchContracts = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
        sort_by: sortBy,
        sort_dir: sortDir
      });

      if (search) params.append("search", search);
      if (selectedStatuses.length > 0) params.append("status", selectedStatuses.join(","));
      if (selectedCategories.length > 0) params.append("category", selectedCategories.join(","));
      if (expiryDays) params.append("expiring_in_days", expiryDays);
      if (valMin) params.append("value_min", valMin);
      if (valMax) params.append("value_max", valMax);
      if (hasOverdueObs) params.append("has_overdue_obligations", "true");
      if (tagFilter) params.append("tags", tagFilter);

      const res = await fetch(`${API_BASE}/management/contracts/?${params.toString()}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to fetch repository contracts.");
      const data = await res.json();
      setContracts(data.contracts || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(contracts.map(c => c.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id, checked) => {
    if (checked) {
      setSelectedIds(prev => [...prev, id]);
    } else {
      setSelectedIds(prev => prev.filter(item => item !== id));
    }
  };

  const toggleStatus = (status) => {
    setSelectedStatuses(prev => 
      prev.includes(status) ? prev.filter(s => s !== status) : [...prev, status]
    );
  };

  const toggleCategory = (cat) => {
    setSelectedCategories(prev => 
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    );
  };

  const clearAllFilters = () => {
    setSelectedStatuses([]);
    setSelectedCategories([]);
    setExpiryDays("");
    setValMin("");
    setValMax("");
    setHasOverdueObs(false);
    setTagFilter("");
    setSearch("");
  };

  const activeFiltersCount = 
    (selectedStatuses.length) + 
    (selectedCategories.length) + 
    (expiryDays ? 1 : 0) + 
    (valMin ? 1 : 0) + 
    (valMax ? 1 : 0) + 
    (hasOverdueObs ? 1 : 0) + 
    (tagFilter ? 1 : 0);

  return (
    <div className="flex-1 bg-[#070b13] p-8 overflow-y-auto max-h-screen text-slate-100">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white font-headline-md">Contract Repository</h1>
          <p className="text-xs text-slate-400 mt-1">Unified warehouse of all corporate covenants, NDAs, and agreements.</p>
        </div>
        <Link 
          to="/drafting/new"
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold text-sm transition flex items-center gap-2"
        >
          <Plus size={16} /> New Contract
        </Link>
      </div>

      {/* Power Search Bar & Controls */}
      <div className="flex flex-col md:flex-row gap-4 mb-6">
        <div className="flex-1 relative">
          <Search className="absolute left-4 top-3 text-slate-500" size={18} />
          <input 
            type="text"
            placeholder="Search across title, contract number, governing law, tags..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 bg-slate-900/40 border border-slate-800 rounded-xl text-sm focus:border-blue-500 focus:outline-none placeholder-slate-500 font-semibold"
          />
        </div>
        
        <div className="flex gap-2">
          <button 
            onClick={() => setShowFilters(!showFilters)}
            className={`px-4 py-2.5 border rounded-xl font-bold text-sm flex items-center gap-2 transition ${
              showFilters || activeFiltersCount > 0
                ? "bg-blue-600/10 border-blue-900/60 text-blue-400"
                : "bg-slate-900/40 border-slate-800 text-slate-350 hover:bg-slate-900"
            }`}
          >
            <Filter size={16} />
            Filters {activeFiltersCount > 0 && <span className="bg-blue-600 text-white text-xxs font-extrabold px-1.5 py-0.5 rounded-full">{activeFiltersCount}</span>}
          </button>

          <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-1 flex gap-1">
            {[
              { mode: "table", icon: <List size={16} /> },
              { mode: "grid", icon: <Grid size={16} /> },
              { mode: "kanban", icon: <Kanban size={16} /> }
            ].map((v) => (
              <button
                key={v.mode}
                onClick={() => setViewMode(v.mode)}
                className={`p-1.5 rounded-lg transition ${viewMode === v.mode ? "bg-slate-800 text-white" : "text-slate-500 hover:text-slate-300"}`}
              >
                {v.icon}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Advanced Filters Panel */}
      {showFilters && (
        <div className="bg-slate-900/30 border border-slate-800/80 rounded-2xl p-6 mb-6 flex flex-col gap-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            
            {/* Statuses */}
            <div>
              <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest block mb-3">Status</span>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_OPTIONS.map((status) => {
                  const isSel = selectedStatuses.includes(status);
                  return (
                    <button
                      key={status}
                      onClick={() => toggleStatus(status)}
                      className={`text-xxs px-2.5 py-1 rounded-full border transition font-bold ${
                        isSel 
                          ? "bg-blue-600/10 border-blue-800/40 text-blue-400" 
                          : "border-slate-800 text-slate-500 hover:border-slate-700 hover:text-slate-400"
                      }`}
                    >
                      {status}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Categories */}
            <div>
              <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest block mb-3">Category</span>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_OPTIONS.map((cat) => {
                  const isSel = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      onClick={() => toggleCategory(cat)}
                      className={`text-xxs px-2.5 py-1 rounded-full border transition font-bold ${
                        isSel 
                          ? "bg-blue-600/10 border-blue-800/40 text-blue-400" 
                          : "border-slate-800 text-slate-500 hover:border-slate-700 hover:text-slate-400"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Value range & expirations */}
            <div className="flex flex-col gap-4">
              <div>
                <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest block mb-2">Value Range (₹)</span>
                <div className="flex items-center gap-2">
                  <input 
                    type="number" 
                    placeholder="Min"
                    value={valMin}
                    onChange={(e) => setValMin(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-850 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none placeholder-slate-650"
                  />
                  <span className="text-slate-600">-</span>
                  <input 
                    type="number" 
                    placeholder="Max"
                    value={valMax}
                    onChange={(e) => setValMax(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-850 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none placeholder-slate-650"
                  />
                </div>
              </div>

              <div>
                <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest block mb-2">Expiration</span>
                <select
                  value={expiryDays}
                  onChange={(e) => setExpiryDays(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-850 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="">Any Date</option>
                  <option value="7">Expiring within 7 Days</option>
                  <option value="30">Expiring within 30 Days</option>
                  <option value="90">Expiring within 90 Days</option>
                </select>
              </div>
            </div>

            {/* Tags & Overdue Obligations */}
            <div className="flex flex-col gap-4">
              <div>
                <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest block mb-2">Tags</span>
                <input 
                  type="text" 
                  placeholder="e.g. Finance, Vendor"
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-850 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none placeholder-slate-650"
                />
              </div>

              <div className="flex items-center gap-3 mt-2 py-1">
                <input 
                  type="checkbox" 
                  id="overdue-obs-check"
                  checked={hasOverdueObs}
                  onChange={(e) => setHasOverdueObs(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded bg-slate-950 border-slate-800"
                />
                <label htmlFor="overdue-obs-check" className="text-xs font-bold text-slate-350 cursor-pointer select-none">
                  Has Overdue Obligations
                </label>
              </div>
            </div>

          </div>

          <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center">
            <span className="text-xxs text-slate-500 font-semibold">{total} matching results found.</span>
            <button 
              onClick={clearAllFilters}
              className="text-xxs font-bold text-slate-400 hover:text-white uppercase tracking-widest flex items-center gap-1 transition"
            >
              <X size={12} /> Clear All Filters
            </button>
          </div>
        </div>
      )}

      {/* Bulk Actions Panel */}
      {selectedIds.length > 0 && (
        <div className="bg-blue-600/10 border border-blue-900/60 rounded-xl px-4 py-3 mb-6 flex justify-between items-center">
          <span className="text-xs font-bold text-blue-400">{selectedIds.length} contracts selected.</span>
          <div className="flex gap-2">
            <button className="px-3 py-1 bg-slate-900 hover:bg-slate-850 text-slate-300 text-xxs font-bold rounded-lg border border-slate-800 transition">
              Assign to...
            </button>
            <button className="px-3 py-1 bg-slate-900 hover:bg-slate-850 text-slate-300 text-xxs font-bold rounded-lg border border-slate-800 transition">
              Add Tag
            </button>
            <button className="px-3 py-1 bg-slate-900 hover:bg-slate-850 text-slate-300 text-xxs font-bold rounded-lg border border-slate-800 transition">
              Download All
            </button>
            <button 
              onClick={() => setSelectedIds([])}
              className="p-1 text-slate-500 hover:text-slate-300 transition"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Loader */}
      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </div>
      ) : error ? (
        <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center max-w-md mx-auto my-10">
          <AlertCircle className="text-red-500 mx-auto mb-3" size={32} />
          <p className="text-sm font-semibold text-white">Error Loading Repository</p>
          <p className="text-xs text-slate-400 mt-1">{error}</p>
        </div>
      ) : (
        <>
          {/* Main Views */}
          {viewMode === "table" && renderTable(contracts, selectedIds, handleSelectAll, handleSelectOne, navigate)}
          {viewMode === "grid" && renderGrid(contracts, navigate)}
          {viewMode === "kanban" && renderKanban(contracts, navigate)}

          {/* Empty State */}
          {contracts.length === 0 && (
            <div className="py-16 text-center bg-slate-900/10 border border-slate-800/80 rounded-2xl">
              <CheckCircle2 size={36} className="text-slate-650 mx-auto mb-3" />
              <h4 className="text-sm font-bold text-white">No contracts found</h4>
              <p className="text-xs text-slate-400 max-w-xs mx-auto mt-1">Try modifying your filters or search keywords to display matching results.</p>
            </div>
          )}
        </>
      )}

    </div>
  );
}

function renderTable(contracts, selectedIds, handleSelectAll, handleSelectOne, navigate) {
  return (
    <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800/80 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
              <th className="py-3 px-4 w-10">
                <input 
                  type="checkbox" 
                  onChange={handleSelectAll}
                  checked={contracts.length > 0 && selectedIds.length === contracts.length}
                  className="w-4 h-4 accent-blue-600 rounded bg-slate-950 border-slate-800"
                />
              </th>
              <th className="py-3 px-4">Contract No</th>
              <th className="py-3 px-4">Title</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Counterparty</th>
              <th className="py-3 px-4 text-right">Value (₹)</th>
              <th className="py-3 px-4 text-center">Status</th>
              <th className="py-3 px-4">Expiry</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-850/40">
            {contracts.map((c) => (
              <tr key={c.id} className="hover:bg-slate-900/20 transition group">
                <td className="py-3.5 px-4">
                  <input 
                    type="checkbox" 
                    checked={selectedIds.includes(c.id)}
                    onChange={(e) => handleSelectOne(c.id, e.target.checked)}
                    className="w-4 h-4 accent-blue-600 rounded bg-slate-950 border-slate-800"
                  />
                </td>
                <td className="py-3.5 px-4 font-mono text-slate-500 text-[11px]">{c.contract_number}</td>
                <td className="py-3.5 px-4 font-bold text-white max-w-[200px] truncate">
                  <Link to={`/management/contracts/${c.id}`} className="hover:text-blue-400 transition">
                    {c.title}
                  </Link>
                  <div className="flex gap-1 mt-1">
                    {c.tags.slice(0, 2).map((t) => (
                      <span key={t.id} className="text-[9px] font-bold px-1.5 py-0.5 rounded border" style={{ backgroundColor: `${t.color}15`, borderColor: `${t.color}30`, color: t.color }}>
                        {t.name}
                      </span>
                    ))}
                    {c.tags.length > 2 && (
                      <span className="text-[9px] font-bold px-1 text-slate-500 mt-0.5">+{c.tags.length - 2} more</span>
                    )}
                  </div>
                </td>
                <td className="py-3.5 px-4 text-slate-400 font-semibold">{c.category}</td>
                <td className="py-3.5 px-4 text-slate-350">{c.counterparty}</td>
                <td className="py-3.5 px-4 text-right text-slate-200 font-bold">₹{c.contract_value.toLocaleString('en-IN')}</td>
                <td className="py-3.5 px-4 text-center">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${STATUS_COLORS[c.status] || "bg-slate-800"}`}>
                    {c.status}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-slate-400">
                  {c.expiry_date ? new Date(c.expiry_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short', year: 'numeric'}) : "N/A"}
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button 
                    onClick={() => navigate(`/management/contracts/${c.id}`)}
                    className="p-1 bg-slate-900 group-hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white rounded-lg transition inline-flex items-center"
                  >
                    <ChevronRight size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function renderGrid(contracts, navigate) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {contracts.map((c) => (
        <div key={c.id} className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-5 hover:border-slate-700 transition flex flex-col justify-between h-[210px]">
          <div>
            <div className="flex justify-between items-start gap-2 mb-2">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-950 border border-slate-850 text-slate-400 uppercase tracking-wide">{c.category}</span>
              <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full border uppercase ${STATUS_COLORS[c.status]}`}>{c.status}</span>
            </div>
            
            <h4 className="text-sm font-bold text-white hover:text-blue-400 transition cursor-pointer truncate" onClick={() => navigate(`/management/contracts/${c.id}`)}>
              {c.title}
            </h4>
            <p className="text-xxs font-semibold text-slate-500 mt-0.5">Counterparty: {c.counterparty}</p>
          </div>

          <div>
            <div className="text-lg font-bold text-slate-200 mb-2">₹{c.contract_value.toLocaleString('en-IN')}</div>
            <div className="flex justify-between items-center text-[10px] text-slate-500 border-t border-slate-800/60 pt-3">
              <span>Expires: {c.expiry_date ? new Date(c.expiry_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short'}) : "N/A"}</span>
              <button 
                onClick={() => navigate(`/management/contracts/${c.id}`)}
                className="px-3 py-1 bg-blue-900/30 hover:bg-blue-900/50 text-blue-400 rounded-lg text-xxs font-extrabold transition"
              >
                Manage
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function renderKanban(contracts, navigate) {
  const columns = {
    Draft: [],
    Review: [],
    Negotiation: [],
    PendingSignature: [],
    Executed: [],
    Archived: []
  };

  contracts.forEach((c) => {
    // Map status into Kanban buckets
    let col = "Draft";
    if (c.status === "InternalReview" || c.status === "LegalReview") col = "Review";
    else if (c.status === "Negotiation") col = "Negotiation";
    else if (c.status === "PendingSignature" || c.status === "PartiallyExecuted") col = "PendingSignature";
    else if (c.status === "FullyExecuted") col = "Executed";
    else if (c.status === "Expired" || c.status === "Terminated" || c.status === "Archived") col = "Archived";

    if (columns[col]) columns[col].push(c);
  });

  return (
    <div className="flex gap-4 overflow-x-auto pb-4 custom-scrollbar select-none">
      {Object.entries(columns).map(([colName, list]) => (
        <div key={colName} className="flex-1 min-w-[250px] bg-slate-900/20 border border-slate-850/60 rounded-2xl p-4 flex flex-col h-[500px]">
          <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-850">
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">{colName}</span>
            <span className="bg-slate-850 text-slate-400 text-xxs font-extrabold px-2 py-0.5 rounded-full">{list.length}</span>
          </div>

          <div className="flex-1 flex flex-col gap-3 overflow-y-auto custom-scrollbar pr-1">
            {list.map((c) => (
              <div 
                key={c.id} 
                onClick={() => navigate(`/management/contracts/${c.id}`)}
                className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-3 hover:border-slate-700 transition cursor-pointer"
              >
                <div className="text-[10px] text-slate-500 font-bold mb-1">{c.category}</div>
                <h5 className="text-xs font-bold text-white truncate">{c.title}</h5>
                <div className="flex justify-between items-center text-[10px] text-slate-400 mt-3 pt-2 border-t border-slate-850/40">
                  <span className="font-bold">₹{c.contract_value.toLocaleString('en-IN')}</span>
                  <span className="text-[9px] text-slate-500">{c.expiry_date ? new Date(c.expiry_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short'}) : "N/A"}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
