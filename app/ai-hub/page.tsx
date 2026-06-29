"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import MarketingNavbar from "@/components/MarketingNavbar";
import MarketingFooter from "@/components/MarketingFooter";

interface Message {
  sender: "user" | "ai";
  text: string;
}

export default function AIHubPage() {
  const [messages, setMessages] = useState<Message[]>([
    { sender: "ai", text: "Hello! I am LexDocx AI, your enterprise legal assistant. Select one of the compliance operations below to see how I process litigation data, analyze contracts, and reconcile ledgers." }
  ]);
  const [isTyping, setIsTyping] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  const presets = [
    {
      id: "contract",
      label: "Scan Contract Risk",
      prompt: "Scan asset_purchase_agreement.pdf for liability overrides and compliance risks.",
      response: `[INGESTION COMPLETED: asset_purchase_agreement.pdf (2.4MB)]
============================================================
Analysis Scope: Indemnity, Liability Limits, & Renewal Terms
============================================================
✓ Overall Risk Score: MEDIUM-HIGH (68/100)

⚠️ Critical Risk Found: [Section 14.2] Liability Indemnity Cap
- Content: "Seller's aggregate liability under this Agreement shall not exceed 15% of annual transaction values."
- Violation: Standard partnership target is 100% liability cover for asset acquisitions. Flagged for renegotiation.

⚠️ Moderate Risk Found: [Section 9.5] Automatic Renewal
- Content: "Agreement automatically renews for successive 12-month periods unless written notice is given 90 days prior."
- Violation: Standard firm policy requires a 30-day notice period.

✓ Action Items:
1. Re-draft Section 14.2 to require 100% cap or minimum $1.2M insurance backed guarantee.
2. Adjust Section 9.5 notice period to 30 days.`
    },
    {
      id: "letter",
      label: "Draft Engagement Letter",
      prompt: "Draft a corporate engagement letter for Arthur Harrison for Case #2024-1102.",
      response: `[DRAFT GENERATED: ENGAGEMENT_LETTER_HARRISON.docx]
============================================================
LEXDOCX ENTERPRISE PARTNERS - CORPORATE ENGAGEMENT CONTRACT
============================================================
Date: October 24, 2026

TO: Arthur Harrison
RE: Representation in Case #2024-1102 (State of NY vs. Harrison)

Dear Mr. Harrison,

This letter confirms that LexDocx Enterprise Partners will represent you in connection with Case #2024-1102. 

1. Billing & Professional Fees:
We will represent you on an hourly fee schedule. Our standard rates are $450/hour for Senior Partners and $350/hour for Associates. Expenses and court fees will be billed at actual disbursements cost.

2. Trust Account Retainer:
A security deposit retainer of $15,000 USD is required prior to filing discovery motions. This retainer will be held in our audited Trust Capital Account in accordance with NY State Bar requirements.

Please review and sign this agreement to authorize case creation.

Sincerely,
Marcus Thorne
Senior Partner, LexDocx Enterprise Partners`
    },
    {
      id: "workload",
      label: "Summarize Q4 Load",
      prompt: "Summarize the workload and capacity limits for active partners.",
      response: `[ANALYTICS SUMMARY: Q4 OPERATIONAL AUDIT]
============================================================
Practice Load & Active Case Allocation Check
============================================================
✓ 1. Attorney Capacity Load:
- Senior Partners: 85% Load (Active Litigation & Auditing limits)
- Junior Associates: 42% Load (Available capacity: 58%)

✓ 2. Active Matters Allocation:
- Civil Litigation: 3 cases active (Thorne, Jenkins assigned)
- Corporate M&A: 1 case active (Vance assigned)
- Criminal Defense: 1 case in courtroom trials (Harrison)

✓ 3. Administrative Dispatch Logs:
- 12 automated email notifications sent today
- 3 dockets synchronized with Outlook Calendar
- Trust ledger checks: All balances reconciled at $1.2M USD.`
    }
  ];

  const handleTriggerPreset = (promptText: string, responseText: string) => {
    if (isTyping) return;

    setMessages((prev) => [...prev, { sender: "user", text: promptText }]);
    setIsTyping(true);

    setTimeout(() => {
      setIsTyping(false);
      setMessages((prev) => [...prev, { sender: "ai", text: responseText }]);
    }, 1200);
  };

  return (
    <div className="min-h-screen bg-[#fbf8fc] text-[#1b1b1e] font-sans flex flex-col pt-20">
      <MarketingNavbar />

      <main className="w-full">
        {/* Section 1: Hero */}
        <section className="relative min-h-[500px] flex items-center overflow-hidden bg-[#fbf8fc] border-b border-[#c5c6cf] [background-image:radial-gradient(#d5e0f7_0.5px,transparent_0.5px)] [background-size:24px_24px] py-16 px-8 md:px-12 w-full">
          <div className="absolute inset-0 pointer-events-none opacity-20">
            <div className="w-full h-full" style={{ background: "repeating-linear-gradient(45deg, #031635 0, #031635 1px, transparent 0, transparent 50%)", backgroundSize: "40px 40px" }}></div>
          </div>
          <div className="max-w-[1600px] mx-auto w-full relative z-10">
            <div className="max-w-2xl text-left">
              <span className="inline-block px-3 py-1 bg-[#d5e0f7] text-[#031635] rounded-full text-xs font-semibold uppercase mb-4">AI Powered Analytics</span>
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-[#031635] mb-6 leading-tight">Legal Intelligence, Redefined.</h1>
              <p className="text-lg text-[#545f72] mb-8 leading-relaxed">
                Harness the precision of Gemini-powered models to dissect complex legal documentation, identify risks, and accelerate your decision-making workflow.
              </p>
              <div className="flex gap-4">
                <Link
                  href="/free-trial"
                  className="bg-[#031635] text-white px-8 py-3 rounded-lg font-semibold flex items-center gap-2 hover:bg-[#1a2b4b] transition-colors text-decoration-none"
                >
                  Get Started
                  <span className="material-symbols-outlined">arrow_forward</span>
                </Link>
                <Link
                  href="/free-trial"
                  className="border border-[#c5c6cf] text-[#031635] px-8 py-3 rounded-lg font-semibold hover:bg-[#f5f3f6] transition-colors text-decoration-none"
                >
                  Watch Demo
                </Link>
              </div>
            </div>
          </div>
          <div className="hidden lg:block absolute right-[-10%] top-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-[#d8e2ff] rounded-full blur-[120px] opacity-20"></div>
        </section>

        {/* Section 2: AI Hub Showcase (Bento Grid) */}
        <section className="py-16 max-w-[1600px] mx-auto px-8 md:px-12 w-full text-left">
          <div className="mb-10">
            <h2 className="text-3xl font-semibold text-[#031635]">The AI Hub Showcase</h2>
            <p className="text-sm text-[#545f72] max-w-xl mt-1">A specialized suite of tools designed to handle the heavy lifting of legal review with absolute precision.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            {/* Large Feature: Executive Summaries */}
            <div className="md:col-span-8 bg-white border border-[#c5c6cf] p-6 rounded-xl flex flex-col justify-between group hover:shadow-md transition-all duration-300">
              <div>
                <div className="flex justify-between items-start mb-6">
                  <span className="material-symbols-outlined text-[#031635] text-[40px]">auto_awesome</span>
                  <span className="bg-[#d8e2ff] px-3 py-1 rounded text-xs font-semibold text-[#081b3a]">GEMINI 1.5 PRO</span>
                </div>
                <h3 className="text-xl font-bold text-[#031635] mb-2">Executive Summaries</h3>
                <p className="text-sm text-[#545f72] max-w-md">Condense thousands of pages into high-level, actionable briefs. Our LLM identifies the core legal arguments and key obligations in seconds.</p>
              </div>
              <div className="mt-8 border-t border-[#c5c6cf] pt-6">
                <img
                  className="rounded-lg h-64 w-full object-cover grayscale opacity-80 group-hover:grayscale-0 transition-all"
                  src="https://lh3.googleusercontent.com/aida-public/AB6AXuB-CAYKCzLOJpnpLVGeGmRyjqzs8ysDpVWim-qEotq0VkeGFZZnfPLl9c2sPORPMADdJpVAfC8GYyusdJ2kRjodWGafnFArTGoY66B88Yh00PmDm8BRyGPPdcn4cVoHKAOvP4wx9hVWqFCFiNXLdlSH_aT4_Ytn1GUCsQkSmDG3Jr3JN0KHm0yVy0x2uBHu3dLg-lKiSa0ZZPJZAg3wfUGJoMKtJIW86GR7exkxMhktscAcC8xGNaVg4dNH3fROCfpmb1g3X8cpWlA2"
                />
              </div>
            </div>

            {/* Small Feature: Risk Extraction */}
            <div className="md:col-span-4 bg-[#031635] text-white p-6 rounded-xl hover:shadow-md transition-all duration-300 flex flex-col justify-between">
              <div>
                <span className="material-symbols-outlined text-[#d8e2ff] text-[32px] mb-6">gavel</span>
                <h3 className="text-xl font-bold mb-2">Risk Extraction</h3>
                <p className="text-xs text-[#8293b8] mb-6 leading-relaxed">Automated detection of non-standard clauses and potential liability triggers across your entire repository.</p>
              </div>
              <ul className="space-y-2.5 p-0 list-none m-0 text-xs">
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[16px] text-[#d8e2ff]">check_circle</span> Deviation analysis</li>
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[16px] text-[#d8e2ff]">check_circle</span> Liability scoring</li>
                <li className="flex items-center gap-2"><span className="material-symbols-outlined text-[16px] text-[#d8e2ff]">check_circle</span> Regulatory alignment</li>
              </ul>
            </div>

            {/* Small Feature: Deadline Discovery */}
            <div className="md:col-span-4 bg-[#d5e0f7] text-[#586377] p-6 rounded-xl hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <span className="material-symbols-outlined text-[32px] text-[#031635] mb-6">event_upcoming</span>
                <h3 className="text-xl font-bold text-[#031635] mb-2">Deadline Discovery</h3>
                <p className="text-xs leading-relaxed">Never miss an expiration or renewal. AI automatically maps key dates from contracts into your calendar.</p>
              </div>
            </div>

            {/* Medium Feature: Knowledge Graph */}
            <div className="md:col-span-8 bg-white/70 backdrop-blur-md border border-[#c5c6cf] p-6 rounded-xl flex items-center gap-6">
              <div className="w-1/3 hidden sm:block">
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-20 bg-[#031635]/10 rounded"></div>
                  <div className="h-20 bg-[#031635]/20 rounded"></div>
                  <div className="h-20 bg-[#031635]/5 rounded"></div>
                  <div className="h-20 bg-[#031635]/15 rounded"></div>
                </div>
              </div>
              <div className="flex-1 text-left">
                <h3 className="text-xl font-bold text-[#031635] mb-2">Cross-Document Intelligence</h3>
                <p className="text-xs text-[#545f72] leading-relaxed">Identify relationships between disparate entities, master agreements, and sub-leases automatically.</p>
                <button className="mt-4 text-[#031635] font-bold text-xs flex items-center gap-1 uppercase tracking-wider border-none bg-transparent outline-none cursor-pointer">
                  Learn More <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Live Simulator Console (Interactive Workspace Add-on) */}
        <section className="py-12 max-w-[1600px] mx-auto px-8 md:px-12 w-full text-left">
          <div className="bg-white border border-[#c5c6cf] rounded-2xl shadow-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[500px]">
            {/* Preset Commands Menu */}
            <div className="lg:col-span-4 bg-[#fbf8fc] border-r border-[#c5c6cf] p-6 flex flex-col justify-between">
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-[#031635] uppercase tracking-wider">Cognitive Actions Console</h3>
                <p className="text-xs text-[#545f72] leading-relaxed">
                  Click any action below to trigger the AI cognitive processor and inspect the formatted terminal output in the secure simulation zone.
                </p>
                
                <div className="space-y-3 pt-2">
                  {presets.map((preset) => (
                    <button
                      key={preset.id}
                      disabled={isTyping}
                      onClick={() => handleTriggerPreset(preset.prompt, preset.response)}
                      className="w-full p-3 bg-white border border-[#c5c6cf] hover:border-[#031635] disabled:opacity-50 text-left rounded-xl transition-all hover:shadow-sm cursor-pointer flex items-center gap-2 outline-none font-semibold text-xs text-[#031635]"
                    >
                      <span className="material-symbols-outlined text-[#031635]">
                        {preset.id === "contract" ? "shield" : preset.id === "letter" ? "edit_document" : "analytics"}
                      </span>
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-6 border-t border-[#c5c6cf] text-[10px] text-[#545f72] leading-relaxed">
                * LexDocx AI utilizes local natural language models fine-tuned on corporate acquisition records.
              </div>
            </div>

            {/* Interactive Chat Console */}
            <div className="lg:col-span-8 flex flex-col justify-between h-[500px]">
              <div className="bg-[#031635] text-[#8293b8] px-6 py-3 border-b border-[#c5c6cf]/10 flex justify-between items-center text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-green-500"></span>
                  <span className="text-white">lexdocx_ai_service: active</span>
                </div>
                <span>Secured TLS 1.3</span>
              </div>

              <div className="flex-1 p-6 overflow-y-auto space-y-4 bg-slate-950 text-slate-200 font-mono text-xs custom-scrollbar">
                {messages.map((msg, index) => (
                  <div key={index} className={`flex flex-col ${msg.sender === "user" ? "items-end text-right" : "items-start text-left"}`}>
                    <p className="text-[10px] text-[#8293b8] mb-1 font-bold">
                      {msg.sender === "user" ? "LEGAL_PROFESSIONAL" : "LEXDOCX_AI"}
                    </p>
                    <div className={`p-3 rounded-xl max-w-[85%] whitespace-pre-wrap leading-relaxed ${
                      msg.sender === "user"
                        ? "bg-[#031635] text-white border border-[#1a2b4b]"
                        : "bg-[#1a2b4b]/60 text-slate-200 border border-white/5"
                    }`}>
                      {msg.text}
                    </div>
                  </div>
                ))}

                {isTyping && (
                  <div className="flex flex-col items-start text-left">
                    <p className="text-[10px] text-[#8293b8] mb-1 font-bold">LEXDOCX_AI</p>
                    <div className="p-3 rounded-xl bg-[#1a2b4b]/60 text-slate-200 border border-white/5 flex items-center gap-1.5">
                      <span className="w-2 h-2 bg-[#d8e2ff] rounded-full animate-bounce"></span>
                      <span className="w-2 h-2 bg-[#d8e2ff] rounded-full animate-bounce [animation-delay:0.2s]"></span>
                      <span className="w-2 h-2 bg-[#d8e2ff] rounded-full animate-bounce [animation-delay:0.4s]"></span>
                      <span className="text-[10px] text-[#8293b8] font-semibold tracking-wider ml-1">Analyzing...</span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="p-4 bg-slate-900 border-t border-white/5 flex justify-end">
                <button
                  onClick={() => setMessages([{ sender: "ai", text: "Hello! I am LexDocx AI, your enterprise legal assistant. Select one of the compliance operations below to see how I process litigation data, analyze contracts, and reconcile ledgers." }])}
                  className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-bold font-mono rounded-lg cursor-pointer transition-all border-none"
                >
                  Clear Terminal Logs
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Workflow Visualization */}
        <section className="py-16 bg-[#f5f3f6] border-y border-[#c5c6cf] w-full text-center">
          <div className="max-w-[1600px] mx-auto px-8 md:px-12">
            <div className="mb-12">
              <h2 className="text-3xl font-semibold text-[#031635]">The One-Click AI Route</h2>
              <p className="text-sm text-[#545f72] mt-1">Instant intelligence dispatched from ingest to action.</p>
            </div>
            
            <div className="relative">
              <div className="absolute top-1/2 left-0 w-full h-[2px] bg-[#c5c6cf] -translate-y-1/2 hidden md:block"></div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-8 relative z-10">
                {/* Step 1 */}
                <div className="flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-[#031635] flex items-center justify-center text-white mb-4 border-4 border-white shadow-md">
                    <span className="material-symbols-outlined">upload_file</span>
                  </div>
                  <h4 className="text-lg font-bold text-[#031635] mb-1">Ingest</h4>
                  <p className="text-xs text-[#545f72] max-w-[180px]">Drop PDF, Word, or Scanned docs into the secure portal.</p>
                </div>
                {/* Step 2 */}
                <div className="flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-[#031635] flex items-center justify-center text-white mb-4 border-4 border-white shadow-md">
                    <span className="material-symbols-outlined">psychology</span>
                  </div>
                  <h4 className="text-lg font-bold text-[#031635] mb-1">Analyze</h4>
                  <p className="text-xs text-[#545f72] max-w-[180px]">LexDocx AI scans for risk, key terms, and summary points.</p>
                </div>
                {/* Step 3 */}
                <div className="flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-[#031635] flex items-center justify-center text-white mb-4 border-4 border-white shadow-md">
                    <span className="material-symbols-outlined">description</span>
                  </div>
                  <h4 className="text-lg font-bold text-[#031635] mb-1">Generate</h4>
                  <p className="text-xs text-[#545f72] max-w-[180px]">Executive assessment reports are compiled instantly.</p>
                </div>
                {/* Step 4 */}
                <div className="flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-[#031635] flex items-center justify-center text-white mb-4 border-4 border-white shadow-md">
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>send</span>
                  </div>
                  <h4 className="text-lg font-bold text-[#031635] mb-1">Dispatch</h4>
                  <p className="text-xs text-[#545f72] max-w-[180px]">Secure reports emailed to legal teams with one click.</p>
                </div>
              </div>
            </div>

            <div className="mt-12 bg-white border border-[#c5c6cf] rounded-xl p-4 shadow-sm overflow-hidden">
              <img
                className="w-full h-80 object-cover rounded-lg"
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuAPMIkyIakk66KDgMGgynf2b9N0ayhrMOeCZjHLptv4eNuzfRm3myeB-GY2Nlv9ODPos7MmnLrFINROnKEOZqy8Yl9yVntFWJ_9euC8GmU1rCWC2HFg4WFrsxacNOQn7apZUhRSj8ZpEMK-7o0dR0canN7e0NeoF6-Lo_IcS4ZMz5KmaMyNLkgtrP-RWj1UsLVdsJJYhd-9ovWFe3WDrl9yF0-vyJXUtji72Cq9F_uG7khDbPiKLDhJmN4MuuH5FA_q9D9Zoi9WSeCX"
              />
            </div>
          </div>
        </section>

        {/* Section 4: Compliance & Security */}
        <section className="py-16 max-w-[1600px] mx-auto px-8 md:px-12 w-full text-left">
          <div className="flex flex-col lg:flex-row gap-12 items-center">
            <div className="lg:w-1/2 text-left">
              <h2 className="text-3xl font-semibold text-[#031635] mb-4">Compliance &amp; Security</h2>
              <p className="text-base text-[#545f72] mb-8 leading-relaxed">
                Security is not a feature; it's the foundation of LexDocx. Our proprietary <strong className="text-[#031635] font-bold">Ethics Guard</strong> module ensures that your data never leaves our private encrypted environment to train public models.
              </p>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-[#d5e0f7] rounded text-[#031635] flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">security</span>
                  </div>
                  <div>
                    <h5 className="font-bold text-[#031635] text-sm">AES-256</h5>
                    <p className="text-xs text-[#545f72]">Bank-grade encryption at rest and in transit.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-[#d5e0f7] rounded text-[#031635] flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">verified_user</span>
                  </div>
                  <div>
                    <h5 className="font-bold text-[#031635] text-sm">SOC2 Type II</h5>
                    <p className="text-xs text-[#545f72]">Independently audited compliance standards.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-[#d5e0f7] rounded text-[#031635] flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">vpn_lock</span>
                  </div>
                  <div>
                    <h5 className="font-bold text-[#031635] text-sm">Zero-Trust</h5>
                    <p className="text-xs text-[#545f72]">Strict access controls for your intellectual property.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-[#d5e0f7] rounded text-[#031635] flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">policy</span>
                  </div>
                  <div>
                    <h5 className="font-bold text-[#031635] text-sm">Ethics Guard</h5>
                    <p className="text-xs text-[#545f72]">Strict siloed environments for every enterprise.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:w-1/2 w-full">
              <div className="bg-[#e9e7eb] rounded-xl p-8 flex flex-col items-center justify-center text-center">
                <div className="relative w-48 h-48 mb-6 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-4 border-[#031635]/20 animate-ping"></div>
                  <div className="absolute inset-4 rounded-full border-4 border-[#031635]/40"></div>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="material-symbols-outlined text-[#031635] text-[64px]" style={{ fontVariationSettings: "'FILL' 1" }}>encrypted</span>
                  </div>
                </div>
                <h4 className="text-lg font-bold text-[#031635] mb-2">Institutional Trust</h4>
                <p className="text-xs text-[#545f72] max-w-xs">Trusted by over 450 global legal firms and Fortune 500 legal departments.</p>
                <div className="flex gap-6 mt-6 opacity-60 font-mono text-[#031635] font-bold text-sm">
                  <span>SOC2</span>
                  <span>ISO27001</span>
                  <span>GDPR</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 5: Demo CTA */}
        <section className="py-16 max-w-[1600px] mx-auto px-8 md:px-12 w-full text-center">
          <div className="bg-[#1a2b4b] rounded-3xl p-12 text-[#d8e2ff] relative overflow-hidden">
            <div className="absolute -top-24 -left-24 w-64 h-64 bg-[#031635] rounded-full blur-[80px] opacity-40"></div>
            <div className="absolute -bottom-24 -right-24 w-64 h-64 bg-[#031635] rounded-full blur-[80px] opacity-40"></div>
            <div className="relative z-10 space-y-6">
              <h2 className="text-3xl md:text-4xl font-bold text-white">Experience the AI Hub.</h2>
              <p className="text-base max-w-2xl mx-auto opacity-95">
                See how LexDocx can transform your legal workflow. Schedule a personalized walkthrough with our intelligence specialists today.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
                <Link
                  href="/free-trial"
                  className="bg-white text-[#031635] px-8 py-3 rounded-lg font-semibold hover:bg-[#efedf0] transition-colors text-decoration-none shadow"
                >
                  Book a Demo
                </Link>
                <Link
                  href="/pricing"
                  className="border border-white/30 text-white px-8 py-3 rounded-lg font-semibold hover:bg-white/10 transition-colors text-decoration-none"
                >
                  View Enterprise Pricing
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
