import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, Loader2, AlertCircle, Filter, X, ChevronDown,
  ChevronUp, ExternalLink, Scale, Link2
} from 'lucide-react';
import CaseTrackingToggle from '../components/CaseTrackingToggle';
import axiosInstance from '../api/axiosInstance';

const STATUS_COLORS = {
  Pending: 'bg-blue-950/50 text-blue-300 border-blue-800/50',
  Disposed: 'bg-green-950/50 text-green-300 border-green-800/50',
  Adjourned: 'bg-amber-950/50 text-amber-300 border-amber-800/50',
  Reserved: 'bg-purple-950/50 text-purple-300 border-purple-800/50',
  PartHeard: 'bg-orange-950/50 text-orange-300 border-orange-800/50',
  Unknown: 'bg-slate-800/60 text-slate-400 border-slate-700/50',
};

const CASE_TYPES = ['WP', 'WP(C)', 'ARB.P', 'CRL.A', 'CS', 'FAO', 'CM', 'OMP', 'RFA'];
const STATUSES = ['Pending', 'Disposed', 'Adjourned', 'Reserved', 'PartHeard', 'Unknown'];

function formatDate(d) {
  if (!d) return null;
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function CourtSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({ court_code: '', case_type: '', status: '', hearing_from: '', hearing_to: '' });
  const [sort, setSort] = useState('relevance');
  const [offset, setOffset] = useState(0);
  const [matters, setMatters] = useState([]);
  const [linkingCase, setLinkingCase] = useState(null);
  const debounceRef = useRef(null);
  const searchRef = useRef(null);
  const LIMIT = 20;

  // Fetch matters for "Link to Matter" dropdown
  useEffect(() => {
    const token = localStorage.getItem('lexdocx_token');
    fetch('http://127.0.0.1:8000/matters/', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.json() : [])
      .then(d => setMatters(Array.isArray(d) ? d : d?.items || []))
      .catch(() => {});
  }, []);

  const doSearch = useCallback(async (q, f, off = 0) => {
    if (!q.trim() && !f.court_code && !f.case_type && !f.status) { setResults(null); return; }
    setLoading(true);
    try {
      const params = { q, limit: LIMIT, offset: off, ...(f.court_code && { court_code: f.court_code }), ...(f.case_type && { case_type: f.case_type }), ...(f.status && { status: f.status }), ...(f.hearing_from && { hearing_from: f.hearing_from }), ...(f.hearing_to && { hearing_to: f.hearing_to }) };
      const { data } = await axiosInstance.get('/court-intelligence/cases', { params });
      setResults(data?.items || []);
      setTotal(data?.total || 0);
      setOffset(off);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const doSuggest = useCallback(async (q) => {
    if (q.length < 2) { setSuggestions([]); return; }
    try {
      const { data } = await axiosInstance.get('/court-intelligence/cases', { params: { q, limit: 6 } });
      setSuggestions(data?.items || []);
    } catch { setSuggestions([]); }
  }, []);

  const handleInputChange = (e) => {
    const v = e.target.value;
    setQuery(v);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      doSuggest(v);
      setShowSuggestions(true);
    }, 300);
  };

  const handleSearch = () => {
    setShowSuggestions(false);
    doSearch(query, filters, 0);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleSearch();
    if (e.key === 'Escape') setShowSuggestions(false);
  };

  const setFilter = (key, val) => setFilters(f => ({ ...f, [key]: val }));
  const clearFilters = () => setFilters({ court_code: '', case_type: '', status: '', hearing_from: '', hearing_to: '' });

  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div className="flex-1 bg-[#070b13] p-6 md:p-8 overflow-y-auto max-h-screen text-slate-100" onClick={() => setShowSuggestions(false)}>

      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Case Search</h1>
        <p className="text-xs text-slate-500 mt-1">Search across all indexed courts, hearings and orders</p>
      </div>

      {/* Search bar */}
      <div className="relative mb-4" onClick={e => e.stopPropagation()}>
        <div className="flex gap-3 items-stretch">
          <div className="flex-1 relative">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              ref={searchRef}
              value={query}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
              placeholder="Search by case number, party name, judge, advocate or keyword…"
              className="w-full h-12 pl-11 pr-4 bg-slate-900 border border-slate-700/80 rounded-2xl text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-600 transition"
            />
            {/* Live suggestions */}
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-14 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-40 overflow-hidden">
                {suggestions.map((s, i) => (
                  <button
                    key={s.id || i}
                    onClick={() => { navigate(`/court/cases/${s.id}`); setShowSuggestions(false); }}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-800 transition text-left border-b border-slate-800/60 last:border-0"
                  >
                    <span className="font-mono font-bold text-blue-400 text-xs shrink-0">{s.case_number}</span>
                    <span className="text-xxs px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-400 shrink-0">{s.court_code}</span>
                    <span className="text-slate-400 text-xs truncate">{s.petitioner} v. {s.respondent}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={handleSearch}
            className="px-6 h-12 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl font-bold text-sm transition shrink-0"
          >
            Search
          </button>
          <button
            onClick={() => setShowFilters(f => !f)}
            className={`flex items-center gap-2 px-4 h-12 rounded-2xl font-bold text-sm transition border shrink-0 ${hasFilters ? 'bg-blue-950/50 border-blue-700/60 text-blue-300' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'}`}
          >
            <Filter size={14} />
            Filters
            {hasFilters && <span className="text-xs bg-blue-600 text-white rounded-full w-4 h-4 flex items-center justify-center">!</span>}
            {showFilters ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* Advanced Filters */}
      {showFilters && (
        <div className="mb-6 bg-slate-900/60 border border-slate-800 rounded-2xl p-5 flex flex-wrap gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xxs font-bold uppercase tracking-widest text-slate-500">Court Code</label>
            <input value={filters.court_code} onChange={e => setFilter('court_code', e.target.value.toUpperCase())}
              placeholder="SC, DHC, BHC…" className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-600 transition w-36" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xxs font-bold uppercase tracking-widest text-slate-500">Case Type</label>
            <select value={filters.case_type} onChange={e => setFilter('case_type', e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition w-36">
              <option value="">All types</option>
              {CASE_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xxs font-bold uppercase tracking-widest text-slate-500">Status</label>
            <select value={filters.status} onChange={e => setFilter('status', e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition w-40">
              <option value="">All statuses</option>
              {STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xxs font-bold uppercase tracking-widest text-slate-500">Hearing From</label>
            <input type="date" value={filters.hearing_from} onChange={e => setFilter('hearing_from', e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xxs font-bold uppercase tracking-widest text-slate-500">Hearing To</label>
            <input type="date" value={filters.hearing_to} onChange={e => setFilter('hearing_to', e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition" />
          </div>
          <div className="flex items-end gap-2 ml-auto">
            <button onClick={() => { doSearch(query, filters, 0); }}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-bold transition">Apply</button>
            <button onClick={() => { clearFilters(); doSearch(query, {}, 0); }}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 rounded-xl text-sm font-bold transition">Clear All</button>
          </div>
        </div>
      )}

      {/* Before search */}
      {results === null && !loading && (
        <div className="flex flex-col items-center justify-center mt-24 gap-6 text-slate-500">
          <Scale size={52} className="opacity-20" />
          <div className="text-center">
            <p className="text-base font-bold text-slate-400">Search indexed court cases</p>
            <p className="text-sm mt-1">Enter a case number, party name, judge or keyword above</p>
          </div>
          <div className="flex gap-4 mt-2">
            <button onClick={() => navigate('/court/tracking')}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-semibold transition">
              My Tracked Cases →
            </button>
            <button onClick={() => navigate('/court/board')}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-semibold transition">
              Today's Board →
            </button>
          </div>
        </div>
      )}

      {/* Searching skeleton */}
      {loading && (
        <div className="flex flex-col gap-4 mt-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 animate-pulse h-32" />
          ))}
        </div>
      )}

      {/* Results */}
      {!loading && results !== null && (
        <>
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm font-semibold text-slate-300">
              <span className="text-white font-bold">{total}</span> result{total !== 1 ? 's' : ''}
              {query && <span className="text-slate-500"> for "<span className="text-slate-300">{query}</span>"</span>}
            </p>
            <select value={sort} onChange={e => setSort(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none">
              <option value="relevance">Sort: Relevance</option>
              <option value="date">Sort: Date</option>
              <option value="court">Sort: Court</option>
              <option value="case_number">Sort: Case Number</option>
            </select>
          </div>

          {results.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-slate-500 gap-3">
              <AlertCircle size={32} className="opacity-40" />
              <p className="font-semibold">No cases found for "{query}"</p>
              <div className="text-xs text-center text-slate-600 space-y-1">
                <p>• Check spelling or try just the case number</p>
                <p>• Try party name without "Ltd" or "Pvt"</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {results.map((c, i) => (
                <div key={c.id || i} className="bg-slate-900/50 border border-slate-800/60 rounded-2xl overflow-hidden hover:border-slate-700 transition-all">
                  {/* Card header */}
                  <div className="px-5 py-4 flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="font-mono font-bold text-blue-400">{c.case_number}</span>
                        <span className="text-xxs px-2 py-0.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-400 font-bold">{c.court_code}</span>
                        <span className={`text-xxs px-2 py-0.5 rounded-lg border font-bold ${STATUS_COLORS[c.current_status] || STATUS_COLORS.Unknown}`}>
                          {c.current_status || 'Unknown'}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-200 truncate">{c.petitioner} v. {c.respondent}</p>
                    </div>
                    <CaseTrackingToggle caseId={c.id} initialTracked={false} showLabel />
                  </div>

                  {/* Card body */}
                  <div className="px-5 pb-3 border-t border-slate-800/60 pt-3 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-1.5 text-xs">
                    <div><span className="text-slate-500">Court</span><p className="text-slate-300 font-semibold mt-0.5">{c.court_code}</p></div>
                    <div><span className="text-slate-500">Judge / Bench</span><p className="text-slate-300 font-semibold mt-0.5 truncate">{c.current_judge || c.current_bench || '—'}</p></div>
                    <div><span className="text-slate-500">Next Hearing</span><p className={`font-semibold mt-0.5 ${c.next_hearing_date ? 'text-amber-300' : 'text-slate-500'}`}>{formatDate(c.next_hearing_date) || 'Not scheduled'}</p></div>
                    <div><span className="text-slate-500">Last Heard</span><p className="text-slate-300 font-semibold mt-0.5">{formatDate(c.last_heard_date) || '—'}</p></div>
                  </div>

                  {/* Card footer */}
                  <div className="px-5 py-3 border-t border-slate-800/50 flex items-center gap-3 bg-slate-900/30">
                    <button onClick={() => navigate(`/court/cases/${c.id}`)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition">
                      <ExternalLink size={12} /> View Case
                    </button>
                    <CaseTrackingToggle caseId={c.id} initialTracked={false} showLabel />
                    {/* Link to Matter */}
                    <div className="relative group ml-auto">
                      <button className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition">
                        <Link2 size={12} /> Link to Matter
                        <ChevronDown size={10} />
                      </button>
                      {matters.length > 0 && (
                        <div className="hidden group-hover:block absolute right-0 bottom-full mb-1 w-56 bg-slate-900 border border-slate-700 rounded-xl shadow-xl z-20 max-h-48 overflow-y-auto">
                          {matters.map(m => (
                            <button key={m.id} className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 transition truncate">
                              {m.title || m.name || m.id}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {/* Pagination */}
              {total > LIMIT && (
                <div className="flex items-center justify-center gap-3 py-4">
                  <button disabled={offset === 0} onClick={() => doSearch(query, filters, Math.max(0, offset - LIMIT))}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 rounded-xl text-sm font-bold transition">
                    ← Previous
                  </button>
                  <span className="text-slate-500 text-sm">Page {Math.floor(offset / LIMIT) + 1} of {Math.ceil(total / LIMIT)}</span>
                  <button disabled={offset + LIMIT >= total} onClick={() => doSearch(query, filters, offset + LIMIT)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 rounded-xl text-sm font-bold transition">
                    Next →
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
