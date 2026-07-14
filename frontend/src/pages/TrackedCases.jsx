import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Loader2, Star, AlertCircle, Calendar, Scale,
  ChevronDown, ChevronUp, X, Bell, Link2, ExternalLink,
  CheckCircle2, Clock, AlertTriangle
} from 'lucide-react';
import axiosInstance from '../api/axiosInstance';

const API_BASE = 'http://127.0.0.1:8000';

function formatDate(d) {
  if (!d) return null;
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const diff = Math.floor((new Date(dateStr) - Date.now()) / 86400000);
  return diff;
}

function getBorderColor(nextDate) {
  if (!nextDate) return 'border-l-slate-700';
  const d = daysUntil(nextDate);
  if (d === 0) return 'border-l-red-500';
  if (d > 0 && d <= 7) return 'border-l-amber-500';
  return 'border-l-slate-600';
}

function getBg(nextDate) {
  if (!nextDate) return '';
  const d = daysUntil(nextDate);
  if (d === 0) return 'bg-red-950/20';
  if (d > 0 && d <= 7) return 'bg-amber-950/10';
  return '';
}

function Tab({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${active ? 'bg-blue-600/20 text-blue-300 border border-blue-800/50' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'}`}
    >
      {children}
    </button>
  );
}

function StatCard({ icon, label, value, color = 'text-blue-400' }) {
  return (
    <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-4 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xxs font-bold uppercase tracking-widest text-slate-500">{label}</span>
        <span className={color}>{icon}</span>
      </div>
      <span className="text-xl font-bold text-white">{value ?? '—'}</span>
    </div>
  );
}

function HearingRow({ h }) {
  return (
    <div className="flex items-start gap-3 border-b border-slate-800/60 py-2.5 last:border-0 text-xs">
      <div className="w-24 shrink-0 text-slate-400 font-semibold pt-0.5">{formatDate(h.hearing_date)}</div>
      <div className="flex-1">
        <p className="text-slate-300 font-semibold">Ct. {h.court_number} · Item {h.item_number}</p>
        <p className="text-slate-500 mt-0.5 truncate">{h.judge || h.bench || ''}</p>
      </div>
      <div className="text-right shrink-0">
        <span className="text-slate-400">{h.stage || ''}</span>
        {h.outcome && <p className="text-slate-500 mt-0.5 truncate max-w-40">{h.outcome}</p>}
      </div>
    </div>
  );
}

function CaseCard({ tracker, onUntrack }) {
  const navigate = useNavigate();
  const { case: c, tracker_id, notify_email, last_notified_at } = tracker;
  const [expanded, setExpanded] = useState(false);
  const [hearings, setHearings] = useState(null);
  const [loadingH, setLoadingH] = useState(false);
  const [untracking, setUntracking] = useState(false);

  const fetchHearings = async () => {
    if (hearings) return;
    setLoadingH(true);
    try {
      const { data } = await axiosInstance.get(`/court-intelligence/cases/${c.id}/hearings`, { params: { limit: 5 } });
      setHearings(Array.isArray(data) ? data : []);
    } catch { setHearings([]); }
    finally { setLoadingH(false); }
  };

  const handleExpand = () => {
    if (!expanded) fetchHearings();
    setExpanded(e => !e);
  };

  const handleUntrack = async () => {
    if (!window.confirm(`Untrack "${c.case_number}"?`)) return;
    setUntracking(true);
    try {
      const token = localStorage.getItem('lexdocx_token');
      await fetch(`${API_BASE}/court-intelligence/cases/${c.id}/track`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      onUntrack?.(tracker_id);
    } catch { setUntracking(false); }
  };

  return (
    <div className={`border border-l-4 border-slate-800/60 rounded-2xl overflow-hidden transition-all ${getBorderColor(c.next_hearing_date)} ${getBg(c.next_hearing_date)}`}>
      {/* Collapsed header */}
      <div className="px-5 py-4">
        <div className="flex items-start gap-3">
          <Star size={16} className="text-amber-400 fill-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="font-mono font-bold text-blue-400 text-sm">{c.case_number}</span>
              <span className="text-xxs px-2 py-0.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-400 font-bold">{c.court_code}</span>
              {c.current_status && (
                <span className="text-xxs px-2 py-0.5 bg-blue-950/40 border border-blue-800/40 text-blue-300 rounded-lg font-bold">{c.current_status}</span>
              )}
            </div>
            <p className="text-sm font-bold text-slate-200 truncate">{c.title || `${c.case_number}`}</p>
          </div>
          <button onClick={handleUntrack} disabled={untracking}
            className="shrink-0 p-1 text-slate-600 hover:text-red-400 transition" title="Untrack">
            {untracking ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-4 text-xs pl-7">
          {c.next_hearing_date && (
            <span className="flex items-center gap-1 text-amber-300">
              <Calendar size={11} /> Next: {formatDate(c.next_hearing_date)}
              {daysUntil(c.next_hearing_date) === 0 && <span className="text-red-400 font-bold ml-1">TODAY</span>}
              {daysUntil(c.next_hearing_date) > 0 && daysUntil(c.next_hearing_date) <= 7 && <span className="text-amber-400 font-bold ml-1">THIS WEEK</span>}
            </span>
          )}
          {c.current_bench && (
            <span className="flex items-center gap-1 text-slate-400">
              <Scale size={11} /> {c.current_bench}
            </span>
          )}
          {notify_email && (
            <span className="flex items-center gap-1 text-slate-500">
              <Bell size={11} /> Email on
            </span>
          )}
          {last_notified_at && (
            <span className="flex items-center gap-1 text-slate-600">
              <Clock size={11} /> Notified {formatDate(last_notified_at)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 mt-3 pl-7">
          <button onClick={handleExpand}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition font-semibold">
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {expanded ? 'Collapse' : 'Expand'}
          </button>
          <button onClick={() => navigate(`/court/cases/${c.id}`)}
            className="flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 transition font-semibold">
            <ExternalLink size={12} /> View Full Case
          </button>
        </div>
      </div>

      {/* Expanded section */}
      {expanded && (
        <div className="border-t border-slate-800/60 bg-slate-950/40">
          {/* Hearing timeline */}
          <div className="px-5 pt-4 pb-2">
            <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-2">Recent Hearings</p>
            {loadingH ? (
              <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-blue-500" /></div>
            ) : hearings?.length === 0 ? (
              <p className="text-xs text-slate-600 py-2">No hearings recorded yet</p>
            ) : (
              hearings?.map((h, i) => <HearingRow key={h.id || i} h={h} />)
            )}
          </div>

          {/* Intelligence snippet */}
          <div className="px-5 py-3 border-t border-slate-800/40">
            <button onClick={() => navigate(`/court/cases/${c.id}?tab=intelligence`)}
              className="text-xs text-indigo-400 hover:text-indigo-300 transition font-semibold flex items-center gap-1">
              View Full Intelligence →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TrackedCases() {
  const [trackers, setTrackers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('all');

  const fetchTracked = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await axiosInstance.get('/court-intelligence/my-cases');
      setTrackers(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTracked(); }, [fetchTracked]);

  const handleUntrack = (tracker_id) => {
    setTrackers(prev => prev.filter(t => t.tracker_id !== tracker_id));
  };

  const today = new Date().toISOString().split('T')[0];
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];

  const byTab = {
    all: trackers,
    today: trackers.filter(t => t.case.next_hearing_date === today),
    week: trackers.filter(t => t.case.next_hearing_date && t.case.next_hearing_date <= nextWeek && t.case.next_hearing_date >= today),
    recent: [...trackers].sort((a, b) => new Date(b.case.last_heard_date) - new Date(a.case.last_heard_date)).slice(0, 10),
  };

  const current = byTab[activeTab] || [];

  // Stats
  const todayCount = byTab.today.length;
  const totalCount = trackers.length;

  if (loading) return (
    <div className="flex-1 bg-[#070b13] flex items-center justify-center">
      <Loader2 className="animate-spin text-blue-500" size={32} />
    </div>
  );

  if (error) return (
    <div className="flex-1 bg-[#070b13] p-8 flex items-center justify-center">
      <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center max-w-md">
        <AlertCircle className="text-red-400 mx-auto mb-3" size={32} />
        <p className="text-red-300 font-semibold">{error}</p>
        <button onClick={fetchTracked} className="mt-4 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-bold transition">Retry</button>
      </div>
    </div>
  );

  return (
    <div className="flex-1 bg-[#070b13] p-6 md:p-8 overflow-y-auto max-h-screen text-slate-100">

      {/* Header */}
      <div className="flex justify-between items-start mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">My Tracked Cases</h1>
          <p className="text-xs text-slate-500 mt-1">Cases you're monitoring — get notified on every update</p>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard icon={<Star size={16} />} label="Total Tracked" value={totalCount} color="text-amber-400" />
        <StatCard icon={<Calendar size={16} />} label="Hearing Today" value={todayCount} color={todayCount > 0 ? 'text-red-400' : 'text-slate-500'} />
        <StatCard icon={<Bell size={16} />} label="Hearing This Week" value={byTab.week.length} color="text-amber-400" />
        <StatCard icon={<CheckCircle2 size={16} />} label="All Courts" value={new Set(trackers.map(t => t.case.court_code)).size} color="text-blue-400" />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 flex-wrap">
        <Tab active={activeTab === 'all'} onClick={() => setActiveTab('all')}>All ({totalCount})</Tab>
        <Tab active={activeTab === 'today'} onClick={() => setActiveTab('today')}>
          Hearing Today {todayCount > 0 && <span className="ml-1 text-xxs bg-red-600 text-white rounded-full px-1.5 py-0.5">{todayCount}</span>}
        </Tab>
        <Tab active={activeTab === 'week'} onClick={() => setActiveTab('week')}>This Week ({byTab.week.length})</Tab>
        <Tab active={activeTab === 'recent'} onClick={() => setActiveTab('recent')}>Recently Updated</Tab>
      </div>

      {/* Cases list */}
      {current.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 text-slate-500 gap-3">
          <Star size={36} className="opacity-20" />
          <p className="font-semibold text-sm">
            {activeTab === 'all' ? 'No tracked cases yet. Search for a case and click Track ☆' : 'No cases in this view'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {current.map((t, i) => (
            <CaseCard key={t.tracker_id || i} tracker={t} onUntrack={handleUntrack} />
          ))}
        </div>
      )}
    </div>
  );
}
