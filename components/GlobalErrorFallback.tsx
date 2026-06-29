"use client";

import React from "react";

export default function GlobalErrorFallback({
  error,
  resetErrorBoundary,
}: {
  error?: Error;
  resetErrorBoundary?: () => void;
}) {
  return (
    <div className="min-h-screen w-full bg-[#031635] flex items-center justify-center p-6 text-white font-sans">
      <div className="max-w-md w-full bg-white/5 border border-white/10 backdrop-blur-md rounded-2xl p-8 text-center flex flex-col items-center shadow-2xl">
        <div className="w-16 h-16 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mb-6 border border-rose-500/30">
          <span className="material-symbols-outlined text-3xl">warning</span>
        </div>
        <h1 className="text-2xl font-bold text-white mb-2">Something Went Wrong</h1>
        <p className="text-xs text-slate-300 leading-relaxed mb-6">
          An unexpected system exception occurred. Our telemetry logging has recorded this incident for inspection.
        </p>
        <div className="flex gap-4 w-full">
          <button
            onClick={() => {
              if (resetErrorBoundary) resetErrorBoundary();
              else window.location.reload();
            }}
            className="flex-1 h-11 bg-[#bd8a12] hover:bg-[#a6790f] text-white font-bold text-xs rounded-xl transition cursor-pointer border-none flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            Refresh Page
          </button>
          <button
            onClick={() => (window.location.href = "/dashboard")}
            className="flex-1 h-11 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl transition cursor-pointer border border-white/10 flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined text-base">dashboard</span>
            Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
