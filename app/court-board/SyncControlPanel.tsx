"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2, RefreshCw, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { useToast } from '@/components/Toast';

const API_BASE = "http://localhost:8000";

// A sync run is considered stale/abandoned if it's been Running for more than 5 minutes
const STALE_RUN_THRESHOLD_MS = 5 * 60 * 1000;

interface SyncControlPanelProps {
  onSyncSuccess?: () => void;
  selectedDate?: string;
}

export default function SyncControlPanel({ onSyncSuccess, selectedDate }: SyncControlPanelProps) {
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'completed' | 'partial' | 'failed'>('idle');
  const [runId, setRunId] = useState<string | null>(null);
  const [courtsSucceeded, setCourtsSucceeded] = useState<string[]>([]);
  const [courtsAttempted, setCourtsAttempted] = useState<string[]>([]);
  const [courtsFailed, setCourtsFailed] = useState<string[]>([]);

  const { showToast } = useToast();
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const resetTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const refreshTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const clearAllTimers = useCallback(() => {
    if (pollIntervalRef.current) { clearInterval(pollIntervalRef.current); pollIntervalRef.current = null; }
    if (resetTimeoutRef.current) { clearTimeout(resetTimeoutRef.current); resetTimeoutRef.current = null; }
    if (refreshTimeoutRef.current) { clearTimeout(refreshTimeoutRef.current); refreshTimeoutRef.current = null; }
  }, []);

  const handleSyncFinished = useCallback((finalState: 'completed' | 'partial' | 'failed', toastMsg: string, toastIcon: string, toastType: "success" | "info" | "warning" | "error") => {
    clearAllTimers();
    setSyncState(finalState);

    if (finalState !== 'failed') {
      showToast(toastMsg, toastIcon, toastType);
      // Refresh board table quickly after completion
      refreshTimeoutRef.current = setTimeout(() => {
        if (onSyncSuccess) onSyncSuccess();
      }, 1500);
    } else {
      showToast(toastMsg, toastIcon, toastType);
    }

    // Return button to idle after 5 seconds
    resetTimeoutRef.current = setTimeout(() => {
      setSyncState('idle');
      setRunId(null);
    }, 5000);
  }, [clearAllTimers, onSyncSuccess, showToast]);

  // Poll a specific sync run by ID
  const pollSyncRun = useCallback(async (id: string) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/cause-list/sync-runs/${id}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to fetch sync run detail.");
      const data = await res.json();

      setCourtsAttempted(data.courts_attempted || []);
      setCourtsSucceeded(data.courts_succeeded || []);
      setCourtsFailed(data.courts_failed || []);

      if (data.status === 'Completed') {
        handleSyncFinished('completed', "Sync complete — email digest dispatched.", "check_circle", "success");
      } else if (data.status === 'PartialFailure') {
        const failedCount = (data.courts_failed || []).length;
        handleSyncFinished('partial', `Partial sync — ${failedCount} court(s) failed. Admin alerted.`, "warning", "warning");
      } else if (data.status === 'Failed') {
        handleSyncFinished('failed', "Sync failed — admin has been alerted.", "error", "error");
      }
      // 'Running' → continue polling
    } catch (err) {
      console.error("Error polling sync run:", err);
    }
  }, [handleSyncFinished]);

  // Start polling loop for a given run ID
  const startPolling = useCallback((id: string) => {
    // Clear any existing poll
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    // Immediate first poll
    pollSyncRun(id);
    // Then every 3 seconds
    pollIntervalRef.current = setInterval(() => { pollSyncRun(id); }, 3000);
  }, [pollSyncRun]);

  // On mount: check if a recent (non-stale) sync run is still Running
  useEffect(() => {
    async function checkActiveSync() {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/cause-list/sync-runs`, {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (!res.ok) return;
        const data = await res.json();

        const activeRun = data.find((run: any) => {
          if (run.status !== 'Running') return false;
          // Guard against stale abandoned runs: ignore if triggered_at is older than threshold
          if (run.triggered_at) {
            const triggeredAt = new Date(run.triggered_at).getTime();
            const ageMs = Date.now() - triggeredAt;
            if (ageMs > STALE_RUN_THRESHOLD_MS) return false;
          }
          return true;
        });

        if (activeRun) {
          setRunId(activeRun.id);
          setSyncState('syncing');
          startPolling(activeRun.id);
        }
      } catch (err) {
        console.error("Failed to check active sync:", err);
      }
    }
    checkActiveSync();

    return () => { clearAllTimers(); };
  }, [startPolling, clearAllTimers]);

  const handleTriggerSync = async () => {
    if (syncState === 'syncing') return;
    clearAllTimers();

    setSyncState('syncing');
    setCourtsAttempted([]);
    setCourtsSucceeded([]);
    setCourtsFailed([]);

    try {
      const token = localStorage.getItem("lexdocx_token");
      const url = selectedDate 
        ? `${API_BASE}/cause-list/sync/trigger?date=${selectedDate}`
        : `${API_BASE}/cause-list/sync/trigger`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error(errData.detail || "Sync trigger failed.");
      }
      const data = await res.json();
      const id = data.sync_run_id || data.id;
      if (!id) throw new Error("No sync run ID returned from server.");
      setRunId(id);
      startPolling(id);
    } catch (err: any) {
      setSyncState('idle');
      showToast(`Failed to trigger sync: ${err.message}`, "error", "error");
    }
  };

  const getProgressPercent = () => {
    if (courtsAttempted.length === 0) return 0;
    const completed = courtsSucceeded.length + courtsFailed.length;
    return Math.round((completed / courtsAttempted.length) * 100);
  };

  const syncStatusIcon = () => {
    if (syncState === 'completed') return <CheckCircle2 size={16} className="text-green-600" />;
    if (syncState === 'partial') return <AlertTriangle size={16} className="text-amber-600" />;
    if (syncState === 'failed') return <XCircle size={16} className="text-red-600" />;
    return null;
  };

  const syncButtonLabel = () => {
    if (syncState === 'syncing') return <><Loader2 size={16} className="animate-spin" /> Syncing...</>;
    if (syncState === 'completed') return <><CheckCircle2 size={16} /> Sync Done</>;
    if (syncState === 'partial') return <><AlertTriangle size={16} /> Partial Sync</>;
    if (syncState === 'failed') return <><XCircle size={16} /> Sync Failed</>;
    return <><RefreshCw size={16} /> Force Live Sync</>;
  };

  const syncButtonClass = () => {
    if (syncState === 'completed') return 'bg-green-600 hover:bg-green-700';
    if (syncState === 'partial') return 'bg-amber-500 hover:bg-amber-600';
    if (syncState === 'failed') return 'bg-red-600 hover:bg-red-700';
    return 'bg-primary hover:opacity-90';
  };

  return (
    <div className="flex flex-col gap-2 items-end">
      <button
        onClick={handleTriggerSync}
        disabled={syncState === 'syncing'}
        className={`${syncButtonClass()} disabled:opacity-50 text-white font-semibold py-2 px-4 rounded flex items-center gap-2 transition shadow-sm text-sm border-none cursor-pointer`}
      >
        {syncButtonLabel()}
      </button>

      {syncState === 'syncing' && (
        <div className="w-60 bg-surface border border-outline-variant p-2.5 rounded-lg flex flex-col gap-1.5 self-end shadow-sm">
          <div className="flex justify-between items-center text-[10px]">
            <span className="text-on-surface-variant font-semibold animate-pulse">Fetching court boards...</span>
            <span className="text-primary font-bold">{getProgressPercent()}%</span>
          </div>
          <div className="w-full bg-surface-container-high rounded-full h-1.5">
            <div
              className="bg-primary h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${getProgressPercent()}%` }}
            />
          </div>
          <div className="flex justify-between text-[9px] text-on-surface-variant">
            <span>Attempted: {courtsAttempted.length}</span>
            <span>Done: {courtsSucceeded.length + courtsFailed.length}/{courtsAttempted.length}</span>
          </div>
          {courtsFailed.length > 0 && (
            <div className="text-[9px] text-red-500 font-semibold">
              ⚠ Failed: {courtsFailed.join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
