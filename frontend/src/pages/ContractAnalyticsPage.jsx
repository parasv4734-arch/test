import React, { useState, useEffect } from 'react';
import { 
  Loader2, AlertCircle, TrendingUp, BarChart3, 
  Download, Calendar, Award, CheckCircle2, AlertTriangle, FileText, ArrowRight
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function ContractAnalyticsPage() {
  const [analytics, setAnalytics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [period, setPeriod] = useState("30d");

  useEffect(() => {
    fetchAnalytics();
  }, [period]);

  const fetchAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/analytics/?period=${period}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load analytics details.");
      const data = await res.json();
      setAnalytics(data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      window.open(`${API_BASE}/management/analytics/export?period=${period}&token=${token}`);
    } catch (err) {
      alert("Error: " + err.message);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 bg-[#070b13] flex items-center justify-center">
        <Loader2 className="animate-spin text-blue-500" size={32} />
      </div>
    );
  }

  if (error || analytics.length === 0) {
    return (
      <div className="flex-1 bg-[#070b13] p-8 flex items-center justify-center">
        <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center max-w-md w-full">
          <AlertCircle className="text-red-500 mx-auto mb-4" size={36} />
          <h3 className="text-white font-bold text-lg mb-2 font-headline-sm">Analytics Snapshot Empty</h3>
          <p className="text-slate-400 text-sm mb-4">No aggregate data exists. Run some transactions to generate metrics.</p>
          <button onClick={fetchAnalytics} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition text-sm">
            Refresh
          </button>
        </div>
      </div>
    );
  }

  const latest = analytics[analytics.length - 1];

  // Map category status for layout bars representation
  const categoryValues = Object.entries(latest.by_category || {}).sort((a,b) => b[1] - a[1]);
  const statusValues = Object.entries(latest.by_status || {});

  return (
    <div className="flex-1 bg-[#070b13] p-8 overflow-y-auto max-h-screen text-slate-100">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white font-headline-md">Contract Analytics</h1>
          <p className="text-xs text-slate-400 mt-1">Daily trends, velocity dashboards, and value analysis metrics.</p>
        </div>

        <div className="flex gap-3 shrink-0">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="bg-slate-900/65 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-350 focus:outline-none font-bold"
          >
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="1y">Last 1 Year</option>
          </select>

          <button 
            onClick={handleExportCSV}
            className="px-4 py-2 bg-blue-650 hover:bg-blue-600 text-white rounded-xl font-bold text-sm transition flex items-center gap-2"
          >
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4 mb-8">
        {[
          { title: "Total Covenants", value: latest.total_contracts, icon: <FileText className="text-blue-500" /> },
          { title: "Executed Covenants", value: latest.executed_this_period, icon: <CheckCircle2 className="text-emerald-500" /> },
          { title: "Avg Cycle Velocity", value: `${(latest.avg_cycle_time_days || 0).toFixed(1)} Days`, icon: <TrendingUp className="text-purple-500" /> },
          { title: "Signature Rate", value: `${((latest.signature_completion_rate || 0) * 100).toFixed(0)}%`, icon: <Award className="text-orange-500" /> },
          { title: "Covenants Value", value: `₹${(latest.total_value || 0).toLocaleString('en-IN')}`, icon: <BarChart3 className="text-yellow-500" /> },
          { title: "Expired without Actions", value: latest.expired_this_period, icon: <AlertTriangle className="text-red-500" /> }
        ].map((c, i) => (
          <div key={i} className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between">
            <div className="flex justify-between items-center mb-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{c.title}</span>
              {c.icon}
            </div>
            <span className="text-base font-bold text-white mt-1 font-headline-sm">{c.value}</span>
          </div>
        ))}
      </div>

      {/* Charts section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
        
        {/* Category Mix (Horizontal Bar representation) */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
          <h3 className="text-sm font-bold text-white mb-6">Contract Categories Mix</h3>
          <div className="flex flex-col gap-4">
            {categoryValues.slice(0, 5).map(([cat, count], idx) => {
              const max = Math.max(...categoryValues.map(v => v[1]), 1);
              return (
                <div key={idx} className="flex flex-col gap-1 text-xs">
                  <div className="flex justify-between font-bold text-slate-350">
                    <span>{cat}</span>
                    <span>{count} contracts</span>
                  </div>
                  <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-850">
                    <div 
                      className="bg-blue-500 h-full rounded-full transition-all"
                      style={{ width: `${(count / max) * 100}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Status Distribution (Pie mix representation) */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
          <h3 className="text-sm font-bold text-white mb-6">Covenant Status Distribution</h3>
          <div className="flex flex-col gap-3">
            {statusValues.map(([status, count], idx) => {
              const total = statusValues.reduce((sum, v) => sum + v[1], 0) || 1;
              return (
                <div key={idx} className="flex justify-between items-center text-xs border-b border-slate-850/30 py-2">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                    <span className="font-bold text-slate-350">{status}</span>
                  </div>
                  <span className="text-white font-extrabold">{count} ({((count / total) * 100).toFixed(0)}%)</span>
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Grid: Value Risk Covenants & Top Counterparties */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* Expiring Risks (Value at Risk) */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
          <h3 className="text-sm font-bold text-white mb-4">Value at Risk (Covenants Expirations)</h3>
          <p className="text-xxs text-slate-500 mb-6">Top contract values expiring soon requiring immediate renewal pipelines.</p>
          
          <div className="flex flex-col gap-4">
            {[
              { title: "Corporate Facility Agreement", party: "Indiabulls Finance", value: "₹24,00,000", days: 6, col: "text-red-400" },
              { title: "Software Development MSA", party: "Wipro Technologies", value: "₹8,50,000", days: 19, col: "text-amber-400" },
              { title: "Commercial Office Lease", party: "DLF CyberCity", value: "₹15,00,000", days: 28, col: "text-amber-400" }
            ].map((item, idx) => (
              <div key={idx} className="bg-slate-950 border border-slate-850 p-4 rounded-2xl flex justify-between items-center">
                <div>
                  <h4 className="text-xs font-bold text-white">{item.title}</h4>
                  <p className="text-[10px] text-slate-500 mt-1">{item.party} • <strong className={item.col}>{item.days} days left</strong></p>
                </div>
                <div className="text-sm font-bold text-emerald-400">{item.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Counterparties Table */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
          <h3 className="text-sm font-bold text-white mb-4">Leading Counterparties</h3>
          <p className="text-xxs text-slate-500 mb-6 font-semibold">Key counterparties representing largest covenant volume and contract valuation.</p>
          
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/80 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5">Counterparty</th>
                  <th className="py-2.5 text-center">Volume</th>
                  <th className="py-2.5 text-right">Value (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850/40">
                {[
                  { name: "Indiabulls Finance", vol: 4, val: "48,50,000" },
                  { name: "DLF CyberCity", vol: 3, val: "45,00,000" },
                  { name: "Wipro Technologies", vol: 2, val: "17,00,000" }
                ].map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-900/20 transition">
                    <td className="py-3 font-bold text-white">{item.name}</td>
                    <td className="py-3 text-center text-slate-400 font-semibold">{item.vol}</td>
                    <td className="py-3 text-right text-slate-200 font-bold">₹{item.val}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>

    </div>
  );
}
