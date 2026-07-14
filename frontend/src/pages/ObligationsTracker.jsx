import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  Loader2, AlertCircle, CheckCircle2, AlertTriangle, 
  Calendar, List, Shield, Info, Clock, Check, ChevronRight
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const OBLIGATION_TYPES = [
  "Deliverable", "Payment", "Notice", "Renewal", 
  "Reporting", "Compliance", "Restriction", "Milestone", "Other"
];

export default function ObligationsTracker() {
  const navigate = useNavigate();
  const [obligations, setObligations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [responsibleFilter, setResponsibleFilter] = useState("");
  const [viewMode, setViewMode] = useState("board"); // 'board' | 'list' | 'calendar'

  useEffect(() => {
    fetchObligations();
  }, [statusFilter, typeFilter, responsibleFilter]);

  const fetchObligations = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const params = new URLSearchParams();
      if (statusFilter) params.append("status", statusFilter);
      if (typeFilter) params.append("obligation_type", typeFilter);
      if (responsibleFilter) params.append("responsible_party", responsibleFilter);

      const res = await fetch(`${API_BASE}/management/obligations?${params.toString()}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load obligations.");
      const data = await res.json();
      setObligations(data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteObligation = async (obId) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/obligations/${obId}`, {
        method: "PATCH",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ status: "Completed" })
      });
      if (res.ok) fetchObligations();
    } catch (err) {
      alert("Error: " + err.message);
    }
  };

  // Stats calculation
  const totalCount = obligations.length;
  const completedCount = obligations.filter(o => o.status === "Completed").length;
  const pendingCount = obligations.filter(o => o.status === "Pending" || o.status === "InProgress").length;
  const overdueCount = obligations.filter(o => {
    const due = o.due_date ? new Date(o.due_date) : null;
    return o.status !== "Completed" && due && due < new Date();
  }).length;
  const recurringCount = obligations.filter(o => o.is_recurring).length;

  // Calendar setup
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const firstDayIndex = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();
  const monthName = today.toLocaleString('en-IN', { month: 'long' });

  const calendarDays = [];
  for (let i = 0; i < firstDayIndex; i++) calendarDays.push(null);
  for (let d = 1; d <= totalDays; d++) calendarDays.push(new Date(year, month, d));

  return (
    <div className="flex-1 bg-[#070b13] p-8 overflow-y-auto max-h-screen text-slate-100">
      
      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white font-headline-md">Obligations Tracker</h1>
          <p className="text-xs text-slate-400 mt-1">Audit active covenants and operational milestones across all repositories.</p>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8 text-center">
        {[
          { title: "Total Covenants", count: totalCount, col: "text-slate-400" },
          { title: "Completed", count: completedCount, col: "text-green-400" },
          { title: "Active Pending", count: pendingCount, col: "text-blue-400" },
          { title: "Overdue Deliverables", count: overdueCount, col: "text-red-400" },
          { title: "Recurring Alerts", count: recurringCount, col: "text-purple-400" }
        ].map((item, idx) => (
          <div key={idx} className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4">
            <span className="text-xxs font-bold text-slate-500 uppercase tracking-widest">{item.title}</span>
            <span className={`text-xl font-extrabold mt-1 block ${item.col}`}>{item.count}</span>
          </div>
        ))}
      </div>

      {/* Filters & View Toggles */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6">
        <div className="flex flex-wrap gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="InProgress">In Progress</option>
            <option value="Completed">Completed</option>
            <option value="Overdue">Overdue</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none"
          >
            <option value="">All Types</option>
            {OBLIGATION_TYPES.map(type => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>

          <input 
            type="text" 
            placeholder="Responsible Party..."
            value={responsibleFilter}
            onChange={(e) => setResponsibleFilter(e.target.value)}
            className="bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none placeholder-slate-600 font-semibold"
          />
        </div>

        <div className="flex bg-slate-900/60 p-1 rounded-xl border border-slate-800/80 gap-1">
          {[
            { id: "board", label: "Board", icon: <Shield size={14} /> },
            { id: "list", label: "List", icon: <List size={14} /> },
            { id: "calendar", label: "Calendar", icon: <Calendar size={14} /> }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setViewMode(tab.id)}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === tab.id 
                  ? "bg-slate-800 text-white" 
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* View Rendering */}
      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </div>
      ) : error ? (
        <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center max-w-md mx-auto">
          <AlertCircle className="text-red-500 mx-auto mb-3" size={32} />
          <p className="text-sm font-semibold text-white">Error Loading Obligations</p>
          <p className="text-xs text-slate-400 mt-1">{error}</p>
        </div>
      ) : (
        <>
          {viewMode === "board" && renderBoard(obligations, handleCompleteObligation, navigate)}
          {viewMode === "list" && renderList(obligations, handleCompleteObligation, navigate)}
          {viewMode === "calendar" && renderCalendar(calendarDays, month, year, monthName, obligations, navigate)}
          
          {obligations.length === 0 && (
            <div className="py-16 text-center bg-slate-900/10 border border-slate-800/80 rounded-2xl">
              <CheckCircle2 size={36} className="text-slate-650 mx-auto mb-3" />
              <h4 className="text-sm font-bold text-white">No obligations found</h4>
              <p className="text-xs text-slate-400 max-w-xs mx-auto mt-1">Try resetting the status or keyword filters.</p>
            </div>
          )}
        </>
      )}

    </div>
  );
}

function renderBoard(obligations, onComplete, navigate) {
  const stages = {
    Pending: [],
    InProgress: [],
    Overdue: [],
    Completed: []
  };

  obligations.forEach(o => {
    let stage = o.status;
    const due = o.due_date ? new Date(o.due_date) : null;
    if (stage !== 'Completed' && due && due < new Date()) {
      stage = 'Overdue';
    }
    if (stages[stage]) {
      stages[stage].push(o);
    } else {
      stages.Pending.push(o);
    }
  });

  return (
    <div className="flex gap-4 overflow-x-auto pb-4 custom-scrollbar select-none">
      {Object.entries(stages).map(([stageName, list]) => (
        <div key={stageName} className="flex-1 min-w-[260px] bg-slate-900/20 border border-slate-850/60 rounded-2xl p-4 flex flex-col h-[500px]">
          <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-850">
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">{stageName}</span>
            <span className="bg-slate-850 text-slate-400 text-xxs font-extrabold px-2 py-0.5 rounded-full">{list.length}</span>
          </div>

          <div className="flex-1 flex flex-col gap-3 overflow-y-auto custom-scrollbar pr-1">
            {list.map(o => (
              <div 
                key={o.id} 
                className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 hover:border-slate-700 transition flex flex-col justify-between"
              >
                <div>
                  <div className="text-[9px] text-slate-500 font-bold mb-1 uppercase">Type: {o.obligation_type}</div>
                  <h5 className="text-xs font-bold text-white mb-1 leading-snug">{o.title}</h5>
                  <p 
                    className="text-[10px] text-slate-400 hover:text-blue-400 transition cursor-pointer truncate mt-2"
                    onClick={() => navigate(`/management/contracts/${o.contract_id}`)}
                  >
                    {o.contract_title}
                  </p>
                </div>
                
                <div className="flex justify-between items-center text-[10px] text-slate-500 mt-4 pt-3 border-t border-slate-850/40">
                  <span className="font-semibold">By: {o.responsible_party}</span>
                  {o.status !== "Completed" && (
                    <button 
                      onClick={() => onComplete(o.id)}
                      className="px-2 py-0.5 bg-green-950/40 hover:bg-green-950/60 text-green-400 border border-green-900/30 rounded text-[9px] font-extrabold transition"
                    >
                      Complete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function renderList(obligations, onComplete, navigate) {
  return (
    <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800/80 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
              <th className="py-3 px-4">Obligation</th>
              <th className="py-3 px-4">Contract</th>
              <th className="py-3 px-4">Responsible</th>
              <th className="py-3 px-4">Due Date</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-850/40">
            {obligations.map((o) => {
              const due = o.due_date ? new Date(o.due_date) : null;
              const isOverdue = o.status !== "Completed" && due && due < new Date();
              const isToday = due && due.toDateString() === new Date().toDateString();

              let rowClass = "hover:bg-slate-900/20";
              if (isOverdue) rowClass = "bg-red-950/5 hover:bg-red-950/10 border-l-2 border-red-500";
              else if (isToday) rowClass = "bg-amber-950/5 hover:bg-amber-950/10 border-l-2 border-amber-500";

              return (
                <tr key={o.id} className={`transition ${rowClass}`}>
                  <td className="py-3.5 px-4 font-bold text-white max-w-[200px] truncate">
                    {o.title}
                    <span className="block text-[10px] text-slate-500 font-normal mt-0.5">{o.description}</span>
                  </td>
                  <td className="py-3.5 px-4 text-slate-400 truncate max-w-[150px]">
                    <Link to={`/management/contracts/${o.contract_id}`} className="hover:text-blue-400 transition">
                      {o.contract_title}
                    </Link>
                  </td>
                  <td className="py-3.5 px-4 text-slate-350">{o.responsible_party}</td>
                  <td className="py-3.5 px-4 text-slate-400 font-semibold">
                    {o.due_date ? new Date(o.due_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short', year: 'numeric'}) : "N/A"}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      o.status === "Completed" ? "bg-green-950/40 text-green-300 border-green-900/40" :
                      isOverdue ? "bg-red-950/40 text-red-300 border-red-900/40" :
                      "bg-blue-950/40 text-blue-300 border-blue-900/40"
                    }`}>
                      {o.status === "Completed" ? "Completed" : isOverdue ? "Overdue" : o.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    {o.status !== "Completed" && (
                      <button 
                        onClick={() => onComplete(o.id)}
                        className="px-2.5 py-1 bg-green-600/10 hover:bg-green-600/20 text-green-400 border border-green-900/30 rounded-lg text-xxs font-bold transition flex items-center gap-1 inline-flex"
                      >
                        <Check size={12} /> Done
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function renderCalendar(calendarDays, month, year, monthName, obligations, navigate) {
  return (
    <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-sm font-bold text-white">{monthName} {year}</h3>
      </div>

      <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => (
          <div key={day} className="py-2">{day}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-2">
        {calendarDays.map((dateVal, idx) => {
          if (!dateVal) return <div key={idx} className="aspect-square bg-slate-950/20 border border-slate-900/10 rounded-xl" />;
          
          const dayVal = dateVal.getDate();
          
          // Filter obligations due this day
          const obsThisDay = obligations.filter(o => {
            const due = o.due_date ? new Date(o.due_date) : null;
            return due && due.getDate() === dayVal && due.getMonth() === month && due.getFullYear() === year;
          });

          return (
            <div key={idx} className="aspect-square bg-slate-950/40 border border-slate-850/40 rounded-xl p-2 flex flex-col justify-between hover:border-slate-700 transition">
              <span className="text-xs font-bold text-slate-400">{dayVal}</span>
              <div className="flex flex-col gap-1 mt-1 overflow-y-auto max-h-[40px] custom-scrollbar">
                {obsThisDay.map((o) => (
                  <div 
                    key={o.id} 
                    onClick={() => navigate(`/management/contracts/${o.contract_id}`)}
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded truncate cursor-pointer ${
                      o.status === 'Completed' ? 'bg-green-950/30 text-green-400 border border-green-900/30' : 'bg-blue-950/30 text-blue-400 border border-blue-900/30'
                    }`}
                    title={o.title}
                  >
                    {o.title}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
