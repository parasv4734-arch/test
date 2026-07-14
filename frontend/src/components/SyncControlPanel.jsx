import React, { useState, useEffect, useRef } from 'react';
import { Loader2, RefreshCw, AlertTriangle, CheckCircle } from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function SyncControlPanel({ onSyncSuccess }) {
  const [syncState, setSyncState] = useState('idle'); // 'idle' | 'syncing' | 'completed' | 'partial' | 'failed'
  const [runId, setRunId] = useState(null);
  const [courtsSucceeded, setCourtsSucceeded] = useState([]);
  const [courtsAttempted, setCourtsAttempted] = useState([]);
  const [courtsFailed, setCourtsFailed] = useState([]);
  const [toast, setToast] = useState(null);
  
  const pollIntervalRef = useRef(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 5000);
  };

  // Poll function
  const pollSyncRun = async (id) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/cause-list/sync-runs/${id}`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to fetch sync run detail.");
      const data = await res.json();
      
      setCourtsAttempted(data.courts_attempted || []);
      setCourtsSucceeded(data.courts_succeeded || []);
      setCourtsFailed(data.courts_failed || []);

      if (data.status === 'Completed') {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setSyncState('completed');
        showToast("✓ Sync complete — email digest dispatched.", 'success');
        
        // Auto-refresh the board table after 8 seconds
        setTimeout(() => {
          if (onSyncSuccess) onSyncSuccess();
        }, 8000);

        // Return button to idle after 12 seconds
        setTimeout(() => {
          setSyncState('idle');
          setRunId(null);
        }, 12000);
      } else if (data.status === 'PartialFailure') {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setSyncState('partial');
        const failedCount = (data.courts_failed || []).length;
        showToast(`⚠ Partial sync — ${failedCount} court(s) failed. Admin alerted.`, 'warning');
        
        setTimeout(() => {
          if (onSyncSuccess) onSyncSuccess();
        }, 8000);

        setTimeout(() => {
          setSyncState('idle');
          setRunId(null);
        }, 12000);
      } else if (data.status === 'Failed') {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        setSyncState('failed');
        showToast("✗ Sync failed — admin has been alerted.", 'error');

        setTimeout(() => {
          setSyncState('idle');
          setRunId(null);
        }, 12000);
      }
    } catch (err) {
      console.error("Error polling sync run:", err);
    }
  };

  // Check on mount if a sync is already running
  useEffect(() => {
    async function checkActiveSync() {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/cause-list/sync-runs`, {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });
        if (res.ok) {
          const data = await res.json();
          // Find if any run is 'Running'
          const activeRun = data.find(run => run.status === 'Running');
          if (activeRun) {
            setRunId(activeRun.id);
            setSyncState('syncing');
            pollSyncRun(activeRun.id);
            pollIntervalRef.current = setInterval(() => {
              pollSyncRun(activeRun.id);
            }, 4000);
          }
        }
      } catch (err) {
        console.error("Failed to check active sync:", err);
      }
    }
    checkActiveSync();
    
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, []);

  const handleTriggerSync = async () => {
    if (syncState === 'syncing') return;
    
    setSyncState('syncing');
    setCourtsAttempted([]);
    setCourtsSucceeded([]);
    setCourtsFailed([]);
    
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/cause-list/sync/trigger`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Sync trigger failed.");
      const data = await res.json();
      const id = data.sync_run_id || data.id;
      setRunId(id);
      
      // Start polling
      pollIntervalRef.current = setInterval(() => {
        pollSyncRun(id);
      }, 4000);
      
    } catch (err) {
      setSyncState('idle');
      showToast(`✗ Failed to trigger sync: ${err.message}`, 'error');
    }
  };

  const getProgressPercent = () => {
    if (courtsAttempted.length === 0) return 0;
    const completed = courtsSucceeded.length + courtsFailed.length;
    return Math.round((completed / courtsAttempted.length) * 100);
  };

  return (
    <div className="flex flex-col gap-2 items-end">
      {/* Toast popup */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] border p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-bounce ${
          toast.type === 'success' 
            ? 'bg-green-950/90 border-green-700 text-green-200' 
            : toast.type === 'warning'
              ? 'bg-yellow-950/90 border-yellow-700 text-yellow-200'
              : 'bg-red-950/90 border-red-700 text-red-200'
        }`}>
          {toast.type === 'success' && <CheckCircle className="text-green-400" size={18} />}
          {toast.type === 'warning' && <AlertTriangle className="text-yellow-400" size={18} />}
          {toast.type === 'error' && <AlertTriangle className="text-red-400" size={18} />}
          <span className="font-semibold text-xs">{toast.message}</span>
        </div>
      )}

      <button
        onClick={handleTriggerSync}
        disabled={syncState === 'syncing'}
        className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold py-2 px-4 rounded-xl flex items-center gap-2 transition shadow-lg shadow-blue-900/30 text-sm"
      >
        {syncState === 'syncing' ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Syncing...
          </>
        ) : (
          <>
            <RefreshCw size={16} />
            Force Live Sync
          </>
        )}
      </button>

      {syncState === 'syncing' && (
        <div className="w-56 bg-slate-950/60 border border-slate-900 p-2.5 rounded-lg flex flex-col gap-1.5 self-end">
          <div className="flex justify-between items-center text-[10px]">
            <span className="text-slate-400 font-semibold">Fetching court boards...</span>
            <span className="text-blue-400 font-bold">{getProgressPercent()}%</span>
          </div>
          <div className="w-full bg-slate-800 rounded-full h-1">
            <div 
              className="bg-blue-600 h-1 rounded-full transition-all duration-300"
              style={{ width: `${getProgressPercent()}%` }}
            ></div>
          </div>
          <div className="flex justify-between text-[9px] text-slate-500">
            <span>Attempted: {courtsAttempted.length}</span>
            <span>Courts: {courtsSucceeded.length}/{courtsAttempted.length}</span>
          </div>
        </div>
      )}
    </div>
  );
}
