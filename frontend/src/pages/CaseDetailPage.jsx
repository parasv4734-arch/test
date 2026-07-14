import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Loader2, AlertCircle, ChevronLeft, MoreHorizontal, Download,
  Bell, Link2, Calendar, Scale, FileText, Star, Activity,
  ChevronDown, ChevronUp, RefreshCw, Eye, ArrowRight,
  CheckCircle2, Clock, User2, Layers
} from 'lucide-react';
import axiosInstance from '../api/axiosInstance';
import CaseTrackingToggle from '../components/CaseTrackingToggle';

const API_BASE = 'http://127.0.0.1:8000';

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function timeAgo(ts) {
  if (!ts) return '';
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return formatDate(ts);
}

const OUTCOME_COLOR = {
  Adjourned: 'bg-amber-500',
  'Order Passed': 'bg-blue-500',
  Disposed: 'bg-green-500',
  'Part Heard': 'bg-purple-500',
  Reserved: 'bg-indigo-500',
};

const STAGES = ['Admission', 'Notice', 'Counter', 'Arguments', 'Reserved', 'Decided'];

function Tab({ active, onClick, children }) {
  return (
    <button onClick={onClick}
      className={`px-5 py-2.5 text-sm font-bold border-b-2 transition-all whitespace-nowrap ${active ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
      {children}
    </button>
  );
}

function StatCard({ label, value, sub }) {
  return (
    <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-4">
      <p className="text-xxs text-slate-500 font-bold uppercase tracking-widest mb-1">{label}</p>
      <p className="text-lg font-bold text-white">{value ?? '—'}</p>
      {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function HearingTimeline({ caseId }) {
  const [hearings, setHearings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const LIMIT = 10;

  const fetch = async (off = 0) => {
    setLoading(true);
    try {
      const { data } = await axiosInstance.get(`/court-intelligence/cases/${caseId}/hearings`, { params: { limit: LIMIT, offset: off } });
      setHearings(Array.isArray(data) ? data : (data.items || []));
      setTotal(data.total || 0);
      setOffset(off);
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => { fetch(); }, [caseId]);

  if (loading) return <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-blue-500" /></div>;

  return (
    <div>
      {hearings.length === 0 ? (
        <p className="text-slate-500 text-sm py-8 text-center">No hearings recorded</p>
      ) : (
        <div className="relative pl-6">
          <div className="absolute left-2 top-0 bottom-0 w-px bg-slate-800" />
          {hearings.map((h, i) => {
            const dot = OUTCOME_COLOR[h.outcome] || 'bg-slate-600';
            return (
              <div key={h.id || i} className="relative mb-6">
                <div className={`absolute -left-4 top-1.5 w-2.5 h-2.5 rounded-full border-2 border-[#070b13] ${dot}`} />
                <div className="bg-slate-900/50 border border-slate-800/60 rounded-xl p-4">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="text-sm font-bold text-slate-200">{formatDate(h.hearing_date)}</span>
                    {h.outcome && (
                      <span className="text-xxs px-2 py-0.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 font-bold">{h.outcome}</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 space-y-1">
                    <p>Court No. {h.court_number} · Item {h.item_number}</p>
                    {(h.judge || h.bench) && <p className="text-slate-500">{h.judge || h.bench}</p>}
                    {h.stage && <p className="text-slate-500">Stage: {h.stage}</p>}
                    {h.next_date && <p className="text-amber-400/80">→ Next: {formatDate(h.next_date)}</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {total > LIMIT && (
        <div className="flex justify-center gap-3 mt-4">
          <button disabled={offset === 0} onClick={() => fetch(Math.max(0, offset - LIMIT))}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 rounded-xl text-xs font-bold transition">← Older</button>
          <button disabled={offset + LIMIT >= total} onClick={() => fetch(offset + LIMIT)}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 rounded-xl text-xs font-bold transition">Newer →</button>
        </div>
      )}
    </div>
  );
}

function OrdersTab({ caseId }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});

  useEffect(() => {
    axiosInstance.get(`/court-intelligence/cases/${caseId}/orders`)
      .then(({ data }) => setOrders(Array.isArray(data) ? data : []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [caseId]);

  if (loading) return <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-blue-500" /></div>;

  if (orders.length === 0) return <p className="text-slate-500 text-sm py-8 text-center">No orders available</p>;

  return (
    <div className="flex flex-col gap-4">
      {orders.map((o, i) => (
        <div key={o.id || i} className="bg-slate-900/50 border border-slate-800/60 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 flex items-center justify-between">
            <span className="font-bold text-slate-200 text-sm">Order — {formatDate(o.order_date)}</span>
            <button className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition">
              <Download size={12} /> Download PDF
            </button>
          </div>
          <div className="px-5 pb-4 border-t border-slate-800/60 pt-4 space-y-3">
            {o.ai_summary && (
              <div>
                <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-1.5">AI Summary</p>
                <p className="text-sm text-slate-300 leading-relaxed">{o.ai_summary}</p>
              </div>
            )}
            {o.key_directions?.length > 0 && (
              <div>
                <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-1.5">Directions</p>
                <ul className="space-y-1">
                  {o.key_directions.map((d, j) => (
                    <li key={j} className="flex items-start gap-2 text-xs text-slate-300">
                      <span className="text-blue-400 mt-0.5">•</span>{d}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {o.next_hearing && (
              <p className="text-xs text-amber-400"><Calendar size={11} className="inline mr-1" />Next Hearing: {formatDate(o.next_hearing)}</p>
            )}
            {o.raw_text && (
              <div>
                <button onClick={() => setExpanded(e => ({ ...e, [i]: !e[i] }))}
                  className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition font-semibold">
                  {expanded[i] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  {expanded[i] ? 'Hide Full Order' : 'Read Full Order ▾'}
                </button>
                {expanded[i] && (
                  <div className="mt-3 bg-slate-950 border border-slate-800 rounded-xl p-4 max-h-64 overflow-y-auto">
                    <pre className="text-xs text-slate-400 whitespace-pre-wrap font-mono leading-relaxed">{o.raw_text}</pre>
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

function IntelligenceTab({ caseId }) {
  const [intel, setIntel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axiosInstance.get(`/court-intelligence/cases/${caseId}/intelligence`);
      setIntel(data);
    } catch { setIntel(null); }
    finally { setLoading(false); }
  }, [caseId]);

  useEffect(() => { load(); }, [load]);

  const generate = async () => {
    setGenerating(true);
    try {
      await axiosInstance.post(`/court-intelligence/cases/${caseId}/intelligence/refresh`, {});
      setTimeout(load, 3000);
    } catch {}
    finally { setGenerating(false); }
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-blue-500" /></div>;

  if (!intel) return (
    <div className="flex flex-col items-center justify-center py-16 gap-4">
      <Layers size={40} className="text-slate-600" />
      <p className="text-slate-400 text-sm font-semibold">No intelligence report generated yet</p>
      <button onClick={generate} disabled={generating}
        className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl font-bold text-sm transition">
        {generating ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
        Generate Intelligence Report
      </button>
    </div>
  );

  const stageIdx = STAGES.indexOf(intel.stage_progression || intel.current_stage);

  return (
    <div className="space-y-6">
      {/* AI Summary */}
      {intel.ai_summary && (
        <div className="bg-blue-950/30 border border-blue-800/40 rounded-2xl p-5">
          <p className="text-xxs font-bold uppercase tracking-widest text-blue-400 mb-2">AI Case Summary</p>
          <p className="text-sm text-slate-300 leading-relaxed">{intel.ai_summary}</p>
        </div>
      )}

      {/* Current position */}
      {intel.current_position && (
        <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
          <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-2">Current Position</p>
          <p className="text-sm text-slate-300 leading-relaxed">{intel.current_position}</p>
        </div>
      )}

      {/* Stage progression */}
      <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
        <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-4">Stage Progression</p>
        <div className="flex items-center gap-0 overflow-x-auto pb-2">
          {STAGES.map((s, i) => (
            <React.Fragment key={s}>
              <div className={`flex flex-col items-center gap-1.5 shrink-0 ${i <= stageIdx ? 'opacity-100' : 'opacity-30'}`}>
                <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${i < stageIdx ? 'bg-green-600 border-green-500' : i === stageIdx ? 'bg-blue-600 border-blue-400 animate-pulse' : 'bg-slate-800 border-slate-700'}`}>
                  {i < stageIdx && <CheckCircle2 size={12} className="text-white" />}
                </div>
                <span className="text-xxs text-slate-400 font-semibold w-16 text-center leading-tight">{s}</span>
              </div>
              {i < STAGES.length - 1 && <div className={`flex-1 min-w-4 h-px ${i < stageIdx ? 'bg-green-700' : 'bg-slate-800'}`} />}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Metrics grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {[
          { label: 'Total Hearings', value: intel.total_hearings },
          { label: 'Adjournments', value: `${intel.total_adjournments ?? '—'} (${intel.adjournment_rate ?? '—'}%)` },
          { label: 'Interim Orders', value: intel.interim_orders },
          { label: 'Avg Days Between', value: intel.avg_days_between ? `${intel.avg_days_between}d` : '—' },
          { label: 'Days Since Filed', value: intel.days_since_filed ? `${intel.days_since_filed}d` : '—' },
          { label: 'Bench Changes', value: intel.bench_changes ?? '—' },
        ].map((m, i) => (
          <div key={i} className="bg-slate-900/50 border border-slate-800/60 rounded-xl p-3">
            <p className="text-xxs text-slate-500 font-bold uppercase tracking-widest">{m.label}</p>
            <p className="text-base font-bold text-white mt-1">{m.value ?? '—'}</p>
          </div>
        ))}
      </div>

      {/* Key directions */}
      {intel.key_directions?.length > 0 && (
        <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
          <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-3">Key Directions</p>
          <ol className="space-y-2">
            {intel.key_directions.map((d, i) => (
              <li key={i} className="flex gap-2.5 text-sm text-slate-300">
                <span className="text-blue-400 font-bold shrink-0">{i + 1}.</span>{d}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Risk assessment */}
      {intel.risk_assessment && (
        <div className="bg-amber-950/20 border border-amber-800/40 rounded-2xl p-5">
          <p className="text-xxs font-bold uppercase tracking-widest text-amber-400 mb-2">Risk Assessment</p>
          <p className="text-sm text-slate-300 leading-relaxed">{intel.risk_assessment}</p>
        </div>
      )}

      <div className="flex justify-end">
        <button onClick={generate} disabled={generating}
          className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition font-semibold">
          {generating ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          Refresh Intelligence
        </button>
      </div>
    </div>
  );
}

function ActivityFeed({ caseId }) {
  const [feed, setFeed] = useState([]);
  const [trackers, setTrackers] = useState([]);

  const loadFeed = useCallback(async () => {
    // Activity feed from audit log (case-specific events)
    try {
      const token = localStorage.getItem('lexdocx_token');
      const res = await fetch(`${API_BASE}/court-intelligence/cases/${caseId}/activity`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) { const d = await res.json(); setFeed(Array.isArray(d) ? d : []); }
    } catch {}
  }, [caseId]);

  useEffect(() => {
    loadFeed();
    const iv = setInterval(loadFeed, 60000);
    return () => clearInterval(iv);
  }, [loadFeed]);

  const EVENT_ICONS = {
    cause_list_updated: '📅',
    order_uploaded: '📄',
    alert_sent: '✉️',
    status_changed: '🔄',
    viewed: '👁️',
    matter_linked: '⚖️',
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xxs font-bold uppercase tracking-widest text-slate-500">Recent Activity</p>
        <button onClick={loadFeed} className="text-slate-600 hover:text-slate-400 transition"><RefreshCw size={12} /></button>
      </div>
      {feed.length === 0 ? (
        <p className="text-xs text-slate-600 py-4 text-center">No recent activity</p>
      ) : (
        feed.slice(0, 20).map((e, i) => (
          <div key={i} className="flex items-start gap-2 py-2 border-b border-slate-800/40 last:border-0">
            <span className="text-base shrink-0 mt-0.5">{EVENT_ICONS[e.event_type] || '•'}</span>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-slate-300">{e.description}</p>
              <p className="text-xxs text-slate-600 mt-0.5">{timeAgo(e.created_at)}</p>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

export default function CaseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [caseData, setCase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(searchParams.get('tab') || 'hearings');

  useEffect(() => {
    setLoading(true);
    setError(null);
    axiosInstance.get(`/court-intelligence/cases/${id}`)
      .then(({ data }) => setCase(data))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return (
    <div className="flex-1 bg-[#070b13] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="animate-spin text-blue-500" size={36} />
        <p className="text-slate-400 text-sm">Loading case intelligence…</p>
      </div>
    </div>
  );

  if (error || !caseData) return (
    <div className="flex-1 bg-[#070b13] p-8 flex items-center justify-center">
      <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center max-w-md">
        <AlertCircle className="text-red-400 mx-auto mb-3" size={32} />
        <p className="text-red-300 font-semibold">{error || 'Case not found'}</p>
        <button onClick={() => navigate('/court/search')} className="mt-4 px-4 py-2 bg-slate-800 text-white rounded-xl text-sm font-bold transition">← Back to Search</button>
      </div>
    </div>
  );

  const c = caseData;

  return (
    <div className="flex-1 bg-[#070b13] overflow-y-auto max-h-screen text-slate-100">

      {/* Case Header Banner */}
      <div className="bg-slate-950 border-b border-slate-800/60 px-6 md:px-8 py-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <button onClick={() => navigate(-1)} className="flex items-center gap-1.5 text-slate-500 hover:text-slate-300 text-xs mb-3 transition">
              <ChevronLeft size={14} /> Back
            </button>
            <div className="flex items-center gap-3 flex-wrap mb-2">
              <span className="font-mono text-xl font-bold text-white">{c.case_number}</span>
              <span className="text-xs px-2 py-0.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-400 font-bold">{c.court_code}</span>
              {c.case_type && <span className="text-xs px-2 py-0.5 bg-indigo-950/50 border border-indigo-800/50 text-indigo-300 rounded-lg font-bold">{c.case_type}</span>}
              {c.current_status && <span className="text-xs px-2 py-0.5 bg-blue-950/50 border border-blue-800/50 text-blue-300 rounded-lg font-bold">{c.current_status}</span>}
            </div>
            <p className="text-base font-bold text-slate-200">{c.petitioner} v. {c.respondent}</p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <CaseTrackingToggle caseId={c.id} initialTracked={c.tracked} showLabel />
            <button className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-400 transition"><MoreHorizontal size={16} /></button>
          </div>
        </div>
      </div>

      {/* Key facts */}
      <div className="px-6 md:px-8 py-5 grid grid-cols-2 md:grid-cols-4 gap-4 border-b border-slate-800/40">
        <StatCard label="Next Hearing" value={formatDate(c.next_hearing_date) || 'Not scheduled'} />
        <StatCard label="Total Hearings" value={c.total_hearings} />
        <StatCard label="Current Judge" value={c.current_judge || c.current_bench || '—'} />
        <StatCard label="Case Year" value={c.case_year || '—'} />
      </div>

      {/* Three-column layout */}
      <div className="flex flex-col md:flex-row h-auto">

        {/* LEFT: Case info */}
        <div className="w-full md:w-64 shrink-0 border-r border-slate-800/60 p-5 space-y-6">
          {/* Parties */}
          <div>
            <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-3">Parties</p>
            <div className="space-y-3">
              <div>
                <p className="text-xxs text-slate-600 font-bold uppercase">Petitioner</p>
                <p className="text-sm text-slate-300 font-semibold mt-0.5">{c.petitioner || '—'}</p>
              </div>
              <div>
                <p className="text-xxs text-slate-600 font-bold uppercase">Respondent</p>
                <p className="text-sm text-slate-300 font-semibold mt-0.5">{c.respondent || '—'}</p>
              </div>
            </div>
          </div>

          {/* Court details */}
          <div>
            <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-3">Court Details</p>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">Court</span><span className="text-slate-300 font-semibold">{c.court_code}</span></div>
              {c.current_bench && <div className="flex justify-between"><span className="text-slate-500">Bench</span><span className="text-slate-300 font-semibold truncate max-w-32 text-right">{c.current_bench}</span></div>}
              {c.current_judge && <div className="flex justify-between"><span className="text-slate-500">Judge</span><span className="text-slate-300 font-semibold truncate max-w-32 text-right">{c.current_judge}</span></div>}
              {c.case_year && <div className="flex justify-between"><span className="text-slate-500">Registered</span><span className="text-slate-300 font-semibold">{c.case_year}</span></div>}
            </div>
          </div>

          {/* Notification settings if tracked */}
          {c.tracked && (
            <div>
              <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-3">Notifications</p>
              <div className="space-y-2 text-xs">
                {[['Email', 'email'], ['Hearing Changes', 'hearing_change'], ['Order Uploaded', 'order_upload']].map(([label, key]) => (
                  <label key={key} className="flex items-center justify-between cursor-pointer group">
                    <span className="text-slate-400 group-hover:text-slate-300 transition">{label}</span>
                    <div className="w-8 h-4 bg-green-600 rounded-full relative">
                      <div className="absolute right-0.5 top-0.5 w-3 h-3 bg-white rounded-full" />
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* CENTER: Tabs */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Tab bar */}
          <div className="flex border-b border-slate-800 px-6 overflow-x-auto">
            <Tab active={tab === 'hearings'} onClick={() => setTab('hearings')}>Hearings Timeline</Tab>
            <Tab active={tab === 'orders'} onClick={() => setTab('orders')}>Orders</Tab>
            <Tab active={tab === 'intelligence'} onClick={() => setTab('intelligence')}>Intelligence</Tab>
          </div>

          {/* Tab content */}
          <div className="p-6 overflow-y-auto">
            {tab === 'hearings' && <HearingTimeline caseId={id} />}
            {tab === 'orders' && <OrdersTab caseId={id} />}
            {tab === 'intelligence' && <IntelligenceTab caseId={id} />}
          </div>
        </div>

        {/* RIGHT: Activity feed */}
        <div className="w-full md:w-64 shrink-0 border-l border-slate-800/60 p-5">
          <ActivityFeed caseId={id} />

          {/* Tracking users */}
          {c.tracked_count > 0 && (
            <div className="mt-6 pt-4 border-t border-slate-800">
              <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-2">Tracked By</p>
              <p className="text-sm text-slate-400">{c.tracked_count} team member{c.tracked_count !== 1 ? 's' : ''} tracking</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
