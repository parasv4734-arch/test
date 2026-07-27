"use client";

import React, { useState } from "react";
import Link from "next/link";
import MarketingNavbar from "@/components/MarketingNavbar";
import MarketingFooter from "@/components/MarketingFooter";

export default function SolutionsPage() {
  const [imgError, setImgError] = useState(false);
  const [activeWorkflow, setActiveWorkflow] = useState<"litigation" | "corporate" | "ip">("litigation");

  const workflowDetails = {
    litigation: {
      systemId: "LITIGATION_ENGINE_V5.1",
      metricTitle1: "Incoming Mails",
      metricValue1: "1,204",
      metricTitle2: "Auto-Matched",
      metricValue2: "98.2%",
      bg: "bg-[#031635]"
    },
    corporate: {
      systemId: "ENTITY_RESOLVER_V3.8",
      metricTitle1: "Ingested Entities",
      metricValue1: "12,408",
      metricTitle2: "OCR Accuracy",
      metricValue2: "99.7%",
      bg: "bg-[#1a2b4b]"
    },
    ip: {
      systemId: "RENEWAL_WATCH_V2.4",
      metricTitle1: "Monitored Patents",
      metricValue1: "842",
      metricTitle2: "Sync Success",
      metricValue2: "100%",
      bg: "bg-[#545f72]"
    }
  };

  return (
    <div className="min-h-screen bg-[#fbf8fc] text-[#1b1b1e] font-sans flex flex-col pt-20">
      <MarketingNavbar />

      <main className="max-w-[1600px] mx-auto px-8 md:px-12 overflow-x-hidden w-full">
        {/* Hero Section */}
        <section className="py-16 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center relative">
          <div className="z-10">
            <span className="text-[#545f72] font-semibold tracking-wider uppercase text-xs">The Enterprise Standard</span>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold mt-2 mb-6 text-[#031635] leading-tight">
              Scalable Solutions for the Modern Barrister.
            </h1>
            <p className="text-lg text-[#44474e] max-w-xl mb-8 leading-relaxed">
              Tailored orchestration for Litigation, Corporate, Intellectual Property, and Family Law practices. LexDocx automates the friction of document lifecycle management so you can focus on the law.
            </p>
            <div className="flex gap-4">
              <Link
                href="/ai-hub"
                className="bg-[#031635] text-white px-8 py-3 rounded-lg font-semibold shadow hover:bg-[#1a2b4b] transition-all text-decoration-none"
              >
                Explore Intelligence
              </Link>
              <Link
                href="/pricing"
                className="border border-[#c5c6cf] px-8 py-3 rounded-lg font-semibold text-[#031635] hover:bg-[#f5f3f6] transition-all text-decoration-none"
              >
                View Pricing
              </Link>
            </div>
          </div>
          
          <div className="relative h-[450px] rounded-xl overflow-hidden shadow-lg border border-[#c5c6cf] bg-[#031635]">
            {!imgError ? (
              <img
                alt="Legal workspace"
                className="w-full h-full object-cover"
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuDr3SIBYTJqJ-giidtaPGbOI3avBGiT2g7qiDGRgvilRPsz2_IhskdqbTIVBRtGetKzTF1YmoijPln8cmX8D2JHInZ99i_zuEUDFho94ry6lcJmTwazHqJIPDMrauyYTHQmSZk5mCRp6YayEMKsBKY1adI0P9HDIQaeQ0P7uPUfZxaj5erKVmoxE5W7fEP4pi6fL2mM1cj89HeaTHRlekI2WNxhMZBX2T5ZH2ay-EL81bM2hBYaHbbaJyJ4-NfAtKm-Brqe9aq37dVi"
                onError={() => setImgError(true)}
              />
            ) : (
              <div className="w-full h-full p-8 flex flex-col justify-center items-center text-center text-white bg-gradient-to-br from-[#031635] via-[#1a2b4b] to-[#031635]">
                <span className="material-symbols-outlined text-5xl mb-4 text-[#bd8a12]">gavel</span>
                <h3 className="text-2xl font-bold mb-2">Practice Architecture Engine</h3>
                <p className="text-sm text-[#8293b8] max-w-md">Litigation • Corporate M&amp;A • IP Renewal Watch • Regulatory Compliance</p>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-tr from-[#031635]/20 to-transparent"></div>
          </div>
          
          <div className="absolute -right-20 top-20 w-96 h-96 bg-[#031635]/5 rounded-full blur-3xl -z-10"></div>
        </section>

        {/* Feature Grid (Bento Style) */}
        <section className="py-16">
          <div className="mb-10 text-center lg:text-left">
            <h2 className="text-3xl font-semibold text-[#031635]">Practice Architecture</h2>
            <p className="text-sm text-[#44474e] mt-1">Scalable frameworks designed for every firm size.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            {/* Small Firms */}
            <div className="md:col-span-4 bg-white border border-[#c5c6cf] p-6 rounded-xl hover:shadow-md transition-all">
              <span className="material-symbols-outlined text-[#031635] text-4xl mb-4">account_balance</span>
              <h3 className="text-lg font-bold text-[#031635] mb-2">Small Firms</h3>
              <p className="text-sm text-[#44474e] mb-6">
                Agile tools for boutique practices. Manage 100+ cases with a lean team using automated template generation.
              </p>
              <ul className="space-y-3 p-0 list-none m-0 text-xs">
                <li className="flex items-center gap-2 text-[#1b1b1e]">
                  <span className="material-symbols-outlined text-[#031635] text-[16px]">check_circle</span>
                  <span>Basic Document Automation</span>
                </li>
                <li className="flex items-center gap-2 text-[#1b1b1e]">
                  <span className="material-symbols-outlined text-[#031635] text-[16px]">check_circle</span>
                  <span>Email Integration</span>
                </li>
              </ul>
            </div>

            {/* Mid-Market */}
            <div className="md:col-span-8 bg-[#1a2b4b] p-6 rounded-xl text-white relative overflow-hidden flex flex-col justify-between">
              <div className="relative z-10">
                <span className="material-symbols-outlined text-white text-4xl mb-4">business_center</span>
                <h3 className="text-lg font-bold mb-2">Mid-Market</h3>
                <p className="text-sm text-[#d8e2ff] mb-6 max-w-lg">
                  Enhanced compliance and collaborative workflows for firms scaling toward national prominence. Real-time case allocation and workload balancing.
                </p>
              </div>
              <div className="flex gap-6 relative z-10">
                <div className="bg-white/10 p-3 rounded-lg backdrop-blur">
                  <div className="text-[10px] uppercase opacity-70">Uptime</div>
                  <div className="text-lg font-bold">99.99%</div>
                </div>
                <div className="bg-white/10 p-3 rounded-lg backdrop-blur">
                  <div className="text-[10px] uppercase opacity-70">Capacity</div>
                  <div className="text-lg font-bold">5k+ Assets</div>
                </div>
              </div>
              <div className="absolute top-0 right-0 w-1/3 h-full bg-white/5 skew-x-12 transform translate-x-20"></div>
            </div>

            {/* Global Enterprises */}
            <div className="md:col-span-7 bg-white border border-[#c5c6cf] p-6 rounded-xl hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <span className="material-symbols-outlined text-[#031635] text-4xl mb-4">public</span>
                <h3 className="text-lg font-bold text-[#031635] mb-2">Global Enterprises</h3>
                <p className="text-sm text-[#44474e] mb-6">
                  Multi-jurisdictional support with regional data residency, localized intelligence, and enterprise-grade security protocols (SOC2 Type II).
                </p>
              </div>
              <button className="text-[#031635] font-bold flex items-center gap-2 hover:gap-3 transition-all text-sm border-none bg-transparent outline-none cursor-pointer">
                Request Security Whitepaper <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </button>
            </div>

            {/* In-House Counsel */}
            <div className="md:col-span-5 bg-[#e9e7eb] border border-[#c5c6cf] p-6 rounded-xl">
              <span className="material-symbols-outlined text-[#031635] text-4xl mb-4">gavel</span>
              <h3 className="text-lg font-bold text-[#031635] mb-2">In-House Counsel</h3>
              <p className="text-sm text-[#44474e]">
                Focus on corporate governance and outside counsel management. Integrated legal spend tracking and risk assessment dashboards.
              </p>
            </div>
          </div>
        </section>

        {/* Deep Dive: Workflows */}
        <section className="py-16 border-y border-[#c5c6cf] my-16 px-8 rounded-xl bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] bg-[size:24px_24px]">
          <div className="max-w-4xl mx-auto text-center mb-12">
            <h2 className="text-3xl font-semibold text-[#031635] mb-4">Practice-Specific Workflows</h2>
            <p className="text-lg text-[#44474e]">
              Our automated email engine and case allocation logic adapt dynamically to the nuances of your field.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
            {/* Left Column selectors */}
            <div className="space-y-4">
              {/* Litigation */}
              <div
                onClick={() => setActiveWorkflow("litigation")}
                className={`p-6 rounded-lg border cursor-pointer transition-all ${
                  activeWorkflow === "litigation"
                    ? "border-[#031635] bg-white shadow"
                    : "border-[#c5c6cf] bg-white/50 hover:bg-white"
                }`}
              >
                <div className="flex justify-between items-center mb-2">
                  <h4 className="text-lg font-bold text-[#031635]">Litigation Engine</h4>
                  <span className="material-symbols-outlined text-[#031635]">bolt</span>
                </div>
                <p className="text-xs text-[#44474e]">
                  Automated filing deadline alerts and court document scraping. Maps incoming notices to specific case files instantly.
                </p>
              </div>

              {/* Corporate */}
              <div
                onClick={() => setActiveWorkflow("corporate")}
                className={`p-6 rounded-lg border cursor-pointer transition-all ${
                  activeWorkflow === "corporate"
                    ? "border-[#031635] bg-white shadow"
                    : "border-[#c5c6cf] bg-white/50 hover:bg-white"
                }`}
              >
                <div className="flex justify-between items-center mb-2">
                  <h4 className="text-lg font-bold text-[#031635]">Corporate Governance</h4>
                  <span className="material-symbols-outlined text-[#545f72]">settings_suggest</span>
                </div>
                <p className="text-xs text-[#44474e]">
                  Recursive entity tracking and board resolution automation. High-fidelity OCR for historical archive ingestion.
                </p>
              </div>

              {/* IP */}
              <div
                onClick={() => setActiveWorkflow("ip")}
                className={`p-6 rounded-lg border cursor-pointer transition-all ${
                  activeWorkflow === "ip"
                    ? "border-[#031635] bg-white shadow"
                    : "border-[#c5c6cf] bg-white/50 hover:bg-white"
                }`}
              >
                <div className="flex justify-between items-center mb-2">
                  <h4 className="text-lg font-bold text-[#031635]">IP &amp; Trademark</h4>
                  <span className="material-symbols-outlined text-[#545f72]">verified_user</span>
                </div>
                <p className="text-xs text-[#44474e]">
                  Automatic docketing and renewal tracking with international database synchronization.
                </p>
              </div>
            </div>

            {/* Right Column visualization terminal */}
            <div className={`rounded-xl p-6 flex flex-col justify-between relative min-h-[380px] text-white transition-colors duration-500 ${workflowDetails[activeWorkflow].bg}`}>
              <div className="absolute inset-0 overflow-hidden opacity-10">
                <div className="absolute top-10 left-10 w-40 h-1 bg-white rounded-full animate-pulse"></div>
                <div className="absolute top-20 left-20 w-64 h-1 bg-white rounded-full animate-pulse delay-75"></div>
                <div className="absolute top-30 left-10 w-32 h-1 bg-white rounded-full animate-pulse delay-150"></div>
              </div>

              <div className="relative z-10 bg-white/5 border border-white/20 rounded-xl p-6 backdrop-blur-md w-full h-full flex flex-col justify-between">
                <div className="flex items-center gap-2 mb-6">
                  <div className="w-3 h-3 rounded-full bg-green-400"></div>
                  <span className="text-[10px] font-semibold font-mono tracking-wider">SYSTEM ACTIVE: {workflowDetails[activeWorkflow].systemId}</span>
                </div>

                <div className="space-y-3 flex-grow font-mono text-[10px] text-slate-300">
                  {activeWorkflow === "litigation" && (
                    <>
                      <p className="text-green-400 font-bold">&gt; {workflowDetails.litigation.systemId} ACTIVE</p>
                      <p>&gt; Listening on active dockets/court-feeds...</p>
                      <p>&gt; Ingested notice: NY_v_Harrison.pdf (1.2MB)</p>
                      <p className="text-[#bcc7dd]">&gt; Auto-matched notice to Case File #1102 (Harrison)</p>
                      <p>&gt; Dispatched docket alert &amp; synced with Outlook Calendar.</p>
                    </>
                  )}
                  {activeWorkflow === "corporate" && (
                    <>
                      <p className="text-green-400 font-bold">&gt; {workflowDetails.corporate.systemId} ACTIVE</p>
                      <p>&gt; Ingesting asset_purchase_agreement.pdf (2.4MB)...</p>
                      <p>&gt; Scanning for indemnity overrides &amp; liability triggers...</p>
                      <p className="text-amber-300">&gt; Flagged Section 14.2: Indemnity cap below standard threshold.</p>
                      <p>&gt; Generated negotiation review document for Partner approval.</p>
                    </>
                  )}
                  {activeWorkflow === "ip" && (
                    <>
                      <p className="text-green-400 font-bold">&gt; {workflowDetails.ip.systemId} ACTIVE</p>
                      <p>&gt; Syncing with USPTO patent watch registry...</p>
                      <p>&gt; Identified 3 upcoming patent renewals for Q3 2026.</p>
                      <p className="text-[#bcc7dd]">&gt; Drafted notification email to client list (3 recipients).</p>
                      <p>&gt; Scheduled automated dispatch sequence.</p>
                    </>
                  )}
                </div>

                <div className="pt-6 grid grid-cols-2 gap-4 mt-6 border-t border-white/10">
                  <div className="p-4 bg-white/5 rounded border border-white/10 flex flex-col items-center justify-center">
                    <span className="text-[10px] text-white/50 mb-1">{workflowDetails[activeWorkflow].metricTitle1}</span>
                    <span className="text-xl font-bold font-mono">{workflowDetails[activeWorkflow].metricValue1}</span>
                  </div>
                  <div className="p-4 bg-white/5 rounded border border-white/10 flex flex-col items-center justify-center">
                    <span className="text-[10px] text-white/50 mb-1">{workflowDetails[activeWorkflow].metricTitle2}</span>
                    <span className="text-xl font-bold font-mono">{workflowDetails[activeWorkflow].metricValue2}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Case Study Teaser */}
        <section className="py-16">
          <div className="bg-white border-2 border-[#031635] rounded-xl overflow-hidden flex flex-col md:flex-row">
            <div className="md:w-1/3 h-64 md:h-auto">
              <img
                alt="Julian Thorne portrait"
                className="w-full h-full object-cover"
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuDIyCvL1uK1maxMwqKJoS9nqHFVfFY1dqqnNBK3kYnml8OQac9KXhpN0UjlQXnZkQDrf_AsFWyhYh9KAR69Rl6fgHUo6Le-dhYFWKUeZsuEYWX5LqvmZPmxoHGAur5vlx6LPJMsVjUbVUpYUyUNaeCUwwDHGrO-kTj1fFWwS82g0UuLUjGWpmMxjy7dWj_4LDLafod7TG3fqWa1gTO_TtSq5VxPi7ZOeXPjHIwI-RlqBQXLuObv_VU_qzdlWOMJcofKVcgmT9NsKCOP"
              />
            </div>
            <div className="md:w-2/3 p-8 flex flex-col justify-center">
              <span className="material-symbols-outlined text-[#1a2b4b] text-5xl opacity-20 mb-4">format_quote</span>
              <blockquote className="text-xl font-bold text-[#031635] mb-6 italic leading-relaxed">
                &quot;LexDocx transformed our document ingestion. We've reduced administrative overhead by 40% across our litigation department, allowing our senior counsel to focus on strategy rather than paperwork.&quot;
              </blockquote>
              <div>
                <p className="text-lg font-bold text-[#031635]">Julian Thorne</p>
                <p className="text-xs text-[#44474e]">Managing Partner, Thorne &amp; Associates LLP</p>
              </div>
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="py-16 text-center bg-[#1a2b4b] rounded-xl my-16 relative overflow-hidden text-white">
          <div className="relative z-10 p-8">
            <h2 className="text-3xl font-bold mb-4">Find Your Firm's Fit</h2>
            <p className="text-sm text-[#d8e2ff] mb-8 max-w-2xl mx-auto">
              Join over 500 elite practices who have modernized their legal operating system with LexDocx.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                href="/free-trial"
                className="bg-white text-[#031635] px-8 py-3 rounded-lg font-semibold shadow hover:bg-[#e4e2e5] transition-all text-decoration-none"
              >
                Schedule Demo
              </Link>
              <Link
                href="/free-trial"
                className="border border-white/30 text-white px-8 py-3 rounded-lg font-semibold hover:bg-white/10 transition-all text-decoration-none"
              >
                Talk to Sales
              </Link>
            </div>
          </div>
          <div className="absolute -bottom-20 -left-20 w-64 h-64 bg-white/5 rounded-full blur-2xl"></div>
          <div className="absolute -top-20 -right-20 w-80 h-80 bg-white/5 rounded-full blur-3xl"></div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
