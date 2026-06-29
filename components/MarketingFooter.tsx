"use client";

import React from "react";
import Link from "next/link";

export default function MarketingFooter() {
  return (
    <footer className="bg-[#e4e2e5] py-16 px-8 md:px-12 border-t border-[#c5c6cf] text-[#1b1b1e]">
      <div className="max-w-[1600px] mx-auto grid grid-cols-1 md:grid-cols-4 gap-10">
        {/* Brand Column */}
        <div className="space-y-4">
          <div className="text-xl font-bold text-[#031635]">LexDocx</div>
          <p className="text-[#44474e] text-sm leading-relaxed">
            The legal operating system for the next generation of enterprise firms.
          </p>
          <div className="flex gap-4">
            <span className="material-symbols-outlined text-[#545f72] cursor-pointer hover:text-[#031635]">language</span>
            <span className="material-symbols-outlined text-[#545f72] cursor-pointer hover:text-[#031635]">shield</span>
            <span className="material-symbols-outlined text-[#545f72] cursor-pointer hover:text-[#031635]">contact_support</span>
          </div>
        </div>

        {/* Platform Column */}
        <div>
          <h5 className="text-[12px] font-semibold text-[#031635] uppercase tracking-wider mb-4">Platform</h5>
          <ul className="space-y-2 text-sm text-[#44474e] list-none p-0 m-0">
            <li><Link className="hover:text-[#031635] text-decoration-none" href="/">Case Management</Link></li>
            <li><Link className="hover:text-[#031635] text-decoration-none" href="/ai-hub">AI Document Analysis</Link></li>
            <li><Link className="hover:text-[#031635] text-decoration-none" href="/pricing">Time &amp; Billing</Link></li>
            <li><Link className="hover:text-[#031635] text-decoration-none" href="/solutions">Security &amp; Compliance</Link></li>
          </ul>
        </div>

        {/* Company Column */}
        <div>
          <h5 className="text-[12px] font-semibold text-[#031635] uppercase tracking-wider mb-4">Company</h5>
          <ul className="space-y-2 text-sm text-[#44474e] list-none p-0 m-0">
            <li><Link className="hover:text-[#031635] text-decoration-none" href="#">About LexDocx</Link></li>
            <li><Link className="hover:text-[#031635] text-decoration-none" href="#">Careers</Link></li>
            <li><Link className="hover:text-[#031635] text-decoration-none" href="#">Trust Center</Link></li>
            <li><Link className="hover:text-[#031635] text-decoration-none" href="#">Legal Notices</Link></li>
          </ul>
        </div>

        {/* Newsletter Column */}
        <div className="space-y-4">
          <h5 className="text-[12px] font-semibold text-[#031635] uppercase tracking-wider">Newsletter</h5>
          <p className="text-xs text-[#44474e]">Legal intelligence insights, delivered weekly.</p>
          <div className="flex">
            <input
              className="w-full bg-white border border-[#c5c6cf] rounded-l px-3 py-2 text-sm outline-none focus:border-[#031635]"
              placeholder="Email address"
              type="email"
            />
            <button className="bg-[#031635] text-[#ffffff] px-3 rounded-r material-symbols-outlined border-none flex items-center justify-center">
              arrow_forward
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-[1600px] mx-auto mt-12 pt-8 border-t border-[#c5c6cf] flex flex-col md:flex-row justify-between items-center gap-4">
        <span className="text-xs text-[#44474e]">
          © 2024 LexDocx Enterprise OS. All rights reserved. SOC 2 Type II Certified.
        </span>
        <div className="flex gap-6 text-xs text-[#44474e]">
          <Link className="hover:text-[#031635] text-decoration-none" href="#">Privacy Policy</Link>
          <Link className="hover:text-[#031635] text-decoration-none" href="#">Terms of Service</Link>
          <Link className="hover:text-[#031635] text-decoration-none" href="#">SLA</Link>
        </div>
      </div>
    </footer>
  );
}
