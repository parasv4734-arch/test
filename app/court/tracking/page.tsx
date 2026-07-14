"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Star, AlertCircle, Calendar, Scale, ChevronDown, ChevronUp, X, Bell, Clock, ExternalLink, CheckCircle2 } from 'lucide-react';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { useToast } from '@/components/Toast';
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import HeaderStopwatch from "@/components/HeaderStopwatch";

const API_BASE = "http://127.0.0.1:8000";

function formatDate(d: string) {
  if (!d) return null;
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysUntil(dateStr: string) {
  if (!dateStr) return null;
  const diff = Math.floor((new Date(dateStr).getTime() - Date.now()) / 86400000);
  return diff;
}

function getBorderColor(nextDate: string) {
  if (!nextDate) return 'border-l-slate-300';
  const d = daysUntil(nextDate);
  if (d === 0) return 'border-l-red-500';
  if (d !== null && d > 0 && d <= 7) return 'border-l-amber-500';
  return 'border-l-blue-400';
}

function getBgColor(nextDate: string) {
  if (!nextDate) return '';
  const d = daysUntil(nextDate);
  if (d === 0) return 'bg-red-50/10';
  if (d !== null && d > 0 && d <= 7) return 'bg-amber-50/10';
  return '';
}

function StatCard({ icon, label, value, color = 'text-blue-500' }: { icon: React.ReactNode; label: string; value: string | number; color?: string }) {
  return (
    <div className="bg-white border border-outline-variant/60 rounded-xl p-4 flex flex-col gap-2 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">{label}</span>
        <span className={color}>{icon}</span>
      </div>
      <span className="text-xl font-bold text-[#1b1b1e]">{value ?? '—'}</span>
    </div>
  );
}

function HearingRow({ h }: { h: any }) {
  return (
    <div className="flex items-start gap-3 border-b border-outline-variant/40 py-2.5 last:border-0 text-xs">
      <div className="w-24 shrink-0 text-slate-500 font-semibold">{formatDate(h.hearing_date)}</div>
      <div className="flex-1 min-w-0">
        <p className="text-slate-700 font-semibold">Ct. {h.court_number} · Item {h.item_number}</p>
        <p className="text-slate-400 text-xxs truncate mt-0.5">{h.judge || h.bench || ''}</p>
      </div>
      <div className="text-right shrink-0">
        <span className="text-slate-550">{h.stage || ''}</span>
        {h.outcome && <p className="text-slate-400 text-xxs truncate mt-0.5 max-w-40">{h.outcome}</p>}
      </div>
    </div>
  );
}

function CaseCard({ tracker, onUntrack }: { tracker: any; onUntrack: (id: string) => void }) {
  const router = useRouter();
  const { showToast } = useToast();
  const { token } = useAuthStore();
  const { case: c, tracker_id, notify_email, last_notified_at } = tracker;
  const [expanded, setExpanded] = useState(false);
  const [hearings, setHearings] = useState<any[] | null>(null);
  const [loadingH, setLoadingH] = useState(false);
  const [untracking, setUntracking] = useState(false);

  const fetchHearings = async () => {
    if (hearings || !token) return;
    setLoadingH(true);
    try {
      const res = await fetch(`${API_BASE}/court-intelligence/cases/${c.id}/hearings?limit=5`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setHearings(Array.isArray(data) ? data : (data.items || []));
      }
    } catch {
      setHearings([]);
    } finally {
      setLoadingH(false);
    }
  };

  const handleExpand = () => {
    if (!expanded) fetchHearings();
    setExpanded(e => !e);
  };

  const handleUntrack = async () => {
    if (!token || !window.confirm(`Are you sure you want to stop tracking "${c.case_number}"?`)) return;
    setUntracking(true);
    try {
      const res = await fetch(`${API_BASE}/court-intelligence/cases/${c.id}/track`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error();
      showToast("Case untracked successfully.", "star", "info");
      onUntrack(tracker_id);
    } catch {
      setUntracking(false);
      showToast("Failed to untrack case.", "error", "error");
    }
  };

  return (
    <div className={`border border-outline-variant/60 border-l-4 rounded-xl overflow-hidden bg-white shadow-sm transition-all ${getBorderColor(c.next_hearing_date)} ${getBgColor(c.next_hearing_date)}`}>
      <div className="px-5 py-4">
        <div className="flex items-start gap-3">
          <Star size={16} className="text-amber-500 fill-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="font-mono font-bold text-blue-700 text-sm">{c.case_number}</span>
              <span className="text-xxs px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-500 font-bold uppercase">{c.court_code}</span>
              {c.current_status && (
                <span className="text-xxs px-2.5 py-0.5 bg-blue-50 border border-blue-200 text-blue-800 rounded-full font-bold">{c.current_status}</span>
              )}
            </div>
            <p className="text-sm font-bold text-slate-800 truncate">{c.title || c.case_number}</p>
          </div>
          <button onClick={handleUntrack} disabled={untracking}
            className="shrink-0 p-1 text-slate-400 hover:text-rose-600 transition bg-transparent border-none cursor-pointer">
            {untracking ? <Loader2 size={13} className="animate-spin" /> : <X size={14} />}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-4 text-xs pl-7">
          {c.next_hearing_date && (
            <span className="flex items-center gap-1 text-[#bd8a12] font-semibold">
              <Calendar size={11} /> Next: {formatDate(c.next_hearing_date)}
              {daysUntil(c.next_hearing_date) === 0 && <span className="text-red-600 font-bold ml-1">TODAY</span>}
              {daysUntil(c.next_hearing_date) !== null && daysUntil(c.next_hearing_date)! > 0 && daysUntil(c.next_hearing_date)! <= 7 && <span className="text-amber-600 font-bold ml-1">THIS WEEK</span>}
            </span>
          )}
          {c.current_bench && (
            <span className="flex items-center gap-1 text-slate-500">
              <Scale size={11} /> {c.current_bench}
            </span>
          )}
          {notify_email && (
            <span className="flex items-center gap-1 text-slate-500">
              <Bell size={11} /> Email Alerts enabled
            </span>
          )}
          {last_notified_at && (
            <span className="flex items-center gap-1 text-slate-400">
              <Clock size={11} /> Notified {formatDate(last_notified_at)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 mt-3.5 pl-7">
          <button onClick={handleExpand}
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition font-semibold bg-transparent border-none cursor-pointer p-0">
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {expanded ? 'Collapse Logs' : 'Recent Timeline'}
          </button>
          <button onClick={() => router.push(`/court/cases/${c.id}`)}
            className="flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 transition font-semibold bg-transparent border-none cursor-pointer p-0">
            <ExternalLink size={12} /> Full Case File
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-outline-variant/40 bg-slate-50/[0.15]">
          <div className="px-5 pt-4 pb-3">
            <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-2">Hearing History</p>
            {loadingH ? (
              <div className="flex justify-center py-4"><Loader2 size={16} className="animate-spin text-blue-500" /></div>
            ) : hearings?.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">No hearings logged in pipeline yet</p>
            ) : (
              hearings?.map((h, idx) => <HearingRow key={h.id || idx} h={h} />)
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TrackedCasesPage() {
  const router = useRouter();
  const { token, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();

  const [trackers, setTrackers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'today' | 'week' | 'recent'>('all');

  const isCollapsed = uiInitialized ? sidebarCollapsed : false;

  const fetchTracked = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/court-intelligence/my-cases`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to load tracked cases');
      const data = await res.json();
      setTrackers(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    initializeUI();
  }, [initializeUI]);

  useEffect(() => {
    if (authInitialized) {
      if (!token) {
        router.push('/login');
        return;
      }
      fetchTracked();
    }
  }, [authInitialized, token, fetchTracked, router]);

  const handleUntrack = (tracker_id: string) => {
    setTrackers(prev => prev.filter(t => t.tracker_id !== tracker_id));
  };

  const today = new Date().toISOString().split('T')[0];
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];

  const todayList = trackers.filter(t => t.case.next_hearing_date === today);
  const weekList = trackers.filter(t => t.case.next_hearing_date && t.case.next_hearing_date <= nextWeek && t.case.next_hearing_date >= today);
  const recentList = [...trackers].sort((a, b) => new Date(b.case.last_heard_date || 0).getTime() - new Date(a.case.last_heard_date || 0).getTime()).slice(0, 10);

  const byTab = {
    all: trackers,
    today: todayList,
    week: weekList,
    recent: recentList
  };

  const current = byTab[activeTab] || [];

  if (loading) return (
    <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-white">
      <Loader2 className="animate-spin text-blue-500" size={36} />
    </div>
  );

  if (error) return (
    <div className="flex-1 bg-surface-container-low/30 p-8 flex items-center justify-center">
      <div className="bg-error-container/20 border border-error/30 rounded-xl p-6 text-center max-w-md">
        <AlertCircle className="text-error mx-auto mb-3" size={32} />
        <p className="text-on-error-container font-semibold text-sm">{error}</p>
        <button onClick={fetchTracked} className="mt-4 px-4 py-2 bg-[#031635] text-white rounded-lg text-xs font-bold transition">Retry</button>
      </div>
    </div>
  );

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
            Tracked Cases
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
        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-md mb-md">
          <StatCard icon={<Star size={16} />} label="Total Tracked" value={trackers.length} color="text-amber-500" />
          <StatCard icon={<Calendar size={16} />} label="Hearing Today" value={todayList.length} color={todayList.length > 0 ? 'text-red-500' : 'text-slate-400'} />
          <StatCard icon={<Bell size={16} />} label="Hearing This Week" value={weekList.length} color="text-amber-500" />
          <StatCard icon={<CheckCircle2 size={16} />} label="Courts Covered" value={new Set(trackers.map(t => t.case.court_code)).size} color="text-blue-500" />
        </div>

        {/* Tab Headers */}
        <div className="flex gap-xs mb-md border-b border-outline-variant pb-2 flex-wrap">
          {[
            { id: 'all', label: `All (${trackers.length})` },
            { id: 'today', label: `Hearing Today (${todayList.length})` },
            { id: 'week', label: `This Week (${weekList.length})` },
            { id: 'recent', label: 'Recently Heard' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition bg-transparent border-none cursor-pointer ${activeTab === tab.id ? 'bg-[#031635]/[0.06] text-[#031635]' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* List of cases */}
        {current.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400 bg-white border border-outline-variant/60 rounded-xl">
            <Star size={44} className="opacity-20 mb-sm text-[#bd8a12]" />
            <p className="text-sm font-semibold text-[#1b1b1e]">No cases under this category</p>
            <p className="text-xs text-slate-500 mt-1">Navigate to Search and click Star ★ to start tracking updates</p>
          </div>
        ) : (
          <div className="flex flex-col gap-md">
            {current.map((t, idx) => (
              <CaseCard key={t.tracker_id || idx} tracker={t} onUntrack={handleUntrack} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
