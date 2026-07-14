"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, AlertCircle, BarChart3, RefreshCw, Scale, Activity, Wifi, WifiOff, AlertTriangle, Calendar, FileText, Bell, TrendingUp, CheckCircle2 } from 'lucide-react';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import HeaderStopwatch from "@/components/HeaderStopwatch";

const API_BASE = "http://127.0.0.1:8000";

function formatDate(d: string) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function timeAgo(ts: string) {
  if (!ts) return 'Never';
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return formatDate(ts);
}

// Pure SVG Sparkline Area Chart
function AreaSparkline({ data = [], color = '#3b82f6', height = 48 }: { data: number[]; color?: string; height?: number }) {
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
      <path d={fillD} fill={color} opacity="0.08" />
      <path d={pathD} stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

// Horizontal progress bar for court coverage
function CourtCoverageBar({ court_code, success_rate }: { court_code: string; success_rate: number }) {
  const pct = Math.round(success_rate * 100);
  const color = pct >= 90 ? '#10b981' : pct >= 70 ? '#f59e0b' : '#ef4444';
  return (
    <div className="flex items-center gap-3 py-1.5 text-xs text-slate-700">
      <span className="text-xxs font-bold text-slate-400 w-10 shrink-0 text-right font-mono">{court_code}</span>
      <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <span className="text-xs font-bold w-10 shrink-0 text-left" style={{ color }}>{pct}%</span>
    </div>
  );
}

// SVG Pie Slice generator for Donut Charts
function DonutChart({ data = [], size = 120 }: { data: { label: string; value: number; color: string }[]; size?: number }) {
  if (!data.length) return null;
  const total = data.reduce((s, d) => s + (d.value || 0), 0);
  if (!total) return null;
  const r = 40;
  const cx = size / 2;
  const cy = size / 2;
  let angle = -90;
  const slices = data.map((d: any) => {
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
      {slices.map((s: any, i: number) => <path key={i} d={s.path} fill={s.color} opacity="0.9" />)}
      <circle cx={cx} cy={cy} r={r * 0.6} fill="#ffffff" />
    </svg>
  );
}

const COURT_COLORS = ['#031635','#bd8a12','#3b82f6','#6366f1','#8b5cf6','#ec4899','#10b981'];

const STATUS_COLORS_DONUT: Record<string, string> = {
  Pending: '#3b82f6', Disposed: '#10b981', Adjourned: '#f59e0b',
  Reserved: '#8b5cf6', PartHeard: '#f97316', Unknown: '#64748b',
};

export default function CourtAnalyticsPage() {
  const router = useRouter();
  const { token, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();

  const [data, setData] = useState<any>(null);
  const [period, setPeriod] = useState('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isCollapsed = uiInitialized ? sidebarCollapsed : false;

  const fetchAnalytics = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/court-intelligence/analytics?period=${period}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to load intelligence metrics.');
      setData(await res.json());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token, period]);

  useEffect(() => {
    initializeUI();
  }, [initializeUI]);

  useEffect(() => {
    if (authInitialized) {
      if (!token) {
        router.push('/login');
        return;
      }
      fetchAnalytics();
    }
  }, [authInitialized, token, fetchAnalytics, router]);

  if (loading) return (
    <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-white">
      <Loader2 className="animate-spin text-blue-500" size={32} />
    </div>
  );

  if (error) return (
    <div className="flex-1 bg-surface-container-low/30 p-8 flex items-center justify-center">
      <div className="bg-error-container/20 border border-error/30 rounded-xl p-6 text-center max-w-md">
        <AlertCircle className="text-error mx-auto mb-3" size={32} />
        <p className="text-on-error-container font-semibold text-sm">{error}</p>
        <button onClick={fetchAnalytics} className="mt-4 px-4 py-2 bg-[#031635] text-white rounded-lg text-xs font-bold transition">Retry</button>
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

  const hearingSeriesData = daily_pipeline.map((d: any) => d.cases_matched || 0);
  const listingSeriesData = daily_pipeline.map((d: any) => d.listings_fetched || 0);

  const courtDonut = cases_by_court.slice(0, 7).map((c: any, i: number) => ({
    label: c.court_code,
    value: c.total_cases,
    color: COURT_COLORS[i % COURT_COLORS.length]
  }));

  const statusDonut = case_status_dist.map((s: any) => ({
    label: s.status,
    value: s.count,
    color: STATUS_COLORS_DONUT[s.status] || '#64748b'
  }));

  const ocrTotal = (ocr_quality.excellent || 0) + (ocr_quality.good || 0) + (ocr_quality.poor || 0) + (ocr_quality.failed || 0);
  const ocrBars = [
    { label: 'Excellent (>90%)', count: ocr_quality.excellent || 0, color: '#10b981' },
    { label: 'Good (70-90%)', count: ocr_quality.good || 0, color: '#3b82f6' },
    { label: 'Poor (50-70%)', count: ocr_quality.poor || 0, color: '#f59e0b' },
    { label: 'Failed (<50%)', count: ocr_quality.failed || 0, color: '#ef4444' },
  ];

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
            Analytics & Reports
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
        {/* Period selection */}
        <div className="flex justify-end gap-xs mb-md">
          {['7d', '30d', '90d'].map((p: string) => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition border cursor-pointer ${period === p ? 'bg-[#031635] text-white border-[#031635]' : 'bg-white border-outline-variant text-slate-655 hover:bg-slate-50'}`}>
              {p === '7d' ? '7 Days' : p === '30d' ? '30 Days' : '90 Days'}
            </button>
          ))}
          <button onClick={fetchAnalytics} className="p-1.5 border border-outline-variant hover:bg-slate-100 rounded-lg text-slate-655 transition bg-white cursor-pointer"><RefreshCw size={14} /></button>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-md mb-md">
          {[
            { label: 'Cases Indexed', value: stats.total_cases, icon: <FileText size={16} />, color: 'text-blue-500' },
            { label: 'Hearings Today', value: stats.hearings_today, icon: <Calendar size={16} />, color: 'text-amber-500' },
            { label: 'Orders Extracted', value: stats.orders_processed, icon: <CheckCircle2 size={16} />, color: 'text-green-500' },
            { label: 'Active Tracked', value: stats.active_tracked, icon: <TrendingUp size={16} />, color: 'text-purple-500' },
            { label: 'Alerts Sent', value: stats.alerts_sent, icon: <Bell size={16} />, color: 'text-orange-500' },
            { label: 'Courts Online', value: stats.courts_online, icon: <Wifi size={16} />, color: 'text-green-500' },
          ].map((card: any, i: number) => (
            <div key={i} className="bg-white border border-outline-variant/60 rounded-xl p-4 flex flex-col justify-between shadow-sm hover:border-[#bd8a12] transition-colors">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest leading-none">{card.label}</span>
                <span className={card.color}>{card.icon}</span>
              </div>
              <span className="text-lg font-bold text-slate-800">{card.value ?? '—'}</span>
            </div>
          ))}
        </div>

        {/* Charts row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-md mb-md">
          <div className="lg:col-span-3 bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
            <div className="flex justify-between items-center mb-4">
              <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">Daily Pipeline Volume</p>
              <div className="flex items-center gap-4 text-xxs text-slate-500">
                <span className="flex items-center gap-1.5"><span className="w-3 h-1 rounded bg-blue-500 inline-block" />Listings</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-1 rounded bg-indigo-400 inline-block" />Matched</span>
              </div>
            </div>
            {daily_pipeline.length === 0 ? (
              <p className="text-slate-400 text-xs text-center py-8">No pipeline load recorded</p>
            ) : (
              <div className="relative h-32">
                <div className="absolute inset-0 opacity-70">
                  <AreaSparkline data={listingSeriesData} color="#3b82f6" height={128} />
                </div>
                <div className="absolute inset-0">
                  <AreaSparkline data={hearingSeriesData} color="#6366f1" height={128} />
                </div>
              </div>
            )}
            <div className="flex justify-between text-xxs text-slate-400 mt-2">
              {daily_pipeline.length > 0 && [0, Math.floor(daily_pipeline.length / 2), daily_pipeline.length - 1].map(i => (
                <span key={i}>{formatDate(daily_pipeline[i]?.date)}</span>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
            <p className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-4">Court Coverage success (7d)</p>
            {court_coverage.length === 0 ? (
              <p className="text-slate-400 text-xs text-center py-8">No success metrics loaded</p>
            ) : (
              <div className="space-y-1.5">
                {court_coverage.map((c: any, i: number) => (
                  <CourtCoverageBar key={i} court_code={c.court_code} success_rate={c.success_rate} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Charts row 2 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-md mb-md">
          <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col items-center justify-between">
            <p className="text-xs font-bold text-slate-850 uppercase tracking-wide self-start mb-4">Cases by Court</p>
            {courtDonut.length > 0 ? (
              <>
                <DonutChart data={courtDonut} size={120} />
                <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 mt-4">
                  {courtDonut.map((d: any, i: number) => (
                    <span key={i} className="flex items-center gap-1.5 text-xxs text-slate-500">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: d.color }} />
                      {d.label} ({d.value})
                    </span>
                  ))}
                </div>
              </>
            ) : <p className="text-slate-400 text-xs py-8">No cases recorded</p>}
          </div>

          <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between">
            <p className="text-xs font-bold text-slate-850 uppercase tracking-wide mb-4">Weekly Scheduling Distribution</p>
            {hearings_by_dow.length > 0 ? (
              <div className="flex items-end gap-3 h-28 px-2 mt-4">
                {hearings_by_dow.map((d: any, i: number) => {
                  const max = Math.max(...hearings_by_dow.map((x: any) => x.count), 1);
                  const pct = (d.count / max) * 100;
                  return (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
                      <span className="text-xxs text-slate-500 font-bold">{d.count}</span>
                      <div className="w-full rounded-t-lg bg-[#031635]/80 hover:bg-[#bd8a12] transition-colors" style={{ height: `${Math.max(pct, 4)}%` }} />
                      <span className="text-xxs text-slate-450 font-bold">{d.day.slice(0, 3)}</span>
                    </div>
                  );
                })}
              </div>
            ) : <p className="text-slate-400 text-xs text-center py-8">No hearings data</p>}
          </div>

          <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col items-center justify-between">
            <p className="text-xs font-bold text-slate-850 uppercase tracking-wide self-start mb-4">Case Status Mix</p>
            {statusDonut.length > 0 ? (
              <>
                <DonutChart data={statusDonut} size={120} />
                <div className="flex flex-col gap-1 w-full mt-4">
                  {statusDonut.map((d: any, i: number) => (
                    <div key={i} className="flex items-center justify-between text-xs text-slate-655">
                      <span className="flex items-center gap-1.5 text-slate-500">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: d.color }} />
                        {d.label}
                      </span>
                      <span className="font-bold text-slate-850">{d.value}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : <p className="text-slate-400 text-xs py-8">No statuses classified</p>}
          </div>
        </div>

        {/* Health status table */}
        <div className="bg-white border border-outline-variant/60 rounded-xl shadow-sm overflow-hidden mb-md">
          <div className="px-5 py-4 border-b border-outline-variant bg-[#f5f3f6]">
            <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">Sync Status Checklist</p>
          </div>
          <div className="overflow-x-auto">
            {pipeline_health.length === 0 ? (
              <p className="text-slate-400 text-xs text-center py-8 bg-white">No sync history available</p>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-outline-variant bg-slate-50 text-slate-500">
                    {['Court complex', 'Last Sync Run', 'Status', 'Files fetched', 'Index Rows', 'Failures', 'Configuration'].map(h => (
                      <th key={h} className="px-4 py-3 text-xxs font-bold uppercase tracking-widest text-[#75777f]">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pipeline_health.map((row: any, i: number) => {
                    const statusText = row.status || 'Offline';
                    const badgeColor = statusText === 'Online' ? 'bg-green-50 text-green-700 border-green-200' : statusText === 'Degraded' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-red-50 text-red-700 border-red-200';
                    return (
                      <tr key={i} className="border-b border-outline-variant/50 hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-bold text-slate-800 font-mono">{row.court_code}</td>
                        <td className="px-4 py-3 text-slate-655">{timeAgo(row.last_sync_at)}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${badgeColor}`}>{statusText}</span>
                        </td>
                        <td className="px-4 py-3 text-slate-655">{row.files_downloaded ?? 0}</td>
                        <td className="px-4 py-3 text-slate-655">{row.items_extracted ?? 0}</td>
                        <td className="px-4 py-3">
                          {(row.consecutive_failures || 0) > 0 ? (
                            <span className="text-red-655 font-bold">{row.consecutive_failures}</span>
                          ) : <span className="text-green-600 font-bold">0</span>}
                        </td>
                        <td className="px-4 py-3">
                          <button onClick={() => router.push('/court/settings?tab=pipeline')}
                            className="text-xxs px-2.5 py-1 border border-outline-variant hover:bg-slate-100 rounded-lg text-slate-655 font-bold transition bg-white cursor-pointer">
                            Configure
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* OCR Confidences */}
        <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
          <p className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-4">OCR Confidence Index (Aggregated)</p>
          {ocrTotal === 0 ? (
            <p className="text-slate-400 text-xs py-4 text-center">No OCR scanning runs recorded</p>
          ) : (
            <div className="space-y-3">
              {ocrBars.map((b, i) => {
                const pct = ocrTotal > 0 ? Math.round((b.count / ocrTotal) * 100) : 0;
                return (
                  <div key={i} className="flex items-center gap-3">
                    <span className="text-xs text-slate-550 w-36 shrink-0 font-medium">{b.label}</span>
                    <div className="flex-1 bg-slate-100 border border-slate-200 rounded-full h-2 overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: b.color }} />
                    </div>
                    <span className="text-xs font-bold text-slate-700 w-16 text-right">{b.count.toLocaleString()} ({pct}%)</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
