"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/lib/store/authStore";

export default function MarketingNavbar() {
  const pathname = usePathname();
  const { token, initialize, initialized } = useAuthStore();

  useEffect(() => {
    initialize();
  }, [initialize]);

  const navLinks = [
    { href: "/", label: "Platform" },
    { href: "/solutions", label: "Solutions" },
    { href: "/ai-hub", label: "Intelligence" },
    { href: "/pricing", label: "Pricing" },
  ];

  return (
    <header className="fixed top-0 left-0 right-0 h-20 bg-[#fbf8fc] border-b border-[#c5c6cf] z-[100] flex justify-between items-center px-8 md:px-12">
      {/* Brand Identity */}
      <Link href="/" className="flex items-center gap-3 text-decoration-none">
        <span className="text-xl md:text-2xl font-bold text-[#031635]">LexDocx</span>
        <span className="hidden md:block text-[12px] font-semibold text-[#545f72] tracking-[0.05em] uppercase">Enterprise</span>
      </Link>

      {/* Navigation Links */}
      <nav className="hidden md:flex items-center gap-8">
        {navLinks.map((link) => {
          const isActive = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`text-[14px] font-semibold transition-all cursor-pointer ${
                isActive
                  ? "text-[#031635] border-b-2 border-[#031635] pb-1"
                  : "text-[#44474e] hover:text-[#031635]"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>

      {/* CTA Buttons */}
      <div className="flex items-center gap-4">
        {initialized && token ? (
          <Link
            href="/dashboard"
            className="px-6 py-2.5 bg-[#031635] text-white hover:bg-[#1a2b4b] text-sm font-semibold rounded transition-all active:scale-[0.98] shadow-sm flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-sm">dashboard</span>
            Go to Cockpit
          </Link>
        ) : (
          <>
            <Link
              href="/login"
              className="border border-[#031635] text-[#031635] text-[12px] font-semibold px-4 py-2 rounded hover:bg-[#f5f3f6] transition-colors"
            >
              Login/Register
            </Link>
            <Link
              href="/free-trial"
              className="bg-[#031635] text-[#ffffff] text-[12px] font-semibold px-4 py-2 rounded hover:opacity-90 transition-opacity"
            >
              Start Free Trial
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
