"use client";
import React, { useState } from 'react';
import { Star, Loader2 } from 'lucide-react';
import { useAuthStore } from '@/lib/store/authStore';
import { useToast } from '@/components/Toast';

interface CaseTrackingToggleProps {
  caseId: string;
  initialTracked?: boolean;
  disabled?: boolean;
  onChange?: (tracked: boolean) => void;
  showLabel?: boolean;
}

export default function CaseTrackingToggle({ caseId, initialTracked = false, disabled = false, onChange, showLabel = false }: CaseTrackingToggleProps) {
  const { token } = useAuthStore();
  const { showToast } = useToast();
  const [tracked, setTracked] = useState(initialTracked);
  const [loading, setLoading] = useState(false);

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled || loading || !caseId || !token) return;
    setLoading(true);
    const nextState = !tracked;
    
    // Optimistic UI
    setTracked(nextState);
    
    try {
      const apiBase = typeof window !== 'undefined' ? `http://${window.location.hostname || '127.0.0.1'}:8000` : 'http://127.0.0.1:8000';
      if (nextState) {
        const res = await fetch(`${apiBase}/court-intelligence/cases/${caseId}/track`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ notify_email: true })
        });
        if (!res.ok) throw new Error();
        showToast("Started tracking case alerts.", "star", "success");
      } else {
        const res = await fetch(`${apiBase}/court-intelligence/cases/${caseId}/track`, {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        if (!res.ok) throw new Error();
        showToast("Stopped tracking case alerts.", "star", "info");
      }
      onChange?.(nextState);
    } catch {
      // Rollback
      setTracked(!nextState);
      showToast("Failed to update tracking preferences.", "error", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={toggle}
      disabled={disabled || loading}
      title={disabled ? 'Cannot track unmatched case' : tracked ? 'Untrack case' : 'Track case'}
      className={`flex items-center gap-1.5 rounded-lg transition-all select-none bg-transparent border-none ${
        disabled
          ? 'opacity-30 cursor-not-allowed'
          : 'cursor-pointer hover:scale-105'
      }`}
    >
      {loading ? (
        <Loader2 size={16} className="animate-spin text-blue-500" />
      ) : (
        <Star
          size={16}
          className={tracked ? 'text-amber-500 fill-amber-500' : 'text-slate-400 hover:text-amber-500'}
        />
      )}
      {showLabel && (
        <span className={`text-xs font-semibold ${tracked ? 'text-amber-500' : 'text-slate-500'}`}>
          {tracked ? 'Tracking' : 'Track'}
        </span>
      )}
    </button>
  );
}
