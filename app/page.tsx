"use client";

import React, { useState } from "react";
import Link from "next/link";
import MarketingNavbar from "@/components/MarketingNavbar";
import MarketingFooter from "@/components/MarketingFooter";

export default function LandingPage() {
  const [heroImgError, setHeroImgError] = useState(false);
  const [legacyImgError, setLegacyImgError] = useState(false);
  const [zenImgError, setZenImgError] = useState(false);

  return (
    <div className="min-h-screen bg-[#fbf8fc] text-[#1b1b1e] font-sans flex flex-col pt-20">
      <MarketingNavbar />

      {/* Hero Section */}
      <section className="pt-32 pb-16 px-8 md:px-12 max-w-[1600px] mx-auto overflow-hidden w-full">
        <div className="flex flex-col lg:flex-row items-center gap-12">
          {/* Left Hero Block */}
          <div className="w-full lg:w-1/2 space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-[#d5e0f7] rounded-full">
              <span className="material-symbols-outlined text-[16px] text-[#031635]" style={{ fontVariationSettings: "'FILL' 1" }}>auto_awesome</span>
              <span className="text-[10px] font-bold text-[#031635] tracking-wider uppercase">POWERED BY GOOGLE GEMINI</span>
            </div>
            
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-[#031635] leading-tight">
              Unify Your Practice with <span className="text-[#8293b8]">Deep Legal Intelligence.</span>
            </h1>
            
            <p className="text-lg text-[#545f72] max-w-xl leading-relaxed">
              The all-in-one ecosystem for elite firms, combining high-fidelity case management with Gemini-powered document analysis and automated communication matrices.
            </p>

            <div className="flex flex-wrap gap-4 pt-2">
              <Link
                href="/free-trial"
                className="bg-[#031635] text-[#ffffff] px-8 py-3 rounded-lg font-semibold shadow-md hover:scale-[0.98] transition-all duration-300 text-decoration-none"
              >
                Schedule an Enterprise Demo
              </Link>
              <Link
                href="/free-trial"
                className="border border-[#031635] text-[#031635] px-8 py-3 rounded-lg font-semibold hover:bg-[#f5f3f6] transition-colors text-decoration-none"
              >
                Explore Free Trial
              </Link>
            </div>
          </div>

          {/* Right Hero Block */}
          <div className="w-full lg:w-1/2 relative">
            <div className="absolute -top-12 -right-12 w-64 h-64 bg-[#1a2b4b] opacity-5 rounded-full blur-3xl"></div>
            <div className="relative rounded-xl border border-[#c5c6cf] shadow-lg overflow-hidden bg-white">
              {!heroImgError ? (
                <img
                  alt="LexDocx Dashboard Mockup"
                  className="w-full h-auto object-cover min-h-[300px]"
                  src="https://lh3.googleusercontent.com/aida-public/AB6AXuAL1lng-MdS3_yDW4UjYopNMkwyoL_5ue_LrLYUfyEurOse8bN0y5mpEPkyP_Wq8FVPWWG96C4XBOx76DISXLp_FHOoVEvLoTlRZIvgre_s9U0ATGYfYXo8x08zjh-mWVA8bt0DsXQeZP0P96Ag1xizRxDHq5mFQPLfxOy9ik-zbKHm0uwDmU1SeXrrzVeSt1cmE-rTB6mB-WvcvXoAFtnj-kxayIdI6m8hjee1OwkrvUsoNU7OKpPmo-TL1bPsLa9sU5z-PRzMrehb"
                  onError={() => setHeroImgError(true)}
                />
              ) : (
                <div className="p-6 bg-[#031635] text-white flex flex-col gap-4 min-h-[340px] justify-between">
                  <div className="flex items-center justify-between border-b border-[#8293b8]/30 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded bg-[#bd8a12] flex items-center justify-center text-xs font-bold">L</div>
                      <span className="font-bold text-sm">LexDocx Enterprise Cockpit</span>
                    </div>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-mono">LIVE MATRIX</span>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-white/10 p-3 rounded-lg border border-white/10">
                      <p className="text-[10px] text-[#8293b8]">Active Matters</p>
                      <p className="text-xl font-bold">14 Active</p>
                    </div>
                    <div className="bg-white/10 p-3 rounded-lg border border-white/10">
                      <p className="text-[10px] text-[#8293b8]">Trust Account</p>
                      <p className="text-xl font-bold">$1.28M</p>
                    </div>
                    <div className="bg-white/10 p-3 rounded-lg border border-white/10">
                      <p className="text-[10px] text-[#8293b8]">Gemini AI Status</p>
                      <p className="text-xl font-bold text-emerald-400">99.8% Optimal</p>
                    </div>
                  </div>
                  <div className="space-y-2 bg-white/5 p-3 rounded-lg">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-white/90">Asset Purchase Agreement - Pfizer M&amp;A</span>
                      <span className="text-amber-300 font-mono text-[10px]">90% Risk Clearance</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-white/90">State of NY v. Harrison - Depositions Ingested</span>
                      <span className="text-emerald-400 font-mono text-[10px]">Synced</span>
                    </div>
                  </div>
                </div>
              )}
              {/* Glass Overlay status */}
              <div className="absolute bottom-4 left-4 right-4 bg-white/80 backdrop-blur-md p-4 rounded-lg flex items-center justify-between border border-[#e2e8f0]">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-[#031635] flex items-center justify-center">
                    <span className="material-symbols-outlined text-white text-sm">security</span>
                  </div>
                  <span className="text-[12px] font-semibold text-[#031635]">Enterprise Data Encrypted (AES-256)</span>
                </div>
                <span className="text-[10px] font-bold text-[#8293b8]">SYSTEM STATUS: OPTIMAL</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem/Solution Section */}
      <section className="bg-[#f5f3f6] py-16 px-8 md:px-12 w-full">
        <div className="max-w-[1600px] mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl font-semibold text-[#031635]">Legacy Chaos vs. Administrative Zen</h2>
            <p className="text-sm text-[#545f72] mt-2">Why global firms are migrating to the LexDocx ecosystem.</p>
          </div>

          <div className="grid md:grid-cols-2 gap-8 items-stretch">
            {/* Legacy Card */}
            <div className="bg-white border border-[#c5c6cf] p-8 rounded-xl flex flex-col justify-between">
              <div>
                <span className="text-[12px] font-bold text-[#ba1a1a] tracking-widest uppercase block mb-4">Fragmented Legacy</span>
                <h3 className="text-xl font-bold text-[#031635] mb-4">The Cost of Friction</h3>
                <ul className="space-y-3 p-0 list-none m-0">
                  <li className="flex items-start gap-2 text-[#545f72]">
                    <span className="material-symbols-outlined text-[#ba1a1a]">close</span>
                    <span>Disparate tools for billing, filing, and research.</span>
                  </li>
                  <li className="flex items-start gap-2 text-[#545f72]">
                    <span className="material-symbols-outlined text-[#ba1a1a]">close</span>
                    <span>Manual document review causing associate burnout.</span>
                  </li>
                  <li className="flex items-start gap-2 text-[#545f72]">
                    <span className="material-symbols-outlined text-[#ba1a1a]">close</span>
                    <span>Clunky, 90s-era interfaces stalling productivity.</span>
                  </li>
                </ul>
              </div>
              <div className="mt-8 opacity-75">
                {!legacyImgError ? (
                  <img
                    alt="Messy Office Work"
                    className="rounded-lg h-32 w-full object-cover grayscale"
                    src="https://lh3.googleusercontent.com/aida-public/AB6AXuB4z_Q9DKr-6MdV2jw3IyI5lcarb9wJV4MBvCuG1usTODA_jnlbe903lvnLYgxdOtbmsXv_pexyRtkWmJlY6tYXKghrkD5X-vNtx7DPnBzay-Ra28vpctQrbaL1R05koBdcYw5g5EigYgdsx7xumJh88dXHrpcXB1rjtsRyVrkANU1m5ipNTK3Tr4mvjiY_uCpDfu-mo-GMjTWJIOwOVX7mkGvH0yEIA8HWGGdeTq1MT_N6y6HcsezteFs2_WkZJrOLo3X9P_A_e0Os"
                    onError={() => setLegacyImgError(true)}
                  />
                ) : (
                  <div className="rounded-lg h-32 w-full bg-[#fce8e6] border border-[#f5c2c7] p-4 flex flex-col justify-center items-center text-center text-[#ba1a1a]">
                    <span className="material-symbols-outlined text-3xl mb-1">running_with_errors</span>
                    <span className="text-xs font-bold uppercase tracking-wider">Disparate Legacy Tools &amp; Manual Friction</span>
                  </div>
                )}
              </div>
            </div>

            {/* LexDocx Card */}
            <div className="bg-[#1a2b4b] p-8 rounded-xl flex flex-col justify-between border border-[#031635] relative overflow-hidden text-white">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#d8e2ff] opacity-5 blur-2xl"></div>
              <div className="relative z-10">
                <span className="text-[12px] font-bold text-[#b6c6ef] tracking-widest uppercase block mb-4">LexDocx OS</span>
                <h3 className="text-xl font-bold text-white mb-4">Administrative Zen</h3>
                <ul className="space-y-3 p-0 list-none m-0">
                  <li className="flex items-start gap-2 text-[#b6c6ef]">
                    <span className="material-symbols-outlined text-[#d8e2ff]">check_circle</span>
                    <span className="text-white">Unified data-lake for every case file and motion.</span>
                  </li>
                  <li className="flex items-start gap-2 text-[#b6c6ef]">
                    <span className="material-symbols-outlined text-[#d8e2ff]">check_circle</span>
                    <span className="text-white">Instant AI summaries of 500+ page depositions.</span>
                  </li>
                  <li className="flex items-start gap-2 text-[#b6c6ef]">
                    <span className="material-symbols-outlined text-[#d8e2ff]">check_circle</span>
                    <span className="text-white">Beautiful, focus-driven UI for the modern barrister.</span>
                  </li>
                </ul>
              </div>
              <div className="mt-8 relative z-10">
                {!zenImgError ? (
                  <img
                    alt="Modern Legal Office"
                    className="rounded-lg h-32 w-full object-cover shadow-2xl"
                    src="https://lh3.googleusercontent.com/aida-public/AB6AXuCBoG36jcnPNcwDxbVfdChukFYUCUKq54cnoZPIfJp7nRcj-xkPrFyKdA05-vV0qpNZP5MjsT45TnutS9o2gke6FguoyGXyHclt6wIxD0YLq1Bf0kG1A82SaCBg_ZVZzmZCQJH8vTDsFKmneE22C-om44g8BiBtpK0FhS21xkgPShfoulMQ_klFYrpPaz20srQbynvqpUqQB9YtuagYtUFnHGUmlVHCBsPSwwn38csAqVT-nHwYjIwK8SyIoKe6idgFDfHOyZXR7x9_"
                    onError={() => setZenImgError(true)}
                  />
                ) : (
                  <div className="rounded-lg h-32 w-full bg-[#031635] border border-[#bd8a12]/40 p-4 flex flex-col justify-center items-center text-center text-[#d8e2ff]">
                    <span className="material-symbols-outlined text-3xl mb-1 text-[#bd8a12]">auto_awesome</span>
                    <span className="text-xs font-bold uppercase tracking-wider text-white">Unified AI Legal Intelligence Platform</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Module Showcase - Bento Grid */}
      <section className="py-16 px-8 md:px-12 max-w-[1600px] mx-auto w-full">
        <h2 className="text-3xl font-semibold text-[#031635] text-center mb-12">The Command Hub Modules</h2>
        
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-8">
          {/* AI Hub Card - Large */}
          <div className="md:col-span-2 lg:col-span-2 bg-white border border-[#c5c6cf] p-8 rounded-xl hover:border-[#031635] transition-all group duration-300 flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-lg bg-[#1a2b4b] flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <span className="material-symbols-outlined text-white" style={{ fontVariationSettings: "'FILL' 1" }}>psychology</span>
              </div>
              <h4 className="text-xl font-bold text-[#031635] mb-2">AI Command Hub</h4>
              <p className="text-[#545f72] text-sm leading-relaxed mb-6">
                Harness Google Gemini-powered intelligence for automated document analysis, risk detection, and deposition summaries in seconds.
              </p>
            </div>
            <div className="flex gap-2">
              <span className="px-3 py-1 bg-[#efedf0] text-[#44474e] text-xs font-semibold rounded">Document Intelligence</span>
              <span className="px-3 py-1 bg-[#efedf0] text-[#44474e] text-xs font-semibold rounded">Semantic Search</span>
            </div>
          </div>

          {/* Case Allocation Card */}
          <div className="bg-white border border-[#c5c6cf] p-8 rounded-xl hover:border-[#031635] transition-all duration-300 flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-lg bg-[#efedf0] flex items-center justify-center mb-6">
                <span className="material-symbols-outlined text-[#031635]">work</span>
              </div>
              <h4 className="text-lg font-bold text-[#031635] mb-2">Case Allocation</h4>
              <p className="text-[#545f72] text-xs leading-relaxed">
                Automated workload balancing and cross-practice workflow routing.
              </p>
            </div>
          </div>

          {/* Billing Card */}
          <div className="bg-white border border-[#c5c6cf] p-8 rounded-xl hover:border-[#031635] transition-all duration-300 flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-lg bg-[#efedf0] flex items-center justify-center mb-6">
                <span className="material-symbols-outlined text-[#031635]">payments</span>
              </div>
              <h4 className="text-lg font-bold text-[#031635] mb-2">Billing &amp; Trust</h4>
              <p className="text-[#545f72] text-xs leading-relaxed">
                Clio-inspired trust accounting and seamless automated invoicing.
              </p>
            </div>
          </div>

          {/* Calendar Card */}
          <div className="bg-white border border-[#c5c6cf] p-8 rounded-xl hover:border-[#031635] transition-all duration-300 flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-lg bg-[#efedf0] flex items-center justify-center mb-6">
                <span className="material-symbols-outlined text-[#031635]">calendar_today</span>
              </div>
              <h4 className="text-lg font-bold text-[#031635] mb-2">Firm Calendar</h4>
              <p className="text-[#545f72] text-xs leading-relaxed">
                ICS sync for court dates, depositions, and internal milestone tracking.
              </p>
            </div>
          </div>

          {/* Secure Portal Card - Large */}
          <div className="md:col-span-2 lg:col-span-2 bg-white border border-[#c5c6cf] p-8 rounded-xl hover:border-[#031635] transition-all flex flex-col md:flex-row gap-6 items-center duration-300">
            <div className="flex-1">
              <div className="w-12 h-12 rounded-lg bg-[#d5e0f7] flex items-center justify-center mb-6">
                <span className="material-symbols-outlined text-[#586377]">draw</span>
              </div>
              <h4 className="text-xl font-bold text-[#031635] mb-2">Client E-Signature Portal</h4>
              <p className="text-[#545f72] text-sm leading-relaxed">
                Encrypted, tamper-evident digital contract execution network with full IP and browser verification audit trails.
              </p>
            </div>
            <div className="w-full md:w-48 h-32 bg-[#efedf0] rounded-lg flex items-center justify-center">
              <span className="material-symbols-outlined text-[#031635] text-4xl">verified_user</span>
            </div>
          </div>

          {/* Compliance Card */}
          <div className="bg-white border border-[#c5c6cf] p-8 rounded-xl hover:border-[#031635] transition-all duration-300 flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-lg bg-[#efedf0] flex items-center justify-center mb-6">
                <span className="material-symbols-outlined text-[#031635]">gavel</span>
              </div>
              <h4 className="text-lg font-bold text-[#031635] mb-2">Ethics Guard</h4>
              <p className="text-[#545f72] text-xs leading-relaxed">
                Automated conflict checks and regulatory compliance logging.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Audience Value Matrix */}
      <section className="py-16 bg-[#031635] text-white w-full">
        <div className="max-w-[1600px] mx-auto px-8 md:px-12">
          <h2 className="text-3xl font-semibold text-white text-center mb-12">Multi-Stakeholder Architecture</h2>
          
          <div className="grid md:grid-cols-3 gap-8">
            {/* Partners Column */}
            <div className="space-y-4 border-l border-[#b6c6ef]/20 pl-6">
              <h4 className="text-xl font-bold text-[#b6c6ef]">Partners</h4>
              <p className="text-[#8293b8] text-sm">Financial Oversight &amp; Firm Performance</p>
              <ul className="space-y-2 text-[#8293b8] text-xs p-0 list-none m-0">
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Real-time profitability dashboards</li>
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Client retention analytics</li>
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Executive risk summaries</li>
              </ul>
            </div>

            {/* Associates Column */}
            <div className="space-y-4 border-l border-[#b6c6ef]/20 pl-6">
              <h4 className="text-xl font-bold text-[#b6c6ef]">Associates</h4>
              <p className="text-[#8293b8] text-sm">AI Acceleration &amp; Research Efficiency</p>
              <ul className="space-y-2 text-[#8293b8] text-xs p-0 list-none m-0">
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Gemini document drafting</li>
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Automatic time tracking</li>
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Seamless ICS case sync</li>
              </ul>
            </div>

            {/* Clients Column */}
            <div className="space-y-4 border-l border-[#b6c6ef]/20 pl-6">
              <h4 className="text-xl font-bold text-[#b6c6ef]">Clients</h4>
              <p className="text-[#8293b8] text-sm">Total Transparency &amp; Secure Access</p>
              <ul className="space-y-2 text-[#8293b8] text-xs p-0 list-none m-0">
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Secure document upload portal</li>
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Real-time status milestones</li>
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[#b6c6ef] text-[14px]">done</span> Encrypted video consultations</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Universal Access Hub */}
      <section className="py-16 px-8 md:px-12 bg-[#fbf8fc] w-full">
        <div className="max-w-4xl mx-auto">
          <div className="bg-white border border-[#c5c6cf] rounded-xl overflow-hidden shadow-md">
            <div className="p-8 bg-[#efedf0] border-b border-[#c5c6cf] text-center">
              <h2 className="text-2xl font-bold text-[#031635]">Universal Access Hub</h2>
              <p className="text-[#545f72] text-xs mt-2">Secure encrypted gateway for firm members and legal clients.</p>
            </div>
            
            <div className="grid md:grid-cols-2">
              {/* Firm Login Panel */}
              <div className="p-8 flex flex-col items-center text-center border-b md:border-b-0 md:border-r border-[#c5c6cf] hover:bg-[#efedf0] transition-colors group">
                <div className="w-16 h-16 rounded-full bg-[#031635] flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <span className="material-symbols-outlined text-white text-3xl">dashboard</span>
                </div>
                <h3 className="text-lg font-bold text-[#031635] mb-2">Firm Login</h3>
                <p className="text-[#545f72] text-xs mb-6">Access the central Command Dashboard, AI Hub, and practice management tools.</p>
                <Link
                  href="/login"
                  className="w-full bg-[#031635] text-white py-3 rounded text-xs font-semibold uppercase tracking-wider text-center text-decoration-none"
                >
                  Command Dashboard
                </Link>
              </div>

              {/* Client Login Panel */}
              <div className="p-8 flex flex-col items-center text-center hover:bg-[#efedf0] transition-colors group">
                <div className="w-16 h-16 rounded-full bg-[#d5e0f7] flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <span className="material-symbols-outlined text-[#031635] text-3xl">lock</span>
                </div>
                <h3 className="text-lg font-bold text-[#031635] mb-2">Client Login</h3>
                <p className="text-[#545f72] text-xs mb-6">Secure entry for documents, case updates, and encrypted communications.</p>
                <Link
                  href="/login"
                  className="w-full border border-[#031635] text-[#031635] py-3 rounded text-xs font-semibold uppercase tracking-wider text-center text-decoration-none hover:bg-[#f5f3f6] transition-colors"
                >
                  Secure Portal
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <MarketingFooter />
    </div>
  );
}
