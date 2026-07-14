"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Loader2, AlertCircle, Filter, ChevronDown, ChevronUp, ExternalLink, Scale, Link2 } from 'lucide-react';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import CaseTrackingToggle from '@/components/court/CaseTrackingToggle';

const API_BASE = "http://127.0.0.1:8000";

const STATUS_COLORS: Record<string, string> = {
  Pending: 'bg-blue-50 text-blue-700 border-blue-200',
  Disposed: 'bg-green-50 text-green-700 border-green-200',
  Adjourned: 'bg-amber-50 text-amber-700 border-amber-200',
  Reserved: 'bg-purple-50 text-purple-700 border-purple-200',
  PartHeard: 'bg-orange-50 text-orange-700 border-orange-200',
  Unknown: 'bg-slate-100 text-slate-500 border-slate-200',
};

const CASE_TYPES = ['WP', 'WP(C)', 'ARB.P', 'CRL.A', 'CS', 'FAO', 'CM', 'OMP', 'RFA'];
const STATUSES = ['Pending', 'Disposed', 'Adjourned', 'Reserved', 'PartHeard', 'Unknown'];

function formatDate(d: string) {
  if (!d) return null;
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function CourtSearchPage() {
  const router = useRouter();
  const { token, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({ court_code: '', case_type: '', status: '', hearing_from: '', hearing_to: '' });
  const [sort, setSort] = useState('relevance');
  const [offset, setOffset] = useState(0);
  const [matters, setMatters] = useState<any[]>([]);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const LIMIT = 20;

  const isCollapsed = uiInitialized ? sidebarCollapsed : false;

  useEffect(() => {
    initializeUI();
  }, [initializeUI]);

  // Fetch matters
  useEffect(() => {
    if (token) {
      fetch(`${API_BASE}/matters/`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.ok ? r.json() : [])
        .then(d => setMatters(Array.isArray(d) ? d : (d?.items || [])))
        .catch(() => {});
    }
  }, [token]);

  const doSearch = useCallback(async (q: string, f: typeof filters, off = 0) => {
    if (!token) return;
    if (!q.trim() && !f.court_code && !f.case_type && !f.status) {
      setResults(null);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({
        q,
        limit: LIMIT.toString(),
        offset: off.toString(),
        ...(f.court_code && { court_code: f.court_code }),
        ...(f.case_type && { case_type: f.case_type }),
        ...(f.status && { status: f.status }),
        ...(f.hearing_from && { hearing_from: f.hearing_from }),
        ...(f.hearing_to && { hearing_to: f.hearing_to }),
      });
      const res = await fetch(`${API_BASE}/court-intelligence/cases?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setResults(data?.items || []);
        setTotal(data?.total || 0);
        setOffset(off);
      }
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  const doSuggest = useCallback(async (q: string) => {
    if (!token || q.length < 2) {
      setSuggestions([]);
      return;
    }
    try {
      const params = new URLSearchParams({ q, limit: '6' });
      const res = await fetch(`${API_BASE}/court-intelligence/cases?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSuggestions(data?.items || []);
      }
    } catch {
      setSuggestions([]);
    }
  }, [token]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setQuery(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      doSuggest(v);
      setShowSuggestions(true);
    }, 300);
  };

  const handleSearch = () => {
    setShowSuggestions(false);
    doSearch(query, filters, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSearch();
    if (e.key === 'Escape') setShowSuggestions(false);
  };

  const setFilter = (key: keyof typeof filters, val: string) => {
    setFilters(f => ({ ...f, [key]: val }));
  };

  const clearFilters = () => {
    setFilters({ court_code: '', case_type: '', status: '', hearing_from: '', hearing_to: '' });
  };

  const hasFilters = Object.values(filters).some(Boolean);

  useEffect(() => {
    if (authInitialized && !token) {
      router.push('/login');
    }
  }, [authInitialized, token, router]);

  return (
    <>
      <header className={`fixed top-0 right-0 h-16 z-40 bg-surface border-b border-outline-variant flex justify-between items-center px-gutter shadow-sm transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm">
          <button
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs truncate">
            Case Search
          </h2>
        </div>
        <div className="flex items-center gap-md">
          <HeaderStopwatch />
          <div className="flex items-center gap-sm border-l border-outline-variant pl-md">
            <NotificationMenu />
            <ProfileMenu />
          </div>
        </div>
      </header>

      <main className={`mt-16 p-gutter h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`} onClick={() => setShowSuggestions(false)}>
        {/* Search Input Bar */}
        <div className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/60 shadow-sm mb-md" onClick={e => e.stopPropagation()}>
          <div className="flex gap-sm items-stretch">
            <div className="flex-1 relative">
              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={query}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                placeholder="Search by case number, party name, judge, advocate or keyword…"
                className="w-full h-11 pl-11 pr-4 border border-outline-variant rounded-xl text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-600 transition"
              />
              {/* Live suggestions */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-13 bg-white border border-outline-variant rounded-xl shadow-xl z-50 overflow-hidden">
                  {suggestions.map((s, i) => (
                    <button
                      key={s.id || i}
                      onClick={() => { router.push(`/court/cases/${s.id}`); setShowSuggestions(false); }}
                      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition text-left border-b border-outline-variant/40 last:border-0 bg-transparent cursor-pointer"
                    >
                      <span className="font-mono font-bold text-blue-600 text-xs shrink-0">{s.case_number}</span>
                      <span className="text-xxs px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-500 shrink-0">{s.court_code}</span>
                      <span className="text-slate-600 text-xs truncate flex-1">{s.petitioner} v. {s.respondent}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={handleSearch}
              className="px-6 h-11 bg-[#031635] text-white rounded-xl font-bold text-xs hover:bg-slate-800 transition shrink-0 cursor-pointer"
            >
              Search
            </button>
            <button
              onClick={() => setShowFilters(f => !f)}
              className={`flex items-center gap-2 px-4 h-11 rounded-xl font-bold text-xs transition border shrink-0 cursor-pointer ${hasFilters ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-[#f5f3f6] border-[#e4e2e5] text-slate-700 hover:bg-[#efedf0]'}`}
            >
              <Filter size={13} />
              Filters
              {showFilters ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>
        </div>

        {/* Collapsible Filters */}
        {showFilters && (
          <div className="mb-md bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-md shadow-sm flex flex-wrap gap-md">
            <div className="flex flex-col gap-1">
              <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Court Code</label>
              <input value={filters.court_code} onChange={e => setFilter('court_code', e.target.value.toUpperCase())}
                placeholder="SC, DHC, BHC…" className="border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none w-36" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Case Type</label>
              <select value={filters.case_type} onChange={e => setFilter('case_type', e.target.value)}
                className="border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none w-36 bg-white">
                <option value="">All types</option>
                {CASE_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Status</label>
              <select value={filters.status} onChange={e => setFilter('status', e.target.value)}
                className="border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none w-40 bg-white">
                <option value="">All statuses</option>
                {STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Hearing From</label>
              <input type="date" value={filters.hearing_from} onChange={e => setFilter('hearing_from', e.target.value)}
                className="border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Hearing To</label>
              <input type="date" value={filters.hearing_to} onChange={e => setFilter('hearing_to', e.target.value)}
                className="border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none" />
            </div>
            <div className="flex items-end gap-xs ml-auto">
              <button onClick={() => doSearch(query, filters, 0)}
                className="px-4 py-2 bg-[#031635] text-white rounded-lg text-xs font-bold hover:bg-slate-800 transition cursor-pointer">Apply</button>
              <button onClick={() => { clearFilters(); doSearch(query, { court_code: '', case_type: '', status: '', hearing_from: '', hearing_to: '' }, 0); }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition cursor-pointer">Clear</button>
            </div>
          </div>
        )}

        {/* Center illustration before search */}
        {results === null && !loading && (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400 bg-white border border-outline-variant/60 rounded-xl">
            <Scale size={48} className="opacity-20 mb-sm text-primary" />
            <div className="text-center">
              <p className="text-sm font-bold text-[#1b1b1e]">Search 10,000+ indexed cases</p>
              <p className="text-xs text-slate-500 mt-1">Enter a query, party name, or court code to retrieve full case files</p>
            </div>
            <div className="flex gap-sm mt-md">
              <button onClick={() => router.push('/court/tracking')}
                className="px-4 py-2 border border-outline-variant hover:bg-slate-55 bg-transparent rounded-lg text-xs font-bold text-slate-650 transition cursor-pointer">
                My Tracked Cases →
              </button>
              <button onClick={() => router.push('/court/board')}
                className="px-4 py-2 border border-outline-variant hover:bg-slate-55 bg-transparent rounded-lg text-xs font-bold text-slate-650 transition cursor-pointer">
                Today's Board →
              </button>
            </div>
          </div>
        )}

        {/* Loading placeholders */}
        {loading && (
          <div className="flex flex-col gap-sm">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-white border border-outline-variant/60 rounded-xl p-md animate-pulse h-32" />
            ))}
          </div>
        )}

        {/* Results view */}
        {!loading && results !== null && (
          <>
            <div className="flex items-center justify-between mb-sm">
              <p className="text-xs font-semibold text-slate-500">
                Found <span className="text-[#1b1b1e] font-bold">{total}</span> result{total !== 1 ? 's' : ''}
              </p>
              <select value={sort} onChange={e => setSort(e.target.value)}
                className="border border-outline-variant rounded-lg px-3 py-1 bg-white text-xs text-slate-600 focus:outline-none">
                <option value="relevance">Sort: Relevance</option>
                <option value="date">Sort: Date</option>
                <option value="court">Sort: Court</option>
              </select>
            </div>

            {results.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-slate-400 bg-white border border-outline-variant/60 rounded-xl">
                <AlertCircle size={32} className="opacity-35 mb-2 text-[#ba1a1a]" />
                <p className="font-semibold text-sm text-[#1b1b1e]">No cases matched your search</p>
                <p className="text-xs text-slate-500 mt-1">Check spelling or search for the case registry index number only</p>
              </div>
            ) : (
              <div className="flex flex-col gap-sm">
                {results.map((c, i) => (
                  <div key={c.id || i} className="bg-white border border-outline-variant/60 rounded-xl overflow-hidden hover:border-[#bd8a12] transition-all shadow-sm">
                    <div className="px-5 py-4 flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <span className="font-mono font-bold text-blue-700">{c.case_number}</span>
                          <span className="text-xxs px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-500 font-bold uppercase">{c.court_code}</span>
                          {c.current_status && (
                            <span className={`text-xxs px-2.5 py-0.5 rounded-full border font-bold ${STATUS_COLORS[c.current_status] || STATUS_COLORS.Unknown}`}>
                              {c.current_status}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-slate-800 truncate">{c.petitioner} v. {c.respondent}</p>
                      </div>
                      <CaseTrackingToggle caseId={c.id} initialTracked={c.tracked} showLabel />
                    </div>

                    <div className="px-5 pb-3.5 border-t border-outline-variant/40 pt-3 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-1.5 text-xs text-slate-600 bg-slate-50/[0.1]">
                      <div><span className="text-[#75777f] text-xxs font-semibold">Court</span><p className="text-slate-800 font-semibold mt-0.5">{c.court_code}</p></div>
                      <div><span className="text-[#75777f] text-xxs font-semibold">Judge / Bench</span><p className="text-slate-800 font-semibold mt-0.5 truncate">{c.current_judge || c.current_bench || '—'}</p></div>
                      <div><span className="text-[#75777f] text-xxs font-semibold">Next Hearing</span><p className={`font-semibold mt-0.5 ${c.next_hearing_date ? 'text-[#bd8a12]' : 'text-slate-400'}`}>{formatDate(c.next_hearing_date) || 'Not scheduled'}</p></div>
                      <div><span className="text-[#75777f] text-xxs font-semibold">Last Heard</span><p className="text-slate-800 font-semibold mt-0.5">{formatDate(c.last_heard_date) || '—'}</p></div>
                    </div>

                    <div className="px-5 py-3 border-t border-outline-variant/40 flex items-center gap-sm bg-slate-50/40">
                      <button onClick={() => router.push(`/court/cases/${c.id}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#031635] text-white hover:bg-slate-800 rounded-lg text-xs font-bold transition cursor-pointer border-none">
                        <ExternalLink size={11} /> View Full File
                      </button>
                      <div className="relative group ml-auto">
                        <button className="flex items-center gap-1.5 px-3 py-1.5 border border-outline-variant hover:bg-slate-100 text-slate-650 rounded-lg text-xs font-bold transition cursor-pointer bg-white">
                          <Link2 size={11} /> Link to Matter
                        </button>
                        {matters.length > 0 && (
                          <div className="hidden group-hover:block absolute right-0 bottom-full mb-1 w-56 bg-white border border-outline-variant rounded-lg shadow-xl z-20 max-h-48 overflow-y-auto">
                            {matters.map(m => (
                              <button key={m.id} className="w-full text-left px-3 py-2 text-xs text-slate-650 hover:bg-slate-50 transition truncate bg-transparent border-none cursor-pointer">
                                {m.title || m.name || m.id}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Pagination Controls */}
            {total > LIMIT && (
              <div className="flex items-center justify-center gap-md py-md mt-sm">
                <button disabled={offset === 0} onClick={() => doSearch(query, filters, Math.max(0, offset - LIMIT))}
                  className="px-4 py-2 border border-outline-variant hover:bg-slate-100 disabled:opacity-40 text-slate-700 bg-white rounded-lg text-xs font-bold transition cursor-pointer">
                  ← Prev
                </button>
                <span className="text-slate-500 text-xs">Page {Math.floor(offset / LIMIT) + 1} of {Math.ceil(total / LIMIT)}</span>
                <button disabled={offset + LIMIT >= total} onClick={() => doSearch(query, filters, offset + LIMIT)}
                  className="px-4 py-2 border border-outline-variant hover:bg-slate-100 disabled:opacity-40 text-slate-700 bg-white rounded-lg text-xs font-bold transition cursor-pointer">
                  Next →
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
