import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  Loader2, AlertCircle, RefreshCw, Calendar, 
  List, Shield, CheckCircle2, AlertTriangle, Info, Clock, ChevronRight
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function RenewalDashboard() {
  const navigate = useNavigate();
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeFilterTab, setActiveFilterTab] = useState("30"); // '7' | '30' | '90'
  const [viewMode, setViewMode] = useState("list"); // 'list' | 'calendar'
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    fetchExpiringContracts();
  }, [activeFilterTab]);

  const fetchExpiringContracts = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const days = activeFilterTab === "7" ? 7 : activeFilterTab === "90" ? 90 : 30;
      const res = await fetch(`${API_BASE}/management/contracts/expiring?days=${days}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load expiring contracts.");
      const data = await res.json();
      setContracts(data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRunRenewalCheck = async () => {
    setChecking(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/management/scheduler/run-reminders`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        alert("Daily renewal reminders check executed successfully!");
        fetchExpiringContracts();
      } else {
        alert("Failed to trigger check. Admin role required.");
      }
    } catch (err) {
      alert("Error: " + err.message);
    } finally {
      setChecking(false);
    }
  };

  // Simple calendar generator for current month
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const firstDayIndex = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();
  
  const monthName = today.toLocaleString('en-IN', { month: 'long' });

  const calendarDays = [];
  // Fill empty spaces before 1st of month
  for (let i = 0; i < firstDayIndex; i++) {
    calendarDays.push(null);
  }
  // Fill days of the month
  for (let d = 1; d <= totalDays; d++) {
    calendarDays.push(new Date(year, month, d));
  }

  return (
    <div className="flex-1 bg-[#070b13] p-8 overflow-y-auto max-h-screen text-slate-100">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white font-headline-md">Renewal Tracker</h1>
          <p className="text-xs text-slate-400 mt-1">Monitor upcoming contract expirations and execute extensions or non-renewal notices.</p>
        </div>
        
        <button 
          onClick={handleRunRenewalCheck}
          disabled={checking}
          className="px-4 py-2 bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-350 rounded-xl font-bold text-sm transition flex items-center gap-2 disabled:opacity-50"
        >
          <RefreshCw size={16} className={checking ? "animate-spin" : ""} />
          {checking ? "Checking..." : "Run Renewal Check"}
        </button>
      </div>

      {/* Filter Tabs & Views */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div className="flex bg-slate-900/60 p-1 rounded-xl border border-slate-800/80">
          {[
            { id: "7", label: "Critical (<7 days)" },
            { id: "30", label: "Warning (<30 days)" },
            { id: "90", label: "Notice (<90 days)" }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveFilterTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                activeFilterTab === tab.id 
                  ? "bg-slate-800 text-white shadow-sm" 
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex bg-slate-900/60 p-1 rounded-xl border border-slate-800/80 gap-1 shrink-0">
          {[
            { id: "list", icon: <List size={16} /> },
            { id: "calendar", icon: <Calendar size={16} /> }
          ].map((v) => (
            <button
              key={v.id}
              onClick={() => setViewMode(v.id)}
              className={`p-1.5 rounded-lg transition ${
                viewMode === v.id ? "bg-slate-800 text-white" : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {v.icon}
            </button>
          ))}
        </div>
      </div>

      {/* Main content view */}
      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </div>
      ) : error ? (
        <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-6 text-center max-w-md mx-auto">
          <AlertCircle className="text-red-500 mx-auto mb-3" size={32} />
          <p className="text-sm font-semibold text-white">Error Loading Renewals</p>
          <p className="text-xs text-slate-400 mt-1">{error}</p>
        </div>
      ) : (
        <>
          {viewMode === "list" && (
            <div className="flex flex-col gap-4">
              {contracts.length > 0 ? (
                contracts.map((c) => {
                  let urgencyColor = "border-blue-900/60 bg-blue-950/5";
                  let urgencyIcon = <Info className="text-blue-500" size={18} />;
                  let badge = <span className="bg-blue-900/20 text-blue-400 text-[10px] font-bold px-2 py-0.5 rounded border border-blue-900/30">Notice</span>;

                  if (c.days_left <= 7) {
                    urgencyColor = "border-red-900/50 bg-red-950/5";
                    urgencyIcon = <AlertCircle className="text-red-500" size={18} />;
                    badge = <span className="bg-red-900/20 text-red-400 text-[10px] font-bold px-2 py-0.5 rounded border border-red-900/30">Critical</span>;
                  } else if (c.days_left <= 30) {
                    urgencyColor = "border-amber-900/50 bg-amber-950/5";
                    urgencyIcon = <AlertTriangle className="text-amber-500" size={18} />;
                    badge = <span className="bg-amber-900/20 text-amber-400 text-[10px] font-bold px-2 py-0.5 rounded border border-amber-900/30">Warning</span>;
                  }

                  return (
                    <div key={c.id} className={`border rounded-2xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 transition hover:bg-slate-900/20 ${urgencyColor}`}>
                      <div className="flex gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center shrink-0 mt-0.5">
                          {urgencyIcon}
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-white flex items-center gap-2">
                            {c.title}
                            {badge}
                          </h4>
                          <p className="text-xs text-slate-400 mt-1">Counterparty: {c.counterparty} • Value: ₹{c.contract_value.toLocaleString('en-IN')}</p>
                          <p className="text-[11px] text-slate-500 mt-1">Expiry Date: {new Date(c.expiry_date).toLocaleDateString('en-IN', {day: '2-digit', month: 'short', year: 'numeric'})} • <strong>{c.days_left} days remaining</strong></p>
                        </div>
                      </div>

                      <div className="shrink-0">
                        <Link 
                          to={`/management/contracts/${c.id}`}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-850 text-slate-300 border border-slate-800 rounded-xl text-xs font-bold transition flex items-center gap-1"
                        >
                          Take Action <ChevronRight size={14} />
                        </Link>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-16 text-center bg-slate-900/10 border border-slate-800/80 rounded-2xl">
                  <CheckCircle2 size={32} className="text-green-500 mx-auto mb-2" />
                  <p className="text-sm text-slate-300 font-bold">No expiring contracts found</p>
                  <p className="text-xs text-slate-400 mt-1">All contracts are in compliance and outside the current warning window.</p>
                </div>
              )}
            </div>
          )}

          {viewMode === "calendar" && (
            <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-sm font-bold text-white">{monthName} {year}</h3>
                <span className="text-xxs text-slate-500 font-semibold">Expirations marked as calendar markers.</span>
              </div>

              {/* Grid 7 columns */}
              <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => (
                  <div key={day} className="py-2">{day}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-2">
                {calendarDays.map((dateVal, idx) => {
                  if (!dateVal) return <div key={idx} className="aspect-square bg-slate-950/20 border border-slate-900/10 rounded-xl" />;
                  
                  const dayVal = dateVal.getDate();
                  
                  // Filter contracts expiring this day
                  const expirations = contracts.filter(c => {
                    const expiry = new Date(c.expiry_date);
                    return expiry.getDate() === dayVal && expiry.getMonth() === month && expiry.getFullYear() === year;
                  });

                  return (
                    <div key={idx} className="aspect-square bg-slate-950/40 border border-slate-850/40 rounded-xl p-2 flex flex-col justify-between hover:border-slate-700 transition">
                      <span className="text-xs font-bold text-slate-400">{dayVal}</span>
                      <div className="flex flex-col gap-1 mt-1">
                        {expirations.map((exp) => (
                          <div 
                            key={exp.id} 
                            onClick={() => navigate(`/management/contracts/${exp.id}`)}
                            className={`text-[9px] font-bold px-1 py-0.5 rounded truncate cursor-pointer ${
                              exp.days_left <= 7 ? 'bg-red-950/30 text-red-400 border border-red-900/30' : 'bg-amber-950/30 text-amber-400 border border-amber-900/30'
                            }`}
                            title={exp.title}
                          >
                            {exp.title}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

    </div>
  );
}
