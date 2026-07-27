"use client";
import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw, X, Clock } from 'lucide-react';

function timeAgo(ts: string) {
  if (!ts) return '';
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString('en-IN');
}

interface RunData {
  status: 'Running' | 'Completed' | 'PartialFailure' | 'Failed';
  courts_attempted?: string[];
  courts_succeeded?: string[];
  courts_failed?: string[];
  total_listings_fetched?: number;
  total_matches_found?: number;
  triggered_at: string;
  completed_at?: string;
}

export default function PipelineStatusBadge({ run, onDismiss }: { run: RunData | null, onDismiss?: () => void }) {
  const [dismissed, setDismissed] = useState(false);

  if (!run || dismissed) return null;

  const { status, courts_attempted = [], courts_succeeded = [], courts_failed = [],
    total_listings_fetched, total_matches_found, triggered_at, completed_at } = run;

  const dismiss = () => {
    setDismissed(true);
    onDismiss?.();
  };

  if (status === 'Running') {
    return (
      <div className="relative bg-blue-950/20 border border-blue-900/40 rounded-xl p-4 flex flex-col gap-2 mb-6 overflow-hidden">
        <div className="flex items-center gap-3">
          <RefreshCw size={16} className="text-blue-500 animate-spin" />
          <span className="font-bold text-blue-800 text-sm">
            Pipeline Active — Syncing from {courts_attempted.length} court{courts_attempted.length !== 1 ? 's' : ''}...
          </span>
          <span className="ml-auto text-xs text-slate-500 flex items-center gap-1">
            <Clock size={11} /> Started {timeAgo(triggered_at)}
          </span>
        </div>
        {courts_attempted.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pl-7">
            {courts_attempted.map(c => (
              <span key={c} className="px-2 py-0.5 bg-blue-50 border border-blue-200 rounded text-blue-700 text-xs font-semibold">{c}</span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5 pl-7 pt-1 flex-wrap">
          {['Downloading','Classifying','OCR','AI Extracting','Matching','Complete'].map((stage, i) => (
            <React.Fragment key={stage}>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all ${
                i === 0 ? 'bg-blue-600 text-white border-blue-500 animate-pulse' : 'bg-slate-100 border-slate-300 text-slate-400'
              }`}>{stage}</span>
              {i < 5 && <span className="text-slate-450 text-xs">›</span>}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  if (status === 'Completed') {
    return (
      <div className="relative bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3 mb-6">
        <CheckCircle2 size={16} className="text-green-600 shrink-0" />
        <span className="text-green-800 font-semibold text-sm flex-1">
          ✓ Sync Complete — <strong>{total_listings_fetched ?? '—'}</strong> listings &nbsp;|&nbsp;
          <strong>{total_matches_found ?? '—'}</strong> matched
          {completed_at && <span className="text-green-600 text-xs ml-2">{timeAgo(completed_at)}</span>}
        </span>
        <button onClick={dismiss} className="text-green-600 hover:text-green-800 transition bg-transparent border-none cursor-pointer">
          <X size={14} />
        </button>
      </div>
    );
  }

  if (status === 'PartialFailure') {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 mb-6">
        <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-amber-800 font-semibold text-sm">
            ⚠ Partial Sync — {courts_failed.length} court{courts_failed.length !== 1 ? 's' : ''} failed
          </p>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {courts_failed.map(c => (
              <span key={c} className="px-2 py-0.5 bg-red-50 border border-red-200 rounded text-red-700 text-xs font-semibold">{c} ✗</span>
            ))}
            {courts_succeeded.map(c => (
              <span key={c} className="px-2 py-0.5 bg-green-50 border border-green-200 rounded text-green-700 text-xs font-semibold">{c} ✓</span>
            ))}
          </div>
        </div>
        <button onClick={dismiss} className="text-amber-600 hover:text-amber-800 transition bg-transparent border-none cursor-pointer">
          <X size={14} />
        </button>
      </div>
    );
  }

  if (status === 'Failed') {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 mb-6">
        <XCircle size={16} className="text-red-600 shrink-0" />
        <span className="text-red-800 font-semibold text-sm flex-1">✗ Pipeline Failed — see sync log for details.</span>
        <button onClick={dismiss} className="text-red-600 hover:text-red-800 transition bg-transparent border-none cursor-pointer">
          <X size={14} />
        </button>
      </div>
    );
  }

  return null;
}
