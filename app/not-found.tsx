"use client";

import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full bg-[#031635] flex items-center justify-center p-6 text-white font-sans">
      <div className="max-w-md w-full bg-white/5 border border-white/10 backdrop-blur-md rounded-2xl p-8 text-center flex flex-col items-center shadow-2xl">
        <div className="w-16 h-16 rounded-full bg-[#bd8a12]/20 text-[#bd8a12] flex items-center justify-center mb-6 border border-[#bd8a12]/30">
          <span className="material-symbols-outlined text-3xl">find_in_page</span>
        </div>
        <h1 className="text-4xl font-extrabold text-white mb-2">404</h1>
        <h2 className="text-lg font-bold text-slate-200 mb-2">Resource Not Found</h2>
        <p className="text-xs text-slate-400 leading-relaxed mb-6">
          The requested page or matter record does not exist or may have been archived. Please verify the URL.
        </p>
        <Link
          href="/dashboard"
          className="w-full h-11 bg-[#bd8a12] hover:bg-[#a6790f] text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 no-underline"
        >
          <span className="material-symbols-outlined text-base">dashboard</span>
          Return to Cockpit
        </Link>
      </div>
    </div>
  );
}
