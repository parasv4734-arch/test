import React, { useState } from 'react';
import { Star, Loader2 } from 'lucide-react';
import axiosInstance from '../api/axiosInstance';

export default function CaseTrackingToggle({ caseId, initialTracked = false, disabled = false, onChange, showLabel = false }) {
  const [tracked, setTracked] = useState(initialTracked);
  const [loading, setLoading] = useState(false);

  const toggle = async (e) => {
    e.stopPropagation();
    if (disabled || loading || !caseId) return;
    setLoading(true);
    const nextState = !tracked;
    // Optimistic
    setTracked(nextState);
    try {
      if (nextState) {
        await axiosInstance.post(`/court-intelligence/cases/${caseId}/track`, { notify_email: true });
      } else {
        const apiBase = (() => {
          if (typeof window !== 'undefined') {
            let host = window.location.hostname || '127.0.0.1';
            if (host === 'localhost') host = '127.0.0.1';
            return `http://${host}:8000`;
          }
          return 'http://127.0.0.1:8000';
        })();
        const token = localStorage.getItem('lexdocx_token');
        await fetch(`${apiBase}/court-intelligence/cases/${caseId}/track`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      onChange?.(nextState);
    } catch {
      // Rollback
      setTracked(!nextState);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={toggle}
      disabled={disabled || loading}
      title={disabled ? 'Cannot track unmatched case' : tracked ? 'Untrack case' : 'Track case'}
      className={`flex items-center gap-1.5 rounded-lg transition-all select-none ${
        disabled
          ? 'opacity-30 cursor-not-allowed'
          : 'cursor-pointer hover:scale-110'
      }`}
    >
      {loading ? (
        <Loader2 size={16} className="animate-spin text-blue-400" />
      ) : (
        <Star
          size={16}
          className={tracked ? 'text-amber-400 fill-amber-400' : 'text-slate-500 hover:text-amber-300'}
        />
      )}
      {showLabel && (
        <span className={`text-xs font-semibold ${tracked ? 'text-amber-400' : 'text-slate-500'}`}>
          {tracked ? 'Tracking' : 'Track'}
        </span>
      )}
    </button>
  );
}
