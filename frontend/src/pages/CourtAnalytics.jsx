import React, { useState, useEffect, useCallback } from 'react';
import {
  Loader2, AlertCircle, BarChart3, RefreshCw,
  Scale, Activity, Wifi, WifiOff, AlertTriangle,
  Calendar, FileText, Bell, TrendingUp, CheckCircle2
} from 'lucide-react';
import axiosInstance from '../api/axiosInstance';

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function timeAgo(ts) {
  if (!ts) return 'Never';
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return formatDate(ts);
}

// Pure SVG mini area chart
function AreaSparkline({ data = [], color = '#3b82f6', height = 48 }) {
  if (!data.length) return null;
  const w = 300;
  const max = Math.max(...data, 1);
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = height - (v / max) * height;
    return `${x},${y}`;
  });
  const pathD = `M${pts.join('L')}`;
  const fillD = `M0,${height}L${pts.join('L')}L${w},${height}Z`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="w-full" preserveAspectRatio="none">
      <path d={fillD} fill={color} opacity="0.1" />
      <path d={pathD} stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

// Horizontal bar chart for courts
function CourtBar({ court_code, success_rate }) {
  const pct = Math.round(success_rate * 100);
  const color = pct >= 90 ? '#10b981' : pct >= 70 ? '#f59e0b' : '#ef4444';
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="text-xxs font-bold text-slate-400 w-10 shrink-0 text-right font-mono">{court_code}</span>
      <div className="flex-1 bg-slate-800 rounded-full h-2.5 overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <span className="text-xs font-bold w-10 shrink-0" style={{ color }}>{pct}%</span>
    </div>
  );
}

// Donut chart (SVG)
function DonutChart({ data = [], size = 120 }) {
  if (!data.length) return null;
  const total = data.reduce((s, d) => s + (d.value || 0), 0);
  if (!total) return null;
  const r = 40;
  const cx = size / 2;
  const cy = size / 2;
  let angle = -90;
  const slices = data.map(d => {
    const start = angle;
    const sweep = (d.value / total) * 360;
    angle += sweep;
    const startRad = (start * Math.PI) / 180;
    const endRad = ((start + sweep) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(startRad);
    const y1 = cy + r * Math.sin(startRad);
    const x2 = cx + r * Math.cos(endRad);
    const y2 = cy + r * Math.sin(endRad);
    const large = sweep > 180 ? 1 : 0;
    return { ...d, path: `M${cx},${cy}L${x1},${y1}A${r},${r},0,${large},1,${x2},${y2}Z` };
  });
  return (
    <svg width={size} height={size}>
      {slices.map((s, i) => <path key={i} d={s.path} fill={s.color} opacity="0.85" />)}
      <circle cx={cx} cy={cy} r={r * 0.55} fill="#070b13" />
    </svg>
  );
}

const COURT_COLORS = ['#3b82f6','#6366f1','#8b5cf6','#ec4899','#f59e0b','#10b981','#06b6d4'];

const STATUS_COLORS_DONUT = {
  Pending: '#3b82f6', Disposed: '#10b981', Adjourned: '#f59e0b',
  Reserved: '#8b5cf6', PartHeard: '#f97316', Unknown: '#64748b',
};

const DOW_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export default function CourtAnalytics() {
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: d } = await axiosInstance.get('/court-intelligence/analytics', { params: { period } });
      setData(d);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { fetchAnalytics(); }, [fetchAnalytics]);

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
        <button onClick={fetchAnalytics} className="mt-4 px-4 py-2 bg-slate-800 text-white rounded-xl text-sm font-bold transition">Retry</button>
      </div>
    </div>
  );

  const {
    stats = {},
    daily_pipeline = [],
    court_coverage = [],
    cases_by_court = [],
    hearings_by_dow = [],
    case_status_dist = [],
    pipeline_health = [],
    ocr_quality = {},
  } = data || {};

  // Chart data
  const hearingSeriesData = daily_pipeline.map(d => d.cases_matched || 0);
  const listingSeriesData = daily_pipeline.map(d => d.listings_fetched || 0);

  const courtDonut = cases_by_court.slice(0, 7).map((c, i) => ({
    label: c.court_code,
    value: c.total_cases,
    color: COURT_COLORS[i % COURT_COLORS.length]
  }));

  const statusDonut = case_status_dist.map(s => ({
    label: s.status,
    value: s.count,
    color: STATUS_COLORS_DONUT[s.status] || '#64748b'
  }));

  const statusBadge = (status) => {
    if (status === 'Online') return 'bg-green-950/50 text-green-300 border-green-800/50';
    if (status === 'Degraded') return 'bg-amber-950/50 text-amber-300 border-amber-800/50';
    if (status === 'Offline') return 'bg-red-950/50 text-red-300 border-red-800/50';
    return 'bg-slate-800/50 text-slate-400 border-slate-700/50';
  };

  const ocrTotal = (ocr_quality.excellent || 0) + (ocr_quality.good || 0) + (ocr_quality.poor || 0) + (ocr_quality.failed || 0);
  const ocrBars = [
    { label: 'Excellent (>90%)', count: ocr_quality.excellent || 0, color: '#10b981' },
    { label: 'Good (70-90%)', count: ocr_quality.good || 0, color: '#3b82f6' },
    { label: 'Poor (50-70%)', count: ocr_quality.poor || 0, color: '#f59e0b' },
    { label: 'Failed (<50%)', count: ocr_quality.failed || 0, color: '#ef4444' },
  ];

  return (
    <div className="flex-1 bg-[#070b13] p-6 md:p-8 overflow-y-auto max-h-screen text-slate-100">

      {/* Header */}
      <div className="flex items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Court Intelligence Analytics</h1>
          <p className="text-xs text-slate-500 mt-1">Pipeline health, OCR quality, and case intelligence metrics</p>
        </div>
        <div className="flex items-center gap-2">
          {['7d', '30d', '90d'].map(p => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${period === p ? 'bg-blue-600/20 text-blue-300 border-blue-700/60' : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'}`}>
              {p === '7d' ? '7 days' : p === '30d' ? '30 days' : '90 days'}
            </button>
          ))}
          <button onClick={fetchAnalytics} className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 rounded-xl transition">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
        {[
          { label: 'Cases Indexed', value: stats.total_cases, icon: <FileText size={16} />, color: 'text-blue-400' },
          { label: 'Hearings Today', value: stats.hearings_today, icon: <Calendar size={16} />, color: 'text-amber-400' },
          { label: 'Orders Processed', value: stats.orders_processed, icon: <CheckCircle2 size={16} />, color: 'text-green-400' },
          { label: 'Active Tracked', value: stats.active_tracked, icon: <TrendingUp size={16} />, color: 'text-purple-400' },
          { label: 'Alerts Sent', value: stats.alerts_sent, icon: <Bell size={16} />, color: 'text-orange-400' },
          { label: 'Courts Online', value: stats.courts_online, icon: <Wifi size={16} />, color: 'text-green-400' },
        ].map((card, i) => (
          <div key={i} className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4 hover:border-slate-700 transition">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest">{card.label}</span>
              <span className={card.color}>{card.icon}</span>
            </div>
            <span className="text-xl font-bold text-white">{card.value ?? '—'}</span>
          </div>
        ))}
      </div>

      {/* Charts row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 mb-5">
        {/* Area chart 60% */}
        <div className="lg:col-span-3 bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
          <div className="flex justify-between items-center mb-4">
            <p className="text-sm font-bold text-slate-200">Daily Pipeline Activity</p>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1.5"><span className="w-3 h-1 rounded bg-blue-500 inline-block" />Listings</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-1 rounded bg-indigo-500 inline-block" />Matched</span>
            </div>
          </div>
          {daily_pipeline.length === 0 ? (
            <p className="text-slate-600 text-xs text-center py-8">No pipeline data yet</p>
          ) : (
            <div className="relative h-32">
              <div className="absolute inset-0 opacity-70">
                <AreaSparkline data={listingSeriesData} color="#3b82f6" height={128} />
              </div>
              <div className="absolute inset-0">
                <AreaSparkline data={hearingSeriesData} color="#818cf8" height={128} />
              </div>
            </div>
          )}
          <div className="flex justify-between text-xxs text-slate-600 mt-2">
            {daily_pipeline.length > 0 && [0, Math.floor(daily_pipeline.length / 2), daily_pipeline.length - 1].map(i => (
              <span key={i}>{formatDate(daily_pipeline[i]?.date)}</span>
            ))}
          </div>
        </div>

        {/* Court coverage 40% */}
        <div className="lg:col-span-2 bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
          <p className="text-sm font-bold text-slate-200 mb-4">Court Success Rate (7d)</p>
          {court_coverage.length === 0 ? (
            <p className="text-slate-600 text-xs text-center py-8">No coverage data</p>
          ) : (
            <div className="space-y-1">
              {court_coverage.map((c, i) => (
                <CourtBar key={i} court_code={c.court_code} success_rate={c.success_rate} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Charts row 2 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-5">
        {/* Cases by court donut */}
        <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
          <p className="text-sm font-bold text-slate-200 mb-4">Cases by Court</p>
          {courtDonut.length > 0 ? (
            <div className="flex flex-col items-center gap-4">
              <DonutChart data={courtDonut} size={120} />
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
                {courtDonut.map((d, i) => (
                  <span key={i} className="flex items-center gap-1 text-xxs text-slate-400">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: d.color }} />
                    {d.label} ({d.value})
                  </span>
                ))}
              </div>
            </div>
          ) : <p className="text-slate-600 text-xs text-center py-8">No data</p>}
        </div>

        {/* Hearings by day of week */}
        <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
          <p className="text-sm font-bold text-slate-200 mb-4">Hearings by Day of Week</p>
          {hearings_by_dow.length > 0 ? (
            <div className="flex items-end gap-2 h-28 px-2">
              {(hearings_by_dow.length > 0 ? hearings_by_dow : DOW_LABELS.map(l => ({ day: l, count: 0 }))).map((d, i) => {
                const max = Math.max(...hearings_by_dow.map(x => x.count), 1);
                const pct = (d.count / max) * 100;
                return (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
                    <span className="text-xxs text-slate-500 font-bold">{d.count || 0}</span>
                    <div className="w-full rounded-t-lg bg-blue-600/80 transition-all" style={{ height: `${Math.max(pct, 4)}%` }} />
                    <span className="text-xxs text-slate-500 font-semibold">{d.day?.slice(0, 3)}</span>
                  </div>
                );
              })}
            </div>
          ) : <p className="text-slate-600 text-xs text-center py-8">No data</p>}
        </div>

        {/* Status distribution donut */}
        <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
          <p className="text-sm font-bold text-slate-200 mb-4">Case Status Distribution</p>
          {statusDonut.length > 0 ? (
            <div className="flex flex-col items-center gap-4">
              <DonutChart data={statusDonut} size={120} />
              <div className="flex flex-col gap-1 w-full">
                {statusDonut.map((d, i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-slate-400">
                      <span className="w-2 h-2 rounded-full" style={{ background: d.color }} />
                      {d.label}
                    </span>
                    <span className="text-slate-300 font-bold">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : <p className="text-slate-600 text-xs text-center py-8">No data</p>}
        </div>
      </div>

      {/* Pipeline health table */}
      <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl overflow-hidden mb-5">
        <div className="px-5 py-4 border-b border-slate-800/60">
          <p className="text-sm font-bold text-slate-200">Pipeline Health — Per Court</p>
        </div>
        <div className="overflow-x-auto">
          {pipeline_health.length === 0 ? (
            <p className="text-slate-600 text-xs text-center py-8">No health data</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60">
                  {['Court', 'Last Sync', 'Status', 'Files Downloaded', 'Items Extracted', 'Failures', 'Action'].map(h => (
                    <th key={h} className="text-left px-4 py-3 text-xxs font-bold uppercase tracking-widest text-slate-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pipeline_health.map((row, i) => (
                  <tr key={i} className="border-b border-slate-800/50 hover:bg-slate-900/40 transition-colors">
                    <td className="px-4 py-3 font-bold text-slate-300 font-mono">{row.court_code}</td>
                    <td className="px-4 py-3 text-slate-400">{timeAgo(row.last_sync_at)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${statusBadge(row.status)}`}>{row.status || 'Unknown'}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-400">{row.files_downloaded ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-400">{row.items_extracted ?? '—'}</td>
                    <td className="px-4 py-3">
                      {(row.consecutive_failures || 0) > 0 ? (
                        <span className="text-red-400 font-bold">{row.consecutive_failures}</span>
                      ) : <span className="text-green-500">0</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        {row.status !== 'Online' && (
                          <button className="text-xxs px-2 py-1 bg-blue-950/50 border border-blue-800/50 text-blue-300 rounded-lg font-bold hover:bg-blue-900/50 transition">
                            Retry Now
                          </button>
                        )}
                        <button className="text-xxs px-2 py-1 bg-slate-800 border border-slate-700 text-slate-400 rounded-lg font-bold hover:bg-slate-700 transition">
                          Configure
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* OCR Quality */}
      <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
        <p className="text-sm font-bold text-slate-200 mb-4">OCR Quality Distribution</p>
        {ocrTotal === 0 ? (
          <p className="text-slate-600 text-xs text-center py-4">No OCR quality data yet</p>
        ) : (
          <div className="space-y-3">
            {ocrBars.map((b, i) => {
              const pct = ocrTotal > 0 ? Math.round((b.count / ocrTotal) * 100) : 0;
              return (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-xs text-slate-400 w-36 shrink-0">{b.label}</span>
                  <div className="flex-1 bg-slate-800 rounded-full h-2.5 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: b.color }} />
                  </div>
                  <span className="text-xs font-bold text-slate-300 w-16 text-right">{b.count.toLocaleString()} ({pct}%)</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
