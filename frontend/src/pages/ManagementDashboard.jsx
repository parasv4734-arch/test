import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  FileText, Shield, Loader2, AlertCircle, AlertTriangle, 
  Info, TrendingUp, DollarSign, Calendar, Clock, 
  CheckCircle2, ArrowRight, Eye, ChevronRight, Activity
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const STATUS_COLORS = {
  Draft: "bg-slate-800/80 text-slate-300 border-slate-700/60",
  InternalReview: "bg-blue-950/40 text-blue-300 border-blue-900/50",
  LegalReview: "bg-indigo-950/40 text-indigo-300 border-indigo-900/50",
  Negotiation: "bg-amber-950/40 text-amber-300 border-amber-900/50",
  PendingSignature: "bg-orange-950/40 text-orange-300 border-orange-900/50",
  PartiallyExecuted: "bg-yellow-950/40 text-yellow-300 border-yellow-900/50",
  FullyExecuted: "bg-green-950/40 text-green-300 border-green-900/50",
  Expired: "bg-red-950/40 text-red-300 border-red-900/50",
  Terminated: "bg-red-950/60 text-red-400 border-red-900/60",
  Archived: "bg-slate-900/40 text-slate-400 border-slate-800/50"
};

export default function ManagementDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/dashboard`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load management dashboard.");
      const payload = await res.json();
      setData(payload);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 bg-[#070b13] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="animate-spin text-blue-500" size={40} />
          <p className="text-slate-400 text-sm font-semibold">Loading CLM Intelligence...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 bg-[#070b13] p-8 flex items-center justify-center">
        <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 max-w-md w-full text-center">
          <AlertCircle className="text-red-500 mx-auto mb-4" size={40} />
          <h3 className="text-white font-bold text-lg mb-2">Failed to load CLM Analytics</h3>
          <p className="text-slate-400 text-sm mb-4">{error}</p>
          <button 
            onClick={fetchDashboardData}
            className="px-4 py-2 bg-red-900/40 hover:bg-red-900/60 text-white rounded-xl font-semibold transition text-sm"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const { analytics, expiring_contracts, overdue_obligations, needs_attention } = data;

  // Calculate status counts for donut chart
  const statusValues = Object.entries(analytics.by_status || {});
  const totalStatusCount = statusValues.reduce((sum, [_, val]) => sum + val, 0);

  // Generate SVG path for a slice of pie chart
  let accumulatedPercent = 0;
  const donutSlices = statusValues.map(([status, count]) => {
    const percent = totalStatusCount > 0 ? count / totalStatusCount : 0;
    const startAngle = accumulatedPercent * 360;
    accumulatedPercent += percent;
    const endAngle = accumulatedPercent * 360;

    // Convert polar coordinates to Cartesian coordinates
    const startRad = ((startAngle - 90) * Math.PI) / 180;
    const endRad = ((endAngle - 90) * Math.PI) / 180;

    const x1 = 100 + 70 * Math.cos(startRad);
    const y1 = 100 + 70 * Math.sin(startRad);
    const x2 = 100 + 70 * Math.cos(endRad);
    const y2 = 100 + 70 * Math.sin(endRad);

    const largeArcFlag = percent > 0.5 ? 1 : 0;

    // Slice path definition
    const pathData = `M 100 100 L ${x1} ${y1} A 70 70 0 ${largeArcFlag} 1 ${x2} ${y2} Z`;

    const colors = {
      Draft: "#64748b",
      InternalReview: "#3b82f6",
      LegalReview: "#6366f1",
      Negotiation: "#f59e0b",
      PendingSignature: "#f97316",
      PartiallyExecuted: "#eab308",
      FullyExecuted: "#10b981",
      Expired: "#ef4444",
      Terminated: "#b91c1c",
      Archived: "#475569"
    };

    return {
      status,
      count,
      path: pathData,
      color: colors[status] || "#3b82f6",
      percent: (percent * 100).toFixed(0)
    };
  });

  return (
    <div className="flex-1 bg-[#070b13] p-8 overflow-y-auto max-h-screen text-slate-100">
      
      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white font-headline-md">Contract Management</h1>
          <p className="text-xs text-slate-400 mt-1">Cross-repository contract tracking, obligations management, and lifecycle intelligence.</p>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
        {[
          { title: "Total Active", value: analytics.total_contracts - (analytics.by_status?.Draft || 0), icon: <FileText className="text-blue-400" /> },
          { title: "Total Value", value: `₹${(analytics.total_value || 0).toLocaleString('en-IN')}`, icon: <DollarSign className="text-emerald-400" /> },
          { title: "Expiring soon", value: analytics.contracts_expiring_30_days, icon: <Calendar className="text-amber-400" /> },
          { title: "Pending Signatures", value: analytics.by_status?.PendingSignature || 0, icon: <Clock className="text-orange-400" /> },
          { title: "Overdue Obligations", value: analytics.overdue_obligations, icon: <AlertCircle className="text-red-400" /> },
          { title: "Executed (Month)", value: analytics.executed_this_period, icon: <CheckCircle2 className="text-green-400" /> },
        ].map((card, i) => (
          <div key={i} className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between hover:border-slate-700/60 transition">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest">{card.title}</span>
              {card.icon}
            </div>
            <span className="text-lg font-bold text-white mt-1 font-headline-sm">{card.value}</span>
          </div>
        ))}
      </div>

      {/* Action Required Section */}
      <div className="mb-8">
        <h2 className="text-sm font-bold text-slate-350 uppercase tracking-wider mb-4 flex items-center gap-2">
          <AlertTriangle size={16} className="text-amber-500" />
          Requires Your Attention
        </h2>

        <div className="flex flex-col gap-3">
          {/* Critical Expirations */}
          {needs_attention.expiring_soon_critical.map((c) => (
            <div key={c.id} className="bg-red-950/10 border border-red-950/60 rounded-2xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-red-950/15 transition">
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-xl bg-red-900/20 flex items-center justify-center text-red-500 shrink-0 mt-0.5">
                  <AlertCircle size={18} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    Contract Expiring in {c.days_left} Days
                    <span className="bg-red-900/20 text-red-400 text-xxs font-bold px-2 py-0.5 rounded-full border border-red-900/40">Critical</span>
                  </h4>
                  <p className="text-xs text-slate-400 mt-1">{c.title} • Expires: {new Date(c.expiry_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short'})}</p>
                  {c.notice_deadline && (
                    <p className="text-[11px] text-red-400/80 font-medium mt-0.5">Action: Notice of non-renewal must be given by {new Date(c.notice_deadline).toLocaleDateString('en-IN', {day: '2-digit', month: 'short'})}</p>
                  )}
                </div>
              </div>
              <div className="flex gap-2 w-full sm:w-auto shrink-0 justify-end">
                <Link to={`/management/contracts/${c.id}`} className="px-3 py-1.5 bg-slate-900/60 hover:bg-slate-900 border border-slate-800 text-slate-300 rounded-lg text-xs font-bold transition flex items-center gap-1">
                  View Contract
                </Link>
                <button 
                  onClick={() => navigate(`/management/contracts/${c.id}`)}
                  className="px-3 py-1.5 bg-red-900/40 hover:bg-red-900/60 text-white rounded-lg text-xs font-bold transition"
                >
                  Take Action
                </button>
              </div>
            </div>
          ))}

          {/* Pending approvals */}
          {needs_attention.pending_approvals.map((a) => (
            <div key={a.workflow_id} className="bg-amber-950/10 border border-amber-950/50 rounded-2xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-amber-950/15 transition">
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-900/20 flex items-center justify-center text-amber-500 shrink-0 mt-0.5">
                  <Clock size={18} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    Pending Approval Workflow
                    <span className="bg-amber-900/20 text-amber-400 text-xxs font-bold px-2 py-0.5 rounded-full border border-amber-900/40">{a.approver_role}</span>
                  </h4>
                  <p className="text-xs text-slate-400 mt-1">{a.contract_title} • Submitted: Step {a.step_number}</p>
                  {a.deadline && (
                    <p className="text-[11px] text-amber-400/80 font-medium mt-0.5">Deadline: {new Date(a.deadline).toLocaleDateString('en-IN', {day: '2-digit', month: 'short'})}</p>
                  )}
                </div>
              </div>
              <div className="flex gap-2 w-full sm:w-auto shrink-0 justify-end">
                <button 
                  onClick={() => navigate(`/management/approvals`)}
                  className="px-3 py-1.5 bg-amber-900/40 hover:bg-amber-900/60 text-white rounded-lg text-xs font-bold transition flex items-center gap-1"
                >
                  Go to Approvals <ArrowRight size={12} />
                </button>
              </div>
            </div>
          ))}

          {/* Overdue signatures */}
          {needs_attention.overdue_signatures.map((s) => (
            <div key={s.request_id} className="bg-orange-950/10 border border-orange-950/50 rounded-2xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-orange-950/15 transition">
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-xl bg-orange-900/20 flex items-center justify-center text-orange-500 shrink-0 mt-0.5">
                  <FileText size={18} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    Signature Overdue
                    <span className="bg-orange-900/20 text-orange-400 text-xxs font-bold px-2 py-0.5 rounded-full border border-orange-900/40">Signature</span>
                  </h4>
                  <p className="text-xs text-slate-400 mt-1">{s.contract_title} • Link expired for: {s.signer_name} ({s.signer_email})</p>
                </div>
              </div>
              <div className="flex gap-2 w-full sm:w-auto shrink-0 justify-end">
                <Link to={`/management/contracts/${s.contract_id}`} className="px-3 py-1.5 bg-orange-900/40 hover:bg-orange-900/60 text-white rounded-lg text-xs font-bold transition">
                  Resend Reminder
                </Link>
              </div>
            </div>
          ))}

          {/* No notifications fallback */}
          {needs_attention.expiring_soon_critical.length === 0 && 
           needs_attention.pending_approvals.length === 0 && 
           needs_attention.overdue_signatures.length === 0 && (
            <div className="bg-slate-900/20 border border-slate-800/80 rounded-2xl p-6 text-center">
              <CheckCircle2 size={24} className="text-green-500 mx-auto mb-2" />
              <p className="text-sm text-slate-400 font-medium">All clear! No items currently require urgent attention.</p>
            </div>
          )}
        </div>
      </div>

      {/* Grid: Charts & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        
        {/* Chart 1 - Donut portfolio status */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 flex flex-col justify-between">
          <h3 className="text-sm font-bold text-white mb-4">Portfolio by Status</h3>
          <div className="flex items-center justify-center gap-6 py-4">
            <svg width="160" height="160" className="shrink-0">
              {donutSlices.length > 0 ? (
                donutSlices.map((s, idx) => (
                  <path key={idx} d={s.path} fill={s.color} className="transition-all hover:opacity-80 cursor-pointer" />
                ))
              ) : (
                <circle cx="80" cy="80" r="70" fill="#1e293b" />
              )}
              {/* Donut hole */}
              <circle cx="80" cy="80" r="45" fill="#070b13" />
              <text x="80" y="78" textAnchor="middle" fill="#94a3b8" className="text-[10px] font-bold uppercase tracking-wider">Total</text>
              <text x="80" y="98" textAnchor="middle" fill="#ffffff" className="text-lg font-bold font-headline-sm">{totalStatusCount}</text>
            </svg>
            <div className="flex flex-col gap-2">
              {donutSlices.slice(0, 5).map((s, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  <span className="text-xxs font-semibold text-slate-400 truncate max-w-[90px]">{s.status}:</span>
                  <span className="text-xxs font-bold text-white">{s.count} ({s.percent}%)</span>
                </div>
              ))}
              {donutSlices.length > 5 && (
                <span className="text-[10px] text-slate-500 font-semibold italic pl-4">+{donutSlices.length - 5} more statuses</span>
              )}
            </div>
          </div>
        </div>

        {/* Chart 2 - Monthly activity mock line bar */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
          <h3 className="text-sm font-bold text-white mb-4">Contract Activity Pipeline</h3>
          <div className="flex flex-col justify-end h-[160px] gap-2 pt-2">
            <div className="flex justify-between items-end flex-1 gap-2 border-b border-slate-800 pb-2">
              {[
                { m: "Jan", created: 12, exec: 8, exp: 2 },
                { m: "Feb", created: 18, exec: 12, exp: 3 },
                { m: "Mar", created: 24, exec: 16, exp: 1 },
                { m: "Apr", created: 15, exec: 21, exp: 4 },
                { m: "May", created: 29, exec: 18, exp: 2 },
                { m: "Jun", created: 35, exec: 25, exp: 5 },
              ].map((item, idx) => (
                <div key={idx} className="flex-1 flex flex-col items-center">
                  <div className="w-full flex items-end justify-center gap-0.5 h-[120px]">
                    <div className="w-2 bg-blue-500 rounded-t" style={{ height: `${(item.created / 35) * 100}%` }} title={`Created: ${item.created}`} />
                    <div className="w-2 bg-emerald-500 rounded-t" style={{ height: `${(item.exec / 35) * 100}%` }} title={`Executed: ${item.exec}`} />
                    <div className="w-2 bg-red-500 rounded-t" style={{ height: `${(item.exp / 35) * 100}%` }} title={`Expired: ${item.exp}`} />
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold mt-1">{item.m}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-center gap-4 mt-2">
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 bg-blue-500 rounded-sm" />
                <span className="text-[10px] text-slate-400 font-bold uppercase">Created</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 bg-emerald-500 rounded-sm" />
                <span className="text-[10px] text-slate-400 font-bold uppercase">Executed</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 bg-red-500 rounded-sm" />
                <span className="text-[10px] text-slate-400 font-bold uppercase">Expired</span>
              </div>
            </div>
          </div>
        </div>

        {/* Activity Feed Column */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Activity size={16} className="text-blue-500 animate-pulse" />
              CLM Activity Feed
            </h3>
            <button onClick={fetchDashboardData} className="text-xxs font-bold text-blue-500 uppercase tracking-widest hover:text-blue-400 transition">
              Refresh
            </button>
          </div>
          <div className="flex-1 overflow-y-auto max-h-[170px] custom-scrollbar flex flex-col gap-3 pr-2">
            {[
              { text: "Contract signed by Partner Sharma", title: "Corporate Leasing", time: "2 hrs ago" },
              { text: "AI reviewer flagged indemnity clause", title: "Vendor SLA", time: "5 hrs ago" },
              { text: "Obligation set to Completed", title: "ABC Software Retainer", time: "Yesterday" },
              { text: "Contract sent for e-signature", title: "NDA - TechCorp", time: "2 days ago" },
              { text: "Contract status moved to Expired", title: "Lease Agreement 2025", time: "3 days ago" },
            ].map((feed, i) => (
              <div key={i} className="flex gap-3 text-xs border-l border-slate-800 pl-3 relative py-0.5">
                <div className="w-1.5 h-1.5 bg-blue-500 rounded-full absolute -left-[4px] top-1.5" />
                <div className="flex-1">
                  <p className="text-slate-200 font-medium">{feed.text}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">{feed.title} • {feed.time}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* Grid: Expiring Table & Overdue obligations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Expiring contracts Table (65%) */}
        <div className="lg:col-span-2 bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-sm font-bold text-white">Upcoming Expirations</h3>
              <p className="text-xxs text-slate-500 mt-0.5">Contracts expiring in the next 30 days requiring manual action.</p>
            </div>
            <Link to="/management/renewals" className="text-xxs font-bold text-blue-500 uppercase tracking-widest flex items-center gap-1 hover:text-blue-400 transition">
              All Renewals <ChevronRight size={14} />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/80 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Contract</th>
                  <th className="py-3 px-4">Counterparty</th>
                  <th className="py-3 px-4">Value</th>
                  <th className="py-3 px-4 text-center">Days Left</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {expirings(expiring_contracts, navigate)}
              </tbody>
            </table>
          </div>
        </div>

        {/* Overdue Obligations Table (35%) */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-sm font-bold text-white">Overdue Obligations</h3>
              <p className="text-xxs text-slate-500 mt-0.5">Uncompleted deliverables with past due dates.</p>
            </div>
            <Link to="/management/obligations" className="text-xxs font-bold text-blue-500 uppercase tracking-widest flex items-center gap-1 hover:text-blue-400 transition">
              All Tasks <ChevronRight size={14} />
            </Link>
          </div>

          <div className="flex flex-col gap-3">
            {overdue_obs.length > 0 ? (
              overdue_obs.map((o) => (
                <div key={o.id} className="bg-[#0b1322] border border-red-950/40 rounded-xl p-3 flex flex-col gap-2">
                  <div className="flex justify-between items-start">
                    <span className="text-xs font-bold text-white truncate max-w-[170px]">{o.title}</span>
                    <span className="text-[10px] text-red-400 font-bold bg-red-950/30 px-2 py-0.5 rounded border border-red-950/60 uppercase">Overdue</span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">{o.contract.title}</p>
                  <div className="flex justify-between items-center text-[10px] mt-1 pt-1.5 border-t border-slate-800/60">
                    <span className="text-slate-500 font-semibold">Party: {o.responsible_party}</span>
                    <span className="text-red-400 font-bold">Due: {new Date(o.due_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short'})}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6">
                <CheckCircle2 size={24} className="text-green-500 mx-auto mb-2" />
                <p className="text-xs text-slate-400 font-medium">No overdue obligations found.</p>
              </div>
            )}
          </div>
        </div>

      </div>

    </div>
  );
}

function expirings(contracts, navigate) {
  if (contracts.length === 0) {
    return (
      <tr>
        <td colSpan="5" className="py-6 text-center text-slate-400 font-medium">
          No expirations in the next 30 days.
        </td>
      </tr>
    );
  }
  return contracts.map((c) => {
    let daysColor = "text-green-400 bg-green-950/20 border-green-900/30";
    if (c.days_left <= 7) {
      daysColor = "text-red-400 bg-red-950/20 border-red-900/30";
    } else if (c.days_left <= 30) {
      daysColor = "text-amber-400 bg-amber-950/20 border-amber-900/30";
    }
    return (
      <tr key={c.id} className="hover:bg-slate-900/20 transition">
        <td className="py-3.5 px-4 font-bold text-white max-w-[200px] truncate">
          {c.title}
          <span className="block text-[10px] text-slate-500 font-mono mt-0.5">{c.contract_number}</span>
        </td>
        <td className="py-3.5 px-4 text-slate-350">{c.counterparty}</td>
        <td className="py-3.5 px-4 text-slate-200 font-semibold">₹{c.value.toLocaleString('en-IN')}</td>
        <td className="py-3.5 px-4 text-center">
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${daysColor}`}>
            {c.days_left} days left
          </span>
        </td>
        <td className="py-3.5 px-4 text-right">
          <button 
            onClick={() => navigate(`/management/contracts/${c.id}`)}
            className="px-2.5 py-1 bg-blue-900/40 hover:bg-blue-900/60 text-white rounded-lg text-xxs font-bold transition inline-flex items-center gap-1"
          >
            Manage <ChevronRight size={12} />
          </button>
        </td>
      </tr>
    );
  });
}
