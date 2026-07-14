import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw, X, Clock } from 'lucide-react';

function timeAgo(ts) {
  if (!ts) return '';
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString('en-IN');
}

export default function PipelineStatusBadge({ run, onDismiss }) {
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
      <div className="relative bg-blue-950/60 border border-blue-800/60 rounded-2xl p-4 flex flex-col gap-2 mb-6 overflow-hidden">
        {/* Animated shimmer */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute inset-y-0 -left-full w-1/2 bg-gradient-to-r from-transparent via-blue-500/5 to-transparent animate-[shimmer_2s_linear_infinite]" />
        </div>
        <div className="flex items-center gap-3">
          <RefreshCw size={16} className="text-blue-400 animate-spin" />
          <span className="font-bold text-blue-300 text-sm">
            Pipeline Active — Syncing from {courts_attempted.length} court{courts_attempted.length !== 1 ? 's' : ''}...
          </span>
          <span className="ml-auto text-xs text-blue-500 flex items-center gap-1">
            <Clock size={11} /> Started {timeAgo(triggered_at)}
          </span>
        </div>
        {courts_attempted.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pl-7">
            {courts_attempted.map(c => (
              <span key={c} className="px-2 py-0.5 bg-blue-900/60 border border-blue-800/60 rounded-lg text-blue-300 text-xs font-semibold">{c}</span>
            ))}
          </div>
        )}
        {/* Stage chips */}
        <div className="flex items-center gap-1.5 pl-7 pt-1 flex-wrap">
          {['Downloading','Classifying','OCR','AI Extracting','Matching','Complete'].map((stage, i) => (
            <React.Fragment key={stage}>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all ${
                i === 0 ? 'bg-blue-600/30 border-blue-500/60 text-blue-300 animate-pulse' : 'bg-slate-900/60 border-slate-700/60 text-slate-500'
              }`}>{stage}</span>
              {i < 5 && <span className="text-slate-600 text-xs">›</span>}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  if (status === 'Completed') {
    return (
      <div className="relative bg-green-950/40 border border-green-800/50 rounded-2xl p-4 flex items-center gap-3 mb-6">
        <CheckCircle2 size={16} className="text-green-400 shrink-0" />
        <span className="text-green-300 font-semibold text-sm flex-1">
          ✓ Sync Complete — <strong>{total_listings_fetched ?? '—'}</strong> listings &nbsp;|&nbsp;
          <strong>{total_matches_found ?? '—'}</strong> matched
          {completed_at && <span className="text-green-500 text-xs ml-2">{timeAgo(completed_at)}</span>}
        </span>
        <button onClick={dismiss} className="text-green-500 hover:text-green-300 transition">
          <X size={14} />
        </button>
      </div>
    );
  }

  if (status === 'PartialFailure') {
    return (
      <div className="bg-amber-950/40 border border-amber-800/50 rounded-2xl p-4 flex items-start gap-3 mb-6">
        <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-amber-300 font-semibold text-sm">
            ⚠ Partial Sync — {courts_failed.length} court{courts_failed.length !== 1 ? 's' : ''} failed
          </p>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {courts_failed.map(c => (
              <span key={c} className="px-2 py-0.5 bg-red-950/60 border border-red-800/50 rounded-lg text-red-300 text-xs font-semibold">{c} ✗</span>
            ))}
            {courts_succeeded.map(c => (
              <span key={c} className="px-2 py-0.5 bg-green-950/40 border border-green-800/40 rounded-lg text-green-400 text-xs font-semibold">{c} ✓</span>
            ))}
          </div>
        </div>
        <button onClick={dismiss} className="text-amber-500 hover:text-amber-300 transition">
          <X size={14} />
        </button>
      </div>
    );
  }

  if (status === 'Failed') {
    return (
      <div className="bg-red-950/40 border border-red-800/50 rounded-2xl p-4 flex items-center gap-3 mb-6">
        <XCircle size={16} className="text-red-400 shrink-0" />
        <span className="text-red-300 font-semibold text-sm flex-1">✗ Pipeline Failed. Admin alerted.</span>
        <button onClick={dismiss} className="text-red-500 hover:text-red-300 transition">
          <X size={14} />
        </button>
      </div>
    );
  }

  return null;
}
