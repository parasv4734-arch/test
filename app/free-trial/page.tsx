"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";

export default function FreeTrialPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);

  // Form Steps
  const [step, setStep] = useState(1);

  // Form Fields - Step 1
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Form Fields - Step 2
  const [firmName, setFirmName] = useState("");
  const [firmSize, setFirmSize] = useState("1-10 Employees");
  const [region, setRegion] = useState("North America");
  const [practiceArea, setPracticeArea] = useState("Corporate");

  // Form Fields - Step 3
  const [prefRedaction, setPrefRedaction] = useState(true);
  const [prefAlerts, setPrefAlerts] = useState(false);
  const [prefPrecedent, setPrefPrecedent] = useState(true);

  const handleNext = () => {
    if (step === 1) {
      if (!firstName.trim() || !lastName.trim() || !email.trim() || !password.trim()) {
        showToast("Please fill in all account fields.", "warning", "warning");
        return;
      }
      if (password.length < 8) {
        showToast("Password must be at least 8 characters long.", "warning", "warning");
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (!firmName.trim()) {
        showToast("Please provide your firm/organization name.", "warning", "warning");
        return;
      }
      setStep(3);
    }
  };

  const handleBack = () => {
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (step < 3) {
      handleNext();
      return;
    }

    setLoading(true);
    // Derive corporateUsername from email (e.g. john.doe from john.doe@firm.com)
    const corporateUsername = email.includes("@") ? email.split("@")[0] : email;

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          firstName,
          lastName,
          corporateUsername,
          password,
          title: "Senior Partner" // Standard default for self-registered ADMINs
        })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Registration failed");
      }

      showToast("Trial account registered successfully! Redirecting to login...", "check_circle", "success");
      
      setTimeout(() => {
        router.push("/login");
      }, 1500);
    } catch (err: any) {
      showToast(err.message || "Failed to register trial account", "error", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fbf8fc] text-[#1b1b1e] font-sans flex flex-col justify-between">
      {/* TopNavBar */}
      <header className="bg-white border-b border-[#c5c6cf] w-full px-8 py-4 max-w-[1600px] mx-auto flex justify-between items-center sticky top-0 z-50">
        <div className="flex items-center gap-2">
          <Link href="/" className="text-decoration-none text-xl font-bold text-[#031635]">LexDocx</Link>
          <span className="bg-[#d5e0f7] text-[#586377] px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider">ENTERPRISE</span>
        </div>
        <div className="flex items-center gap-6">
          <div className="hidden md:flex items-center gap-2 text-[#545f72] text-[12px] font-semibold">
            <span className="material-symbols-outlined text-[18px]">verified_user</span>
            <span>SECURE ONBOARDING</span>
          </div>
          <Link className="text-[#545f72] hover:text-[#031635] text-xs font-semibold underline text-decoration-none" href="/login">
            Already have an account?
          </Link>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-grow flex flex-col items-center py-12 px-8">
        <div className="w-full max-w-[1200px] grid grid-cols-1 lg:grid-cols-12 gap-12 items-start text-left">
          {/* Left Column: Branding & Benefits */}
          <div className="lg:col-span-5 flex flex-col gap-8 lg:sticky lg:top-24">
            <div className="space-y-3">
              <h1 className="text-3xl md:text-4xl font-bold text-[#031635] leading-tight">
                Secure your future with the world's most advanced Legal OS.
              </h1>
              <p className="text-[#44474e] text-base leading-relaxed">
                Experience deep-focus document intelligence and institution-grade security for 14 days, entirely free.
              </p>
            </div>

            {/* 14 Day Countdown Visual */}
            <div className="bg-[#efedf0] border border-[#c5c6cf] p-4 rounded-lg flex items-center gap-4">
              <div className="relative w-16 h-16 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90">
                  <circle cx="32" cy="32" fill="transparent" r="28" stroke="#e4e2e5" strokeWidth="4"></circle>
                  <circle cx="32" cy="32" fill="transparent" r="28" stroke="#031635" strokeDasharray="176" strokeDashoffset="44" strokeLinecap="round" strokeWidth="4"></circle>
                </svg>
                <span className="absolute font-bold text-[#031635] text-lg">14</span>
              </div>
              <div>
                <p className="font-bold text-[#031635] leading-none">Days remaining</p>
                <p className="text-xs text-[#545f72] mt-1">Full access to all LexDocx Intelligence features.</p>
              </div>
            </div>

            {/* Trust Badges */}
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="bg-[#1a2b4b] p-2 rounded-full text-white flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px]">enhanced_encryption</span>
                </div>
                <div>
                  <h4 className="font-bold text-[#031635] text-sm">Bank-Grade Encryption</h4>
                  <p className="text-xs text-[#545f72]">AES-256 bit encryption at rest and in transit for all firm data.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="bg-[#1a2b4b] p-2 rounded-full text-white flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px]">shield_person</span>
                </div>
                <div>
                  <h4 className="font-bold text-[#031635] text-sm">SOC2 Type II Compliance</h4>
                  <p className="text-xs text-[#545f72]">Independently audited security controls for enterprise-grade safety.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="bg-[#1a2b4b] p-2 rounded-full text-white flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px]">neurology</span>
                </div>
                <div>
                  <h4 className="font-bold text-[#031635] text-sm">AI-Powered Productivity</h4>
                  <p className="text-xs text-[#545f72]">Proprietary LLM layers designed to redact and summarize legal texts.</p>
                </div>
              </div>
            </div>

            {/* Testimonial Visual */}
            <div className="p-4 bg-[#f5f3f6] rounded-xl border border-[#c5c6cf] relative overflow-hidden">
              <div className="absolute top-0 right-0 p-2 opacity-10">
                <span className="material-symbols-outlined text-[64px]">format_quote</span>
              </div>
              <p className="italic text-[#545f72] mb-4 text-xs leading-relaxed">
                &quot;LexDocx has transformed our contract lifecycle from weeks to hours. The security layer is unmatched in the industry.&quot;
              </p>
              <div className="flex items-center gap-3">
                <img
                  alt="Profile"
                  className="w-10 h-10 rounded-full object-cover border border-[#c5c6cf]"
                  src="https://lh3.googleusercontent.com/aida-public/AB6AXuBnO6we3HaF4wm9py0d9KxcysaMZKAAwmCy4x3uGd6KSOIvMlJjlE6ntvTmjx_wBVWSA0G0_h058qvNkrIahHPfvfT3xzq0UqthSH_YG8GmFi3bosguS8lQoKor8NClplQSn8Zs9pbjtJ9X_6LTCoGFQ9kCfMVgAN6wU_dT8KwXaXa_RE-bRfGc1dG-FzFpOp9uYwNgKk9GNJSx8LdWQkRG2yNquV_l03ybhJzGEO8pP0aXug_U7zXO-NbW_aYmeWiXgTwSOzheWTm7"
                />
                <div>
                  <p className="text-xs font-bold text-[#031635]">David Sterling</p>
                  <p className="text-[10px] text-[#545f72]">Managing Partner, Sterling &amp; Associates</p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Multi-Step Form */}
          <div className="lg:col-span-7 w-full">
            <div className="bg-white border border-[#c5c6cf] rounded-xl shadow-sm overflow-hidden flex flex-col">
              {/* Form Progress Bar */}
              <div className="flex w-full bg-[#f5f3f6] h-1.5">
                <div
                  className="bg-[#031635] h-full transition-all duration-500"
                  style={{ width: step === 1 ? "33.33%" : step === 2 ? "66.66%" : "100%" }}
                ></div>
              </div>

              <div className="p-8 md:p-10 flex flex-col gap-6">
                <div className="flex justify-between items-end gap-4">
                  <div>
                    <span className="text-[10px] text-[#031635] font-bold uppercase tracking-widest">
                      Step {step} of 3
                    </span>
                    <h2 className="text-xl font-bold text-[#031635] mt-1">
                      {step === 1 ? "Account Details" : step === 2 ? "Firm Information" : "Intelligence Preferences"}
                    </h2>
                  </div>
                  <div className="bg-[#d5e0f7] text-[#031635] px-3 py-1 rounded-full text-[9px] font-bold flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">credit_card_off</span>
                    NO CREDIT CARD REQUIRED
                  </div>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  {/* Step 1: Account Details */}
                  {step === 1 && (
                    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-bold text-[#545f72] uppercase tracking-wider">FIRST NAME</label>
                          <input
                            required
                            className="w-full p-3 border border-[#c5c6cf] rounded-lg focus:border-[#031635] outline-none text-sm transition-all bg-[#fbf8fc]"
                            placeholder="John"
                            type="text"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-bold text-[#545f72] uppercase tracking-wider">LAST NAME</label>
                          <input
                            required
                            className="w-full p-3 border border-[#c5c6cf] rounded-lg focus:border-[#031635] outline-none text-sm transition-all bg-[#fbf8fc]"
                            placeholder="Doe"
                            type="text"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold text-[#545f72] uppercase tracking-wider">WORK EMAIL</label>
                        <input
                          required
                          className="w-full p-3 border border-[#c5c6cf] rounded-lg focus:border-[#031635] outline-none text-sm transition-all bg-[#fbf8fc]"
                          placeholder="j.doe@firm.com"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold text-[#545f72] uppercase tracking-wider">PASSWORD</label>
                        <input
                          required
                          className="w-full p-3 border border-[#c5c6cf] rounded-lg focus:border-[#031635] outline-none text-sm transition-all bg-[#fbf8fc]"
                          placeholder="••••••••"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                        <p className="text-[10px] text-[#545f72]">Minimum 8 characters with at least one symbol.</p>
                      </div>
                    </div>
                  )}

                  {/* Step 2: Firm Information */}
                  {step === 2 && (
                    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold text-[#545f72] uppercase tracking-wider">FIRM / ORGANIZATION NAME</label>
                        <input
                          required
                          className="w-full p-3 border border-[#c5c6cf] rounded-lg focus:border-[#031635] outline-none text-sm transition-all bg-[#fbf8fc]"
                          placeholder="Global Legal Partners LLP"
                          type="text"
                          value={firmName}
                          onChange={(e) => setFirmName(e.target.value)}
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-bold text-[#545f72] uppercase tracking-wider">FIRM SIZE</label>
                          <select
                            className="w-full p-3 border border-[#c5c6cf] rounded-lg focus:border-[#031635] outline-none text-sm transition-all bg-white"
                            value={firmSize}
                            onChange={(e) => setFirmSize(e.target.value)}
                          >
                            <option>1-10 Employees</option>
                            <option>11-50 Employees</option>
                            <option>51-200 Employees</option>
                            <option>201-500 Employees</option>
                            <option>500+ Employees</option>
                          </select>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[10px] font-bold text-[#545f72] uppercase tracking-wider">REGION</label>
                          <select
                            className="w-full p-3 border border-[#c5c6cf] rounded-lg focus:border-[#031635] outline-none text-sm transition-all bg-white"
                            value={region}
                            onChange={(e) => setRegion(e.target.value)}
                          >
                            <option>North America</option>
                            <option>Europe</option>
                            <option>Asia-Pacific</option>
                            <option>Middle East &amp; Africa</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold text-[#545f72] uppercase tracking-wider">PRIMARY PRACTICE AREA</label>
                        <div className="grid grid-cols-2 gap-2 mt-1">
                          {["Corporate", "Litigation", "IP Law", "Real Estate"].map((area) => (
                            <button
                              key={area}
                              type="button"
                              onClick={() => setPracticeArea(area)}
                              className={`border p-3 rounded-lg text-xs text-left transition-all flex items-center justify-between outline-none cursor-pointer ${
                                practiceArea === area
                                  ? "border-[#031635] bg-[#d5e0f7] text-[#031635] font-semibold"
                                  : "border-[#c5c6cf] bg-white hover:border-[#031635] text-[#545f72]"
                              }`}
                            >
                              <span>{area}</span>
                              <span className="material-symbols-outlined text-[16px]">
                                {area === "Corporate" ? "business" : area === "Litigation" ? "gavel" : area === "IP Law" ? "lightbulb" : "home_work"}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Step 3: Intelligence Preferences */}
                  {step === 3 && (
                    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
                      <p className="text-xs text-[#545f72]">Tailor your intelligence engine. These preferences can be changed later.</p>
                      
                      <div className="flex flex-col gap-3">
                        {/* Redaction preference */}
                        <div className="flex items-center justify-between p-3 border border-[#c5c6cf] rounded-xl bg-[#fbf8fc]">
                          <div className="flex items-center gap-3">
                            <span className="material-symbols-outlined text-[#031635] text-[24px]">auto_fix_high</span>
                            <div>
                              <p className="font-bold text-xs text-[#031635]">Automated Redaction</p>
                              <p className="text-[10px] text-[#545f72] mt-0.5">Auto-detect PII and sensitive entities in uploads.</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPrefRedaction(!prefRedaction)}
                            className={`w-12 h-6 rounded-full relative transition-all border-none outline-none cursor-pointer ${
                              prefRedaction ? "bg-[#031635]" : "bg-[#efedf0]"
                            }`}
                          >
                            <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${prefRedaction ? "right-1" : "left-1"}`}></div>
                          </button>
                        </div>

                        {/* Alerts preference */}
                        <div className="flex items-center justify-between p-3 border border-[#c5c6cf] rounded-xl bg-[#fbf8fc]">
                          <div className="flex items-center gap-3">
                            <span className="material-symbols-outlined text-[#031635] text-[24px]">history_edu</span>
                            <div>
                              <p className="font-bold text-xs text-[#031635]">Contract Lifecycle Alerts</p>
                              <p className="text-[10px] text-[#545f72] mt-0.5">Notify on key expiration and renewal dates.</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPrefAlerts(!prefAlerts)}
                            className={`w-12 h-6 rounded-full relative transition-all border-none outline-none cursor-pointer ${
                              prefAlerts ? "bg-[#031635]" : "bg-[#efedf0]"
                            }`}
                          >
                            <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${prefAlerts ? "right-1" : "left-1"}`}></div>
                          </button>
                        </div>

                        {/* Precedent preference */}
                        <div className="flex items-center justify-between p-3 border border-[#c5c6cf] rounded-xl bg-[#fbf8fc]">
                          <div className="flex items-center gap-3">
                            <span className="material-symbols-outlined text-[#031635] text-[24px]">quick_reference_all</span>
                            <div>
                              <p className="font-bold text-xs text-[#031635]">Precedent Matching</p>
                              <p className="text-[10px] text-[#545f72] mt-0.5">Suggest similar clauses from your firm's repository.</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPrefPrecedent(!prefPrecedent)}
                            className={`w-12 h-6 rounded-full relative transition-all border-none outline-none cursor-pointer ${
                              prefPrecedent ? "bg-[#031635]" : "bg-[#efedf0]"
                            }`}
                          >
                            <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${prefPrecedent ? "right-1" : "left-1"}`}></div>
                          </button>
                        </div>
                      </div>

                      <div className="p-3 bg-[#ffdea6] text-[#271900] rounded-lg text-[10px] flex gap-2">
                        <span className="material-symbols-outlined text-[16px]">info</span>
                        <span>Intelligence preferences help us calibrate the legal LLM to your firm's specific dialect.</span>
                      </div>
                    </div>
                  )}

                  {/* Onboarding buttons */}
                  <div className="flex flex-col gap-2 mt-4">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full bg-[#031635] text-white py-3.5 rounded-lg text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-all shadow-md active:scale-[0.98] cursor-pointer border-none flex items-center justify-center gap-2"
                    >
                      {loading && <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>}
                      {step === 1 ? "Continue to Firm Information" : step === 2 ? "Continue to Intelligence Preferences" : "Complete Setup & Start Trial"}
                    </button>
                    {step > 1 && (
                      <button
                        type="button"
                        onClick={handleBack}
                        className="w-full text-[#545f72] py-2 text-xs font-semibold hover:text-[#031635] transition-all uppercase tracking-widest border-none bg-transparent outline-none cursor-pointer"
                      >
                        Go Back
                      </button>
                    )}
                  </div>
                </form>
                
                <p className="text-[10px] text-center text-[#545f72] mt-4 leading-relaxed">
                  By creating an account, you agree to LexDocx’s 
                  <a className="underline ml-1" href="#">Terms of Service</a> and 
                  <a className="underline ml-1" href="#">Privacy Policy</a>. 
                  Your data is stored in ISO 27001 certified data centers.
                </p>
              </div>
            </div>

            {/* Bottom Security Seals */}
            <div className="mt-8 flex justify-center gap-8 opacity-60">
              <div className="flex items-center gap-1 text-xs font-semibold text-[#545f72]">
                <span className="material-symbols-outlined text-[16px]">verified</span>
                ISO 27001
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-[#545f72]">
                <span className="material-symbols-outlined text-[16px]">lock</span>
                SSL ENCRYPTED
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-[#545f72]">
                <span className="material-symbols-outlined text-[16px]">workspace_premium</span>
                GDPR READY
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-[#c5c6cf] w-full py-8 px-8 flex flex-col md:flex-row justify-between items-center max-w-[1600px] mx-auto text-left">
        <div className="flex flex-col md:items-start items-center gap-1 mb-4 md:mb-0">
          <span className="text-base font-bold text-[#031635]">LexDocx</span>
          <p className="text-xs text-[#545f72]">© 2024 LexDocx Enterprise Legal OS. All rights reserved.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-6">
          <Link className="text-[#545f72] hover:text-[#031635] text-xs underline transition-all text-decoration-none" href="#">Privacy Policy</Link>
          <Link className="text-[#545f72] hover:text-[#031635] text-xs underline transition-all text-decoration-none" href="#">Terms of Service</Link>
          <Link className="text-[#545f72] hover:text-[#031635] text-xs underline transition-all text-decoration-none" href="#">Security</Link>
          <Link className="text-[#545f72] hover:text-[#031635] text-xs underline transition-all text-decoration-none" href="#">Regulatory Compliance</Link>
        </div>
      </footer>
    </div>
  );
}
