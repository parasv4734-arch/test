"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Loader2, AlertCircle, ChevronLeft, MoreHorizontal, Download,
  Bell, Link2, Calendar, Scale, FileText, Star, Activity,
  ChevronDown, ChevronUp, RefreshCw, Eye, ArrowRight,
  CheckCircle2, Clock, User2, Layers
} from 'lucide-react';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { useToast } from '@/components/Toast';
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import CaseTrackingToggle from '@/components/court/CaseTrackingToggle';

const API_BASE = "http://127.0.0.1:8000";

function formatDate(d: string) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function timeAgo(ts: string) {
  if (!ts) return '';
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return formatDate(ts);
}

const OUTCOME_COLOR: Record<string, string> = {
  Adjourned: 'bg-amber-500',
  'Order Passed': 'bg-blue-500',
  Disposed: 'bg-green-500',
  'Part Heard': 'bg-purple-500',
  Reserved: 'bg-indigo-500',
};

const STAGES = ['Admission', 'Notice', 'Counter', 'Arguments', 'Reserved', 'Decided'];

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-[#f5f3f6]/40 border border-outline-variant/60 rounded-xl p-4">
      <p className="text-xxs text-slate-500 font-bold uppercase tracking-widest mb-1">{label}</p>
      <p className="text-base font-bold text-[#1b1b1e]">{value ?? '—'}</p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}

function HearingTimeline({ caseId, token }: { caseId: string; token: string }) {
  const [hearings, setHearings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const LIMIT = 10;

  const loadHearings = useCallback(async (off = 0) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: LIMIT.toString(), offset: off.toString() });
      const res = await fetch(`${API_BASE}/court-intelligence/cases/${caseId}/hearings?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setHearings(Array.isArray(data) ? data : (data.items || []));
        setTotal(data.total || 0);
        setOffset(off);
      }
    } catch {}
    finally { setLoading(false); }
  }, [caseId, token]);

  useEffect(() => { loadHearings(); }, [loadHearings]);

  if (loading) return <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-blue-500" /></div>;

  return (
    <div>
      {hearings.length === 0 ? (
        <p className="text-slate-500 text-sm py-8 text-center bg-white border border-outline-variant/60 rounded-xl">No hearings recorded</p>
      ) : (
        <div className="relative pl-6">
          <div className="absolute left-2 top-0 bottom-0 w-px bg-outline-variant" />
          {hearings.map((h, i) => {
            const dot = OUTCOME_COLOR[h.outcome] || 'bg-slate-400';
            return (
              <div key={h.id || i} className="relative mb-6">
                <div className={`absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full border-2 border-white ${dot}`} />
                <div className="bg-white border border-outline-variant/60 rounded-xl p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="text-sm font-bold text-slate-800">{formatDate(h.hearing_date)}</span>
                    {h.outcome && (
                      <span className="text-xxs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 font-bold">{h.outcome}</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-655 space-y-1">
                    <p className="font-semibold text-slate-800">Court No. {h.court_number} · Item {h.item_number}</p>
                    {(h.judge || h.bench) && <p className="text-slate-500">{h.judge || h.bench}</p>}
                    {h.stage && <p className="text-slate-550">Stage: {h.stage}</p>}
                    {h.next_date && <p className="text-[#bd8a12] font-semibold">→ Next scheduled date: {formatDate(h.next_date)}</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {total > LIMIT && (
        <div className="flex justify-center gap-3 mt-4">
          <button disabled={offset === 0} onClick={() => loadHearings(Math.max(0, offset - LIMIT))}
            className="px-3 py-1.5 border border-outline-variant hover:bg-slate-100 disabled:opacity-40 text-slate-700 bg-white rounded-lg text-xs font-bold transition cursor-pointer">← Older</button>
          <button disabled={offset + LIMIT >= total} onClick={() => loadHearings(offset + LIMIT)}
            className="px-3 py-1.5 border border-outline-variant hover:bg-slate-100 disabled:opacity-40 text-slate-700 bg-white rounded-lg text-xs font-bold transition cursor-pointer">Newer →</button>
        </div>
      )}
    </div>
  );
}

function OrdersTab({ caseId, token }: { caseId: string; token: string }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  useEffect(() => {
    fetch(`${API_BASE}/court-intelligence/cases/${caseId}/orders`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.json() : [])
      .then(d => setOrders(Array.isArray(d) ? d : []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [caseId, token]);

  if (loading) return <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-blue-500" /></div>;

  if (orders.length === 0) return <p className="text-slate-500 text-sm py-8 text-center bg-white border border-outline-variant/60 rounded-xl">No orders available</p>;

  return (
    <div className="flex flex-col gap-4">
      {orders.map((o, i) => (
        <div key={o.id || i} className="bg-white border border-outline-variant/60 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 flex items-center justify-between border-b border-outline-variant/40">
            <span className="font-bold text-slate-800 text-sm">Order — {formatDate(o.order_date)}</span>
            <button className="flex items-center gap-1.5 px-3 py-1.5 border border-outline-variant hover:bg-slate-100 text-slate-700 bg-white rounded-lg text-xs font-bold transition cursor-pointer">
              <Download size={12} /> Download PDF
            </button>
          </div>
          <div className="px-5 py-4 space-y-3">
            {o.ai_summary && (
              <div>
                <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-1">AI summary analysis</p>
                <p className="text-xs text-slate-700 leading-relaxed bg-[#f5f3f6]/20 p-3 rounded-lg border border-outline-variant/40">{o.ai_summary}</p>
              </div>
            )}
            {o.key_directions?.length > 0 && (
              <div>
                <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-1">Directions & mandates</p>
                <ul className="space-y-1">
                  {o.key_directions.map((d: string, j: number) => (
                    <li key={j} className="flex items-start gap-2 text-xs text-slate-700">
                      <span className="text-blue-600 mt-0.5">•</span>{d}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {o.next_hearing && (
              <p className="text-xs text-[#bd8a12] font-semibold"><Calendar size={11} className="inline mr-1" />Next hearing scheduling: {formatDate(o.next_hearing)}</p>
            )}
            {o.raw_text && (
              <div>
                <button onClick={() => setExpanded(e => ({ ...e, [i]: !e[i] }))}
                  className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition font-semibold bg-transparent border-none cursor-pointer p-0">
                  {expanded[i] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  {expanded[i] ? 'Hide raw text' : 'Read full extracted text ▾'}
                </button>
                {expanded[i] && (
                  <div className="mt-3 bg-slate-900 border border-slate-950 rounded-xl p-4 max-h-64 overflow-y-auto">
                    <pre className="text-xs text-slate-350 whitespace-pre-wrap font-mono leading-relaxed">{o.raw_text}</pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function IntelligenceTab({ caseId, token, showToast }: { caseId: string; token: string; showToast: any }) {
  const [intel, setIntel] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/court-intelligence/cases/${caseId}/intelligence`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setIntel(await res.json());
      else setIntel(null);
    } catch { setIntel(null); }
    finally { setLoading(false); }
  }, [caseId, token]);

  useEffect(() => { load(); }, [load]);

  const generate = async () => {
    setGenerating(true);
    try {
      const res = await fetch(`${API_BASE}/court-intelligence/cases/${caseId}/intelligence/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error();
      showToast("Triggered AI intelligence analysis. Refreshing details...", "layers", "info");
      setTimeout(load, 3000);
    } catch {
      showToast("Failed to compile intelligence report.", "error", "error");
    } finally {
      setGenerating(false);
    }
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-blue-500" /></div>;

  if (!intel) return (
    <div className="flex flex-col items-center justify-center py-16 gap-4 bg-white border border-outline-variant/60 rounded-xl">
      <Layers size={40} className="text-slate-300" />
      <p className="text-slate-500 text-sm font-semibold">No case intelligence analysis exists yet</p>
      <button onClick={generate} disabled={generating}
        className="flex items-center gap-2 px-5 py-2.5 bg-[#031635] text-white hover:bg-slate-800 disabled:opacity-50 rounded-xl font-bold text-sm transition cursor-pointer border-none shadow-sm">
        {generating ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
        Generate Intelligence Report
      </button>
    </div>
  );

  const stageIdx = STAGES.indexOf(intel.stage_progression || intel.current_stage);

  return (
    <div className="space-y-6">
      {intel.ai_summary && (
        <div className="bg-blue-50/40 border border-blue-200 rounded-xl p-5 shadow-sm">
          <p className="text-xxs font-bold uppercase tracking-widest text-blue-800 mb-2">AI Summary & Findings</p>
          <p className="text-xs text-slate-700 leading-relaxed">{intel.ai_summary}</p>
        </div>
      )}

      {intel.current_position && (
        <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
          <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-2">Current Legal Position</p>
          <p className="text-xs text-slate-700 leading-relaxed">{intel.current_position}</p>
        </div>
      )}

      {/* Stepper */}
      <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
        <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-4">Stage Progression</p>
        <div className="flex items-center gap-0 overflow-x-auto pb-2">
          {STAGES.map((s, i) => (
            <React.Fragment key={s}>
              <div className={`flex flex-col items-center gap-1.5 shrink-0 ${i <= stageIdx ? 'opacity-100' : 'opacity-30'}`}>
                <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center text-[10px] font-bold ${i < stageIdx ? 'bg-green-600 border-green-500 text-white' : i === stageIdx ? 'bg-blue-600 border-blue-400 text-white animate-pulse' : 'bg-slate-100 border-slate-300 text-slate-400'}`}>
                  {i < stageIdx ? '✓' : i + 1}
                </div>
                <span className="text-xxs text-slate-500 font-semibold w-16 text-center leading-tight">{s}</span>
              </div>
              {i < STAGES.length - 1 && <div className={`flex-1 min-w-4 h-0.5 ${i < stageIdx ? 'bg-green-600' : 'bg-slate-200'}`} />}
            </React.Fragment>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {[
          { label: 'Total Hearings', value: intel.total_hearings },
          { label: 'Adjournments', value: `${intel.total_adjournments ?? '—'} (${intel.adjournment_rate ?? '—'}%)` },
          { label: 'Interim Orders', value: intel.interim_orders },
          { label: 'Avg Days Between', value: intel.avg_days_between ? `${intel.avg_days_between}d` : '—' },
          { label: 'Days Since Filed', value: intel.days_since_filed ? `${intel.days_since_filed}d` : '—' },
          { label: 'Bench Changes', value: intel.bench_changes ?? '—' },
        ].map((m, i) => (
          <div key={i} className="bg-white border border-outline-variant/60 rounded-xl p-3 shadow-sm">
            <p className="text-xxs text-slate-500 font-bold uppercase tracking-widest">{m.label}</p>
            <p className="text-sm font-bold text-slate-800 mt-1">{m.value ?? '—'}</p>
          </div>
        ))}
      </div>

      {intel.key_directions?.length > 0 && (
        <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
          <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-3">Key Directions</p>
          <ol className="space-y-2">
            {intel.key_directions.map((d: string, i: number) => (
              <li key={i} className="flex gap-2.5 text-xs text-slate-700">
                <span className="text-blue-600 font-bold shrink-0">{i + 1}.</span>{d}
              </li>
            ))}
          </ol>
        </div>
      )}

      {intel.risk_assessment && (
        <div className="bg-amber-50/40 border border-amber-200 rounded-xl p-5 shadow-sm">
          <p className="text-xxs font-bold uppercase tracking-widest text-amber-800 mb-2">Risk Assessment</p>
          <p className="text-xs text-slate-700 leading-relaxed">{intel.risk_assessment}</p>
        </div>
      )}

      <div className="flex justify-end">
        <button onClick={generate} disabled={generating}
          className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition font-semibold bg-transparent border-none cursor-pointer p-0">
          {generating ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          Recalculate AI Report
        </button>
      </div>
    </div>
  );
}

function ActivityFeed({ caseId, token }: { caseId: string; token: string }) {
  const [feed, setFeed] = useState<any[]>([]);

  const loadFeed = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/court-intelligence/cases/${caseId}/activity`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setFeed(await res.json());
      }
    } catch {}
  }, [caseId, token]);

  useEffect(() => {
    loadFeed();
    const iv = setInterval(loadFeed, 60000);
    return () => clearInterval(iv);
  }, [loadFeed]);

  const EVENT_ICONS: Record<string, string> = {
    cause_list_updated: '📅',
    order_uploaded: '📄',
    alert_sent: '✉️',
    status_changed: '🔄',
    viewed: '👁️',
    matter_linked: '⚖️',
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between mb-3 border-b border-outline-variant pb-2">
        <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Recent Activity</p>
        <button onClick={loadFeed} className="text-slate-400 hover:text-slate-655 transition bg-transparent border-none cursor-pointer"><RefreshCw size={12} /></button>
      </div>
      {feed.length === 0 ? (
        <p className="text-xs text-slate-400 py-4 text-center">No logged events yet</p>
      ) : (
        feed.slice(0, 15).map((e, i) => (
          <div key={i} className="flex items-start gap-2 py-2 border-b border-outline-variant/40 last:border-0">
            <span className="text-sm shrink-0 mt-0.5">{EVENT_ICONS[e.event_type] || '•'}</span>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-slate-700 leading-normal">{e.description}</p>
              <p className="text-xxs text-slate-400 mt-0.5">{timeAgo(e.created_at)}</p>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

export default function CaseDetailPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const { token, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const { showToast } = useToast();

  const [caseData, setCase] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState('hearings');
  const [matters, setMatters] = useState<any[]>([]);

  const isCollapsed = uiInitialized ? sidebarCollapsed : false;

  useEffect(() => {
    initializeUI();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (tabParam) setTab(tabParam);
    }
  }, [initializeUI]);

  // Fetch case details
  useEffect(() => {
    if (!token || !id) return;
    setLoading(true);
    setError(null);
    fetch(`${API_BASE}/court-intelligence/cases/${id}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(r => {
        if (!r.ok) throw new Error('Case registry file not found.');
        return r.json();
      })
      .then(d => setCase(d))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id, token]);

  // Fetch matters
  useEffect(() => {
    if (token) {
      fetch(`${API_BASE}/matters/`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.ok ? r.json() : [])
        .then(d => setMatters(Array.isArray(d) ? d : (d?.items || [])))
        .catch(() => {});
    }
  }, [token]);

  const handleLinkMatter = async (matterId: string) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/court-intelligence/cases/${id}/link-matter`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ matter_id: matterId })
      });
      if (!res.ok) throw new Error();
      showToast("Linked case to matter file successfully.", "check_circle", "success");
      // refresh
      const detailRes = await fetch(`${API_BASE}/court-intelligence/cases/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (detailRes.ok) setCase(await detailRes.json());
    } catch {
      showToast("Failed to link matter file.", "error", "error");
    }
  };

  if (loading) return (
    <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-white">
      <Loader2 className="animate-spin text-blue-500" size={36} />
    </div>
  );

  if (error || !caseData) return (
    <div className="flex-1 bg-surface-container-low/30 p-8 flex items-center justify-center">
      <div className="bg-error-container/20 border border-error/30 rounded-xl p-6 text-center max-w-md">
        <AlertCircle className="text-error mx-auto mb-3" size={32} />
        <p className="text-on-error-container font-semibold text-sm">{error || 'Case file not found'}</p>
        <button onClick={() => router.push('/court/search')} className="mt-4 px-4 py-2 bg-[#031635] text-white rounded-lg text-xs font-bold transition">← Search Index</button>
      </div>
    </div>
  );

  const c = caseData;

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
          <button onClick={() => router.back()} className="flex items-center gap-1.5 text-slate-500 hover:text-slate-800 text-xs transition bg-transparent border-none cursor-pointer font-semibold ml-xs">
            <ChevronLeft size={14} /> Back
          </button>
          <span className="text-slate-350">|</span>
          <h2 className="font-headline-md text-headline-md font-bold text-primary truncate max-w-sm">
            Case Detail File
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
        {/* Banner */}
        <div className="bg-white border border-outline-variant/60 rounded-xl p-5 mb-md shadow-sm">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <span className="font-mono text-lg font-bold text-slate-800">{c.case_number}</span>
                <span className="text-xxs px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-500 font-bold uppercase">{c.court_code}</span>
                {c.case_type && <span className="text-xxs px-2.5 py-0.5 bg-blue-50 border border-blue-200 text-blue-800 rounded-full font-bold">{c.case_type}</span>}
                {c.current_status && <span className="text-xxs px-2.5 py-0.5 bg-green-50 border border-green-200 text-green-850 rounded-full font-bold">{c.current_status}</span>}
              </div>
              <h3 className="text-sm font-bold text-slate-800">{c.petitioner} v. {c.respondent}</h3>
            </div>
            <div className="flex items-center gap-2">
              <CaseTrackingToggle caseId={id} initialTracked={c.tracked} showLabel />
              <button className="p-1.5 border border-outline-variant hover:bg-slate-100 rounded-lg text-slate-500 transition bg-transparent cursor-pointer"><MoreHorizontal size={14} /></button>
            </div>
          </div>
        </div>

        {/* Key Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-md mb-md">
          <StatCard label="Next Hearing" value={formatDate(c.next_hearing_date) || 'Not scheduled'} />
          <StatCard label="Total Hearings" value={c.total_hearings || 0} />
          <StatCard label="Current Judge" value={c.current_judge || c.current_bench || '—'} />
          <StatCard label="Case Year" value={c.case_year || '—'} />
        </div>

        {/* 3 Column Content Area */}
        <div className="flex flex-col md:flex-row gap-md items-stretch">
          {/* Column 1: Info Panel */}
          <div className="w-full md:w-64 shrink-0 bg-white border border-outline-variant/60 rounded-xl p-4 space-y-5 shadow-sm">
            <div>
              <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-2">Parties</p>
              <div className="space-y-2 text-xs">
                <div>
                  <span className="text-xxs text-slate-400 font-bold uppercase">Petitioner</span>
                  <p className="font-semibold text-slate-700 mt-0.5 leading-snug">{c.petitioner || '—'}</p>
                </div>
                <div>
                  <span className="text-xxs text-slate-400 font-bold uppercase">Respondent</span>
                  <p className="font-semibold text-slate-700 mt-0.5 leading-snug">{c.respondent || '—'}</p>
                </div>
              </div>
            </div>

            <div>
              <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-2">Registry Details</p>
              <div className="space-y-1.5 text-xs text-slate-655">
                <div className="flex justify-between"><span className="text-slate-450">Court</span><span className="text-slate-800 font-semibold">{c.court_code}</span></div>
                {c.current_bench && <div className="flex justify-between"><span className="text-slate-450">Bench</span><span className="text-slate-850 font-semibold truncate max-w-32">{c.current_bench}</span></div>}
                {c.case_year && <div className="flex justify-between"><span className="text-slate-450">Year</span><span className="text-slate-850 font-semibold">{c.case_year}</span></div>}
              </div>
            </div>

            <div>
              <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-2">Linked Matter File</p>
              {c.linked_matter ? (
                <div className="bg-[#f5f3f6] border border-outline-variant rounded-lg p-2.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 truncate flex-1 mr-1">{c.linked_matter.title || c.linked_matter.name}</span>
                  <Link2 size={12} className="text-blue-500 shrink-0" />
                </div>
              ) : (
                <div className="relative group">
                  <button className="w-full flex items-center justify-between px-3 py-1.5 border border-outline-variant hover:bg-slate-100 text-slate-500 rounded-lg text-xs font-bold transition bg-white cursor-pointer">
                    <span>Link to a Matter</span>
                    <ChevronDown size={11} />
                  </button>
                  {matters.length > 0 && (
                    <div className="hidden group-hover:block absolute left-0 right-0 top-full mt-1 bg-white border border-outline-variant rounded-lg shadow-xl z-20 max-h-36 overflow-y-auto">
                      {matters.map(m => (
                        <button key={m.id} onClick={() => handleLinkMatter(m.id)}
                          className="w-full text-left px-3 py-2 text-xs text-slate-650 hover:bg-slate-50 transition truncate bg-transparent border-none cursor-pointer">
                          {m.title || m.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Column 2: Center Tabs Content */}
          <div className="flex-1 min-w-0 bg-transparent flex flex-col">
            <div className="flex border-b border-outline-variant mb-4 overflow-x-auto gap-xs pb-1">
              {[
                { id: 'hearings', label: 'Hearings History' },
                { id: 'orders', label: 'Extracted Orders' },
                { id: 'intelligence', label: 'AI Intelligence Report' }
              ].map(t => (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className={`px-4 py-2 text-xs font-bold border-b-2 bg-transparent cursor-pointer transition-all ${tab === t.id ? 'border-[#bd8a12] text-[#bd8a12] font-black' : 'border-transparent text-slate-400 hover:text-slate-655'}`}>
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1">
              {tab === 'hearings' && token && <HearingTimeline caseId={id} token={token} />}
              {tab === 'orders' && token && <OrdersTab caseId={id} token={token} />}
              {tab === 'intelligence' && token && <IntelligenceTab caseId={id} token={token} showToast={showToast} />}
            </div>
          </div>

          {/* Column 3: Activity & Tracking */}
          <div className="w-full md:w-64 shrink-0 bg-white border border-outline-variant/60 rounded-xl p-4 shadow-sm h-fit">
            {token && <ActivityFeed caseId={id} token={token} />}
          </div>
        </div>
      </main>
    </>
  );
}
