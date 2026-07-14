import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Loader2, RefreshCw, Calendar, Search, ChevronDown,
  Scale, AlertCircle, PlayCircle
} from 'lucide-react';
import PipelineStatusBadge from '../components/PipelineStatusBadge';
import CaseTrackingToggle from '../components/CaseTrackingToggle';

const API_BASE = 'http://127.0.0.1:8000';

const STATUS_COLORS = {
  Pending: 'bg-blue-950/50 text-blue-300 border-blue-800/50',
  Disposed: 'bg-green-950/50 text-green-300 border-green-800/50',
  Adjourned: 'bg-amber-950/50 text-amber-300 border-amber-800/50',
  Reserved: 'bg-purple-950/50 text-purple-300 border-purple-800/50',
  PartHeard: 'bg-orange-950/50 text-orange-300 border-orange-800/50',
  Unknown: 'bg-slate-800/60 text-slate-400 border-slate-700/50',
};

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('lexdocx_token');
  return fetch(`${API_BASE}${url}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
}

export default function CourtBoard() {
  const navigate = useNavigate();
  const [hearings, setHearings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [latestRun, setLatestRun] = useState(null);
  const [courtCode, setCourtCode] = useState('SC');
  const [hearingDate, setHearingDate] = useState(new Date().toISOString().split('T')[0]);
  const [courtNumber, setCourtNumber] = useState('');
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState(null);

  // Raw cause list view state
  const [activeTab, setActiveTab] = useState('board');
  const [rawContent, setRawContent] = useState('');
  const [loadingRaw, setLoadingRaw] = useState(false);
  const [rawError, setRawError] = useState(null);
  const [listType, setListType] = useState('Main');

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchLatestRun = useCallback(async () => {
    try {
      const res = await authFetch('/cause-list/sync-runs?limit=1');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) setLatestRun(data[0]);
        else if (data?.items?.length > 0) setLatestRun(data.items[0]);
      }
    } catch {}
  }, []);

  const fetchBoard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ court_code: courtCode, hearing_date: hearingDate });
      if (courtNumber) params.append('court_number', courtNumber);
      const res = await authFetch(`/court-intelligence/cause-list?${params}`);
      if (!res.ok) throw new Error('Failed to load cause list');
      const data = await res.json();
      setHearings(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [courtCode, hearingDate, courtNumber]);

  const fetchRawContent = useCallback(async () => {
    setLoadingRaw(true);
    setRawError(null);
    try {
      const params = new URLSearchParams({ court_code: courtCode, hearing_date: hearingDate, list_type: listType });
      const res = await authFetch(`/court-intelligence/cause-list/raw?${params}`);
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error(`Raw cause list markdown not found for ${courtCode} (${listType}) on ${hearingDate}. Please trigger a Sync first.`);
        }
        throw new Error('Failed to load raw cause list');
      }
      const data = await res.json();
      setRawContent(data.content);
    } catch (e) {
      setRawError(e.message);
    } finally {
      setLoadingRaw(false);
    }
  }, [courtCode, hearingDate, listType]);

  useEffect(() => {
    fetchBoard();
    if (activeTab === 'raw') {
      fetchRawContent();
    }
    fetchLatestRun();
  }, [fetchBoard, fetchRawContent, fetchLatestRun, activeTab]);

  // Poll run status when running
  useEffect(() => {
    if (latestRun?.status !== 'Running') return;
    const interval = setInterval(fetchLatestRun, 5000);
    return () => clearInterval(interval);
  }, [latestRun?.status, fetchLatestRun]);

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const res = await authFetch('/court-intelligence/sync/trigger', {
        method: 'POST',
        body: JSON.stringify({ target_date: hearingDate }),
      });
      if (!res.ok) throw new Error('Sync trigger failed');
      showToast('Pipeline triggered — downloading cause lists…');
      setTimeout(fetchLatestRun, 1500);
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleApplyFilters = () => {
    if (activeTab === 'board') {
      fetchBoard();
    } else {
      fetchRawContent();
    }
  };

  const filtered = hearings.filter(row => {
    const q = search.toLowerCase();
    if (!q) return true;
    const c = row.case || {};
    return (
      (c.case_number || '').toLowerCase().includes(q) ||
      (c.title || '').toLowerCase().includes(q) ||
      (c.petitioner || '').toLowerCase().includes(q) ||
      (c.respondent || '').toLowerCase().includes(q) ||
      (row.judge || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 bg-[#070b13] p-6 md:p-8 overflow-y-auto max-h-screen text-slate-100">

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] border px-4 py-3 rounded-xl shadow-2xl text-sm font-semibold flex items-center gap-2 ${
          toast.type === 'success' ? 'bg-green-950/90 border-green-700 text-green-200' : 'bg-red-950/90 border-red-700 text-red-200'
        }`}>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Today's Court Board</h1>
          <p className="text-xs text-slate-500 mt-1">Live cause list from indexed courts</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleManualSync}
            disabled={syncing}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition"
          >
            {syncing ? <Loader2 size={14} className="animate-spin" /> : <PlayCircle size={14} />}
            Sync Now
          </button>
          <button
            onClick={fetchBoard}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* Pipeline Status Banner */}
      <PipelineStatusBadge run={latestRun} onDismiss={() => setLatestRun(null)} />

      {/* Tabs */}
      <div className="flex border-b border-slate-800/80 mb-6 gap-6">
        <button
          onClick={() => setActiveTab('board')}
          className={`pb-3 text-sm font-bold transition-all relative ${
            activeTab === 'board' ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Interactive Board
          {activeTab === 'board' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500 rounded-full" />}
        </button>
        <button
          onClick={() => {
            setActiveTab('raw');
            fetchRawContent();
          }}
          className={`pb-3 text-sm font-bold transition-all relative ${
            activeTab === 'raw' ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Raw Cause List (Markdown)
          {activeTab === 'raw' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500 rounded-full" />}
        </button>
      </div>

      {/* Filters Row */}
      <div className="flex flex-wrap gap-3 mb-6 items-center">
        <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2">
          <Scale size={14} className="text-slate-500" />
          <input
            value={courtCode}
            onChange={e => setCourtCode(e.target.value.toUpperCase())}
            placeholder="Court code (SC, DHC…)"
            className="bg-transparent text-sm text-slate-200 placeholder-slate-600 focus:outline-none w-32"
          />
        </div>
        <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2">
          <Calendar size={14} className="text-slate-500" />
          <input
            type="date"
            value={hearingDate}
            onChange={e => setHearingDate(e.target.value)}
            className="bg-transparent text-sm text-slate-200 focus:outline-none"
          />
        </div>
        {activeTab === 'board' && (
          <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2">
            <ChevronDown size={14} className="text-slate-500" />
            <input
              value={courtNumber}
              onChange={e => setCourtNumber(e.target.value)}
              placeholder="Court No. (optional)"
              className="bg-transparent text-sm text-slate-200 placeholder-slate-600 focus:outline-none w-36"
            />
          </div>
        )}
        {activeTab === 'board' && (
          <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 flex-1 min-w-48">
            <Search size={14} className="text-slate-500" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Filter by case / party / judge…"
              className="bg-transparent text-sm text-slate-200 placeholder-slate-600 focus:outline-none w-full"
            />
          </div>
        )}
        <button onClick={handleApplyFilters} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-bold transition">
          Apply
        </button>
      </div>

      {/* Tab Contents */}
      {activeTab === 'board' ? (
        loading ? (
          <div className="flex items-center justify-center h-48">
            <Loader2 className="animate-spin text-blue-500" size={32} />
          </div>
        ) : error ? (
          <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center">
            <AlertCircle className="text-red-400 mx-auto mb-2" size={28} />
            <p className="text-red-300 text-sm font-semibold">{error}</p>
            <button onClick={fetchBoard} className="mt-3 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition">
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-slate-500 gap-3">
            <Scale size={36} className="opacity-30" />
            <p className="text-sm font-semibold">No listings found for {courtCode} on {hearingDate}</p>
            <p className="text-xs">Try triggering a sync or adjusting the date</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800/60">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60">
                  <th className="text-left px-3 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500 w-10">SNo.</th>
                  <th className="text-left px-3 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500 w-16">Court No.</th>
                  <th className="text-left px-4 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500 w-44">Case No.</th>
                  <th className="text-left px-4 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500">Petitioner / Respondent</th>
                  <th className="text-left px-4 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500 w-44">Petitioner/Respondent Advocate</th>
                  <th className="text-left px-4 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500 w-36">Category</th>
                  <th className="text-left px-4 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500 w-24">Status</th>
                  <th className="text-left px-4 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500 w-16">Track</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row, i) => {
                  const c = row.case || {};
                  const matched = !!c.id;
                  const petitioner = c.petitioner || '';
                  const respondent = c.respondent || '';
                  const advocate = c.petitioner_advocate || '';
                  const category = row.stage || c.case_type || '—';
                  return (
                    <tr
                      key={row.id || i}
                      className={`border-b border-slate-800/50 hover:bg-slate-900/40 transition-colors ${matched ? 'hover:bg-blue-950/20' : ''}`}
                    >
                      {/* SNo */}
                      <td className="px-3 py-3 text-slate-500 font-mono text-center">{row.item_number ?? (i + 1)}</td>
                      {/* Court No */}
                      <td className="px-3 py-3 font-bold text-amber-400 text-center">{row.court_number || '—'}</td>
                      {/* Case No */}
                      <td className="px-4 py-3">
                        {matched ? (
                          <button
                            onClick={() => navigate(`/court/cases/${c.id}`)}
                            className="font-mono font-bold text-blue-400 hover:text-blue-300 hover:underline transition flex items-center gap-1 text-left"
                          >
                            <span className="leading-tight">{c.case_number}</span>
                            <span className="text-green-500 text-[9px] font-black flex-shrink-0">✓</span>
                          </button>
                        ) : (
                          <span className="font-mono text-slate-300 leading-tight block">{c.case_number || '—'}</span>
                        )}
                      </td>
                      {/* Petitioner / Respondent stacked */}
                      <td className="px-4 py-3 max-w-xs">
                        {petitioner ? (
                          <div className="space-y-0.5">
                            <p className="text-slate-100 font-semibold leading-tight">{petitioner}</p>
                            <p className="text-slate-500 text-[10px] italic leading-tight">Versus</p>
                            <p className="text-slate-300 leading-tight">{respondent || '—'}</p>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      {/* Petitioner/Respondent Advocate */}
                      <td className="px-4 py-3">
                        {advocate ? (
                          <span className="text-emerald-400 font-semibold leading-tight block">{advocate}</span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      {/* Category */}
                      <td className="px-4 py-3">
                        <span className="text-slate-400 text-[10px] leading-tight block">{category}</span>
                      </td>
                      {/* Status */}
                      <td className="px-4 py-3">
                        {c.current_status ? (
                          <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${STATUS_COLORS[c.current_status] || STATUS_COLORS.Unknown}`}>
                            {c.current_status}
                          </span>
                        ) : (
                          <span className="text-slate-600 text-[10px]">Unmatched</span>
                        )}
                      </td>
                      {/* Track */}
                      <td className="px-4 py-3">
                        <CaseTrackingToggle
                          caseId={c.id}
                          initialTracked={c.tracked_by?.includes?.('me')}
                          disabled={!matched}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="px-4 py-3 border-t border-slate-800 bg-slate-900/40 text-xxs text-slate-500 font-semibold">
              {filtered.length} listing{filtered.length !== 1 ? 's' : ''} · {courtCode} · {hearingDate}
            </div>
          </div>
        )

      ) : (
        /* Raw Markdown View */
        <div className="space-y-4">
          {courtCode === 'SC' && (
            <div className="flex gap-2 p-1 bg-slate-900/60 border border-slate-800 rounded-xl w-fit">
              {['Main', 'Supplementary'].map(type => (
                <button
                  key={type}
                  onClick={() => setListType(type)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                    listType === type
                      ? 'bg-blue-600 text-white shadow-lg'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {type} Matters
                </button>
              ))}
            </div>
          )}
          {loadingRaw ? (
            <div className="flex items-center justify-center h-48">
              <Loader2 className="animate-spin text-blue-500" size={32} />
            </div>
          ) : rawError ? (
            <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center">
              <AlertCircle className="text-red-400 mx-auto mb-2" size={28} />
              <p className="text-red-300 text-sm font-semibold">{rawError}</p>
              <button onClick={fetchRawContent} className="mt-3 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition">
                Retry
              </button>
            </div>
          ) : (
            <div className="bg-[#0b0f19] border border-slate-800/80 rounded-2xl p-6 font-mono text-xs overflow-x-auto text-slate-300 leading-relaxed max-h-[600px] overflow-y-auto whitespace-pre-wrap">
              {rawContent}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
