"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, RefreshCw, Calendar, Search, ChevronDown, Scale, AlertCircle, PlayCircle } from 'lucide-react';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { useToast } from '@/components/Toast';
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import PipelineStatusBadge from '@/components/court/PipelineStatusBadge';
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

export default function CourtBoardPage() {
  const router = useRouter();
  const { token, role, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const { showToast } = useToast();

  const [hearings, setHearings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<any>(null);
  const [courtCode, setCourtCode] = useState('SC');
  const [hearingDate, setHearingDate] = useState(new Date().toISOString().split('T')[0]);
  const [courtNumber, setCourtNumber] = useState('');
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);

  const isCollapsed = uiInitialized ? sidebarCollapsed : false;

  const authFetch = useCallback((url: string, opts: RequestInit = {}) => {
    return fetch(`${API_BASE}${url}`, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {}),
      },
    });
  }, [token]);

  const fetchLatestRun = useCallback(async () => {
    if (!token) return;
    try {
      const res = await authFetch('/cause-list/sync-runs');
      if (res.ok) {
        const data = await res.json();
        const runs = Array.isArray(data) ? data : (data.items || []);
        if (runs.length > 0) setLatestRun(runs[0]);
      }
    } catch {}
  }, [token, authFetch]);

  const fetchBoard = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ court_code: courtCode, hearing_date: hearingDate });
      if (courtNumber) params.append('court_number', courtNumber);
      const res = await authFetch(`/court-intelligence/cause-list?${params}`);
      if (!res.ok) throw new Error('Failed to load cause list');
      const data = await res.json();
      setHearings(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token, courtCode, hearingDate, courtNumber, authFetch]);

  useEffect(() => {
    initializeUI();
  }, [initializeUI]);

  useEffect(() => {
    if (authInitialized) {
      if (!token) {
        router.push("/login");
        return;
      }
      fetchBoard();
      fetchLatestRun();
    }
  }, [authInitialized, token, fetchBoard, fetchLatestRun, router]);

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
      showToast('Pipeline triggered — downloading cause lists…', 'sync', 'info');
      setTimeout(fetchLatestRun, 1500);
    } catch (e: any) {
      showToast(e.message, 'error', 'error');
    } finally {
      setSyncing(false);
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
            Today's Board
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

      <main className={`mt-16 p-gutter h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        {/* Pipeline Status Banner */}
        <PipelineStatusBadge run={latestRun} onDismiss={() => setLatestRun(null)} />

        {/* Filters and Actions Row */}
        <div className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/60 shadow-sm mb-md flex flex-wrap gap-sm items-center justify-between">
          <div className="flex flex-wrap gap-xs items-center">
            <div className="flex items-center gap-2 border border-outline-variant rounded-lg px-3 py-1.5 bg-white">
              <Scale size={14} className="text-slate-400" />
              <input
                value={courtCode}
                onChange={e => setCourtCode(e.target.value.toUpperCase())}
                placeholder="Court code (SC, DHC…)"
                className="bg-transparent text-xs text-slate-700 placeholder-slate-400 focus:outline-none w-32 border-none"
              />
            </div>
            <div className="flex items-center gap-2 border border-outline-variant rounded-lg px-3 py-1.5 bg-white">
              <Calendar size={14} className="text-slate-400" />
              <input
                type="date"
                value={hearingDate}
                onChange={e => setHearingDate(e.target.value)}
                className="bg-transparent text-xs text-slate-700 focus:outline-none border-none"
              />
            </div>
            <div className="flex items-center gap-2 border border-outline-variant rounded-lg px-3 py-1.5 bg-white">
              <ChevronDown size={14} className="text-slate-400" />
              <input
                value={courtNumber}
                onChange={e => setCourtNumber(e.target.value)}
                placeholder="Court No. (optional)"
                className="bg-transparent text-xs text-slate-700 placeholder-slate-400 focus:outline-none w-36 border-none"
              />
            </div>
            <div className="flex items-center gap-2 border border-outline-variant rounded-lg px-3 py-1.5 bg-white min-w-48">
              <Search size={14} className="text-slate-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Filter by case / party / judge…"
                className="bg-transparent text-xs text-slate-700 placeholder-slate-400 focus:outline-none w-full border-none"
              />
            </div>
            <button onClick={fetchBoard} className="px-4 py-1.5 bg-[#031635] text-white hover:bg-slate-800 rounded-lg text-xs font-bold transition">
              Apply Filters
            </button>
          </div>

          <div className="flex items-center gap-sm">
            <button
              onClick={handleManualSync}
              disabled={syncing}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-[#bd8a12] text-white hover:bg-[#a3760f] disabled:opacity-50 rounded-lg text-xs font-bold transition cursor-pointer"
            >
              {syncing ? <Loader2 size={13} className="animate-spin" /> : <PlayCircle size={13} />}
              Sync Today's List
            </button>
            <button
              onClick={fetchBoard}
              className="p-1.5 border border-outline-variant hover:bg-slate-100 rounded-lg text-slate-650 transition cursor-pointer"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="animate-spin text-[#031635]" size={36} />
          </div>
        ) : error ? (
          <div className="bg-error-container/30 border border-error/20 rounded-xl p-md text-center max-w-lg mx-auto mt-md">
            <AlertCircle className="text-error mx-auto mb-2" size={32} />
            <p className="text-on-error-container font-semibold text-sm">{error}</p>
            <button onClick={fetchBoard} className="mt-md px-4 py-2 bg-[#031635] text-white rounded-lg text-xs font-bold hover:bg-slate-800 transition">
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-slate-400 bg-white border border-outline-variant/60 rounded-xl">
            <Scale size={44} className="opacity-25 mb-xs text-primary" />
            <p className="text-sm font-semibold">No listings found for {courtCode} on {hearingDate}</p>
            <p className="text-xs mt-1">Try triggering a sync or adjusting filters</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-outline-variant/60 bg-white shadow-sm">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant bg-[#f5f3f6]">
                  {['Court No', 'Judge / Bench', 'Item', 'Case Number', 'Case Title', 'Stage', 'Status', 'Track'].map(h => (
                    <th key={h} className="px-4 py-3 text-xxs font-bold uppercase tracking-widest text-[#75777f]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row, i) => {
                  const c = row.case || {};
                  const matched = !!c.linked_matter_id;
                  return (
                    <tr
                      key={row.id || i}
                      className="border-b border-outline-variant/50 hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-4 py-3.5 font-bold text-slate-800">{row.court_number || '—'}</td>
                      <td className="px-4 py-3.5 text-slate-650 max-w-48 truncate">{row.judge || row.bench || '—'}</td>
                      <td className="px-4 py-3.5 text-slate-650 font-mono font-bold">{row.item_number ?? '—'}</td>
                      <td className="px-4 py-3.5">
                        {matched ? (
                          <button
                            onClick={() => router.push(`/court/cases/${c.id}`)}
                            className="font-mono font-bold text-blue-600 hover:text-blue-800 hover:underline transition flex items-center gap-1 bg-transparent border-none cursor-pointer p-0"
                          >
                            {c.case_number}
                            <span className="text-green-600 text-[10px] font-black" title="Case Matched">✓</span>
                          </button>
                        ) : (
                          <span className="font-mono text-slate-400">{c.case_number || '—'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 max-w-72 truncate">
                        <p className="text-slate-800 font-semibold">{c.title || (c.petitioner ? `${c.petitioner} v. ${c.respondent}` : '—')}</p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-650">{row.stage || '—'}</td>
                      <td className="px-4 py-3.5">
                        {matched && c.current_status ? (
                          <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_COLORS[c.current_status] || STATUS_COLORS.Unknown}`}>
                            {c.current_status}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[10px] bg-slate-50 px-2 py-0.5 border border-slate-200 rounded-full">Unmatched</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <CaseTrackingToggle
                          caseId={c.id}
                          initialTracked={c.tracked_by?.includes?.('me') || c.tracked}
                          disabled={!matched}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="px-4 py-3.5 border-t border-outline-variant bg-[#f5f3f6]/40 text-xxs text-[#75777f] font-semibold">
              {filtered.length} listing{filtered.length !== 1 ? 's' : ''} found · {courtCode} · {hearingDate}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
