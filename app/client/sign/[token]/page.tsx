"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'next/navigation';
import { 
  FileText, ShieldCheck, Loader2, CheckCircle2, 
  Download, CreditCard, Sparkles, UserCheck, AlertOctagon, Clock
} from 'lucide-react';
import { Dancing_Script } from 'next/font/google';

const dancingScript = Dancing_Script({ 
  subsets: ['latin'],
  weight: ['400', '700'],
  display: 'swap'
});

const API_BASE = "http://127.0.0.1:8000";

export default function ClientPortal() {
  const params = useParams();
  const token = params?.token as string;

  const [contractId, setContractId] = useState<string | null>(null);
  const [contract, setContract] = useState<any>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState(false);
  const [signed, setSigned] = useState(false);
  const [tokenExpired, setTokenExpired] = useState(false);
  
  // Signature form state
  const [activeTab, setActiveTab] = useState<'draw' | 'type'>('draw');
  const [typedName, setTypedName] = useState('');
  const [agreed, setAgreed] = useState(false);

  // Suggest changes state
  const [suggestChangesText, setSuggestChangesText] = useState('');
  const [submittingChanges, setSubmittingChanges] = useState(false);
  const [suggested, setSuggested] = useState(false);

  // Canvas drawing ref
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Parse JWT contractId from token on mount
  useEffect(() => {
    try {
      if (!token) throw new Error("No token provided");
      const parts = token.split('.');
      if (parts.length !== 3) throw new Error("Invalid JWT format");
      
      const payloadBase64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const payloadDecoded = JSON.parse(window.atob(payloadBase64));
      
      if (payloadDecoded.type !== "esign") {
        throw new Error("Invalid token type claim");
      }
      setContractId(payloadDecoded.contractId);
    } catch (err) {
      console.error(err);
      setTokenExpired(true);
      setLoading(false);
    }
  }, [token]);

  // Fetch contract data and trust ledger
  useEffect(() => {
    if (!contractId) return;

    async function fetchPortalData() {
      try {
        // Fetch contract details from client endpoint
        const res = await fetch(`${API_BASE}/contracts/${contractId}/sign?token=${token}`);
        if (!res.ok) {
          throw new Error("Token invalid or expired");
        }
        const contractData = await res.json();
        setContract(contractData);

        // Fetch trust account ledger
        const ledgerRes = await fetch(`${API_BASE}/matters/${contractData.matter_id}/trust-account`);
        if (ledgerRes.ok) {
          const ledgerData = await ledgerRes.json();
          setLedger(ledgerData);
        }
      } catch (err) {
        console.error(err);
        setTokenExpired(true);
      } finally {
        setLoading(false);
      }
    }

    fetchPortalData();
  }, [contractId, token]);

  // Configure canvas settings on tab switch
  useEffect(() => {
    if (activeTab === 'draw' && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#38bdf8'; // sky blue line
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
      }
    }
  }, [activeTab, contract]);

  // Canvas Drawing handlers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(offsetX, offsetY);
      setIsDrawing(true);
    }
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.lineTo(offsetX, offsetY);
      ctx.stroke();
    }
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  // Mobile Touch support for signature canvas
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const offsetX = touch.clientX - rect.left;
    const offsetY = touch.clientY - rect.top;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(offsetX, offsetY);
      setIsDrawing(true);
    }
    if (e.cancelable) e.preventDefault();
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const offsetX = touch.clientX - rect.left;
    const offsetY = touch.clientY - rect.top;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.lineTo(offsetX, offsetY);
      ctx.stroke();
    }
    if (e.cancelable) e.preventDefault();
  };

  const clearCanvas = () => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  // Submit Signature payload
  const handleSignExecute = async () => {
    if (!agreed) {
      alert("You must agree to electronic execution disclosure.");
      return;
    }

    let signature_b64 = "";
    let signer_name = "";

    if (activeTab === 'draw') {
      if (!canvasRef.current) return;
      signature_b64 = canvasRef.current.toDataURL("image/png");
      signer_name = contract.counterparty_name;
    } else {
      if (!typedName.trim()) {
        alert("Please type your name to sign.");
        return;
      }
      signer_name = typedName;
      // Draw typed name onto a temporary hidden canvas to convert to base64 image
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = 400;
      tempCanvas.height = 100;
      const tempCtx = tempCanvas.getContext("2d");
      if (tempCtx) {
        tempCtx.fillStyle = "#ffffff";
        tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
        tempCtx.font = `italic 32px ${dancingScript.style.fontFamily}, cursive`;
        tempCtx.fillStyle = "#0f172a";
        tempCtx.textAlign = "center";
        tempCtx.fillText(typedName, 200, 60);
        signature_b64 = tempCanvas.toDataURL("image/png");
      }
    }

    setSigning(true);

    try {
      // 1. Get client IP address
      let ip = "127.0.0.1";
      try {
        const ipRes = await fetch("https://api.ipify.org?format=json");
        const ipData = await ipRes.json();
        ip = ipData.ip;
      } catch (err) {
        console.warn("IP fetch fallback:", err);
      }

      // 2. Submit signature payload
      const signPayload = {
        signer_name: signer_name,
        signer_email: contract.counterparty_email,
        signer_role: "Client",
        signature_image_b64: signature_b64,
        audit_json: {
          ip_address: ip,
          browser: navigator.userAgent,
          platform: navigator.platform
        }
      };

      const res = await fetch(`${API_BASE}/contracts/${contractId}/sign?token=${token}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(signPayload)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to record signature.");
      }

      setSigned(true);
      setContract((prev: any) => ({ ...prev, status: "Executed" }));
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSigning(false);
    }
  };

  const handleSuggestChanges = async () => {
    if (!suggestChangesText.trim()) return;
    setSubmittingChanges(true);
    try {
      const res = await fetch(`${API_BASE}/contracts/${contractId}/suggest-changes?token=${token}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ suggested_changes: suggestChangesText })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to submit suggestions.");
      }

      setSuggested(true);
      setContract((prev: any) => ({
        ...prev,
        status: "Reviewed",
        suggested_changes: suggestChangesText
      }));
      alert("Your suggested changes have been submitted to the attorney for review.");
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSubmittingChanges(false);
    }
  };

  // Timeline State Helper
  const getTimelineSteps = (currentStatus: string) => {
    const states = ["Drafting", "Pending_Partner_Approval", "Dispatched_For_Esign", "Executed", "Archived"];
    const displayNames = ["Drafting", "Pending Approval", "Dispatched", "Executed", "Archived"];
    
    // Map Reviewed status to Dispatched_For_Esign index for visual timeline progression
    const activeStatus = currentStatus === "Reviewed" ? "Dispatched_For_Esign" : currentStatus;
    const currentIndex = states.indexOf(activeStatus);

    return displayNames.map((name, idx) => {
      const isCompleted = idx < currentIndex;
      const isActive = idx === currentIndex;
      return { name, isCompleted, isActive };
    });
  };

  // Main UI render
  if (loading) {
    return (
      <div className="min-h-screen bg-[#070b13] flex flex-col justify-center items-center text-[#e2e8f0] w-full">
        <Loader2 className="animate-spin text-blue-500 mb-4" size={48} />
        <p className="font-semibold text-slate-350">Validating client signature credentials...</p>
      </div>
    );
  }

  if (tokenExpired) {
    return (
      <div className="min-h-screen bg-[#070b13] flex flex-col justify-center items-center p-6 text-[#e2e8f0] w-full">
        <div className="bg-slate-900/40 border border-slate-800 p-8 rounded-2xl max-w-md text-center shadow-2xl flex flex-col items-center">
          <AlertOctagon size={48} className="text-red-500 mb-4" />
          <h1 className="text-2xl font-bold mb-2">Link Expired or Invalid</h1>
          <p className="text-slate-400 text-sm leading-relaxed mb-6">
            This e-signature link is invalid or has expired. For security reasons, signature invitations expire after set window durations. Please contact your attorney to receive a new signing invite.
          </p>
          <div className="text-xs text-slate-650 border-t border-slate-800 pt-4 w-full">
            LEXDOCX CLM E-Signature Integrity Portal
          </div>
        </div>
      </div>
    );
  }

  const timelineSteps = getTimelineSteps(contract?.status);

  return (
    <div className="min-h-screen bg-[#05070c] text-[#e2e8f0] p-6 md:p-12 font-sans flex flex-col justify-between w-full">
      
      {/* Firm branding header */}
      <div className="max-w-6xl mx-auto w-full border-b border-slate-900 pb-6 mb-8 flex justify-between items-center">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-blue-500" size={24} />
          <span className="font-bold tracking-widest text-sm text-slate-300 uppercase">LEXDOCX</span>
        </div>
        <div className="bg-slate-950 px-3 py-1 rounded text-xs text-slate-500 border border-slate-900">
          Client Execution Portal
        </div>
      </div>

      <div className="max-w-6xl mx-auto w-full flex-1 grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        
        {/* LEFT COLUMN: Summary, Timeline, Ledger */}
        <div className="lg:col-span-2 flex flex-col gap-8">
          
          {/* Timeline stepper */}
          <div className="bg-slate-950/60 border border-slate-900 rounded-2xl p-6 shadow-xl">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-550 mb-6">SECTION 1 — Document Timeline</h2>
            
            <div className="flex flex-col md:flex-row justify-between gap-6 md:gap-2">
              {timelineSteps.map((step, idx) => (
                <div key={idx} className="flex-1 flex flex-row md:flex-col items-center gap-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border transition ${
                    step.isActive 
                      ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-500/20' 
                      : step.isCompleted 
                        ? 'bg-green-950 border-green-800 text-green-400' 
                        : 'bg-slate-950 border-slate-900 text-slate-600'
                  }`}>
                    {step.isCompleted ? "✓" : idx + 1}
                  </div>
                  <div className="text-left md:text-center">
                    <p className={`text-xs font-bold ${
                      step.isActive ? 'text-slate-200' : 'text-slate-500'
                    }`}>{step.name}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Agreement Draft Preview */}
          <div className="bg-slate-950/60 border border-slate-900 rounded-2xl p-6 shadow-xl flex flex-col gap-4">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-555">SECTION 2 — Agreement Draft Preview</h2>
              <p className="text-xs text-slate-400 mt-1">
                Please review the full agreement layout and text below before executing.
              </p>
            </div>
            
            <div className="bg-white border border-slate-200 rounded-xl p-8 h-[550px] overflow-y-auto font-sans text-xs leading-relaxed text-slate-800 select-text selection:bg-blue-500/10 shadow-2xl relative">
              {/* Letterhead Logo Header */}
              {contract?.letterhead_url ? (
                <div className="flex flex-col items-center mb-2">
                  <img 
                    src={contract.letterhead_url} 
                    alt="Letterhead Logo" 
                    className="max-h-16 max-w-[240px] object-contain" 
                  />
                  <p className="text-[9px] text-slate-400 font-mono mt-2">
                    Date Generated: {new Date(contract.created_at || Date.now()).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                  </p>
                </div>
              ) : (
                <div className="text-center mb-2 flex flex-col gap-1">
                  <div className="font-extrabold text-[12px] text-[#031635] tracking-wide uppercase">
                    LEXDOCX ENTERPRISE LEGAL ARCHITECTURE
                  </div>
                  <div className="italic text-[9px] text-[#bd8a12] font-semibold">
                    FIRM LETTERHEAD & LEGAL PRECEDE
                  </div>
                  <div className="text-[8px] text-slate-500">
                    Date Generated: {new Date(contract?.created_at || Date.now()).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                  </div>
                </div>
              )}
              
              {/* Divider line */}
              <div className="border-b border-2 border-[#bd8a12] mb-6 mx-auto w-full"></div>

              {/* Title */}
              <div className="text-center font-bold text-[13px] uppercase text-[#031635] tracking-wider mb-6">
                {contract?.title || "UNRESOLVED DRAFT TITLE"}
              </div>

              {(() => {
                const text = contract?.draft_text || "No draft text available.";
                const cleanText = text.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
                                      .replace(/on\w+="[^"]*"/g, '')
                                      .replace(/javascript:/gi, '');
                if (cleanText.includes("<p>") || cleanText.includes("<div>") || cleanText.includes("<br>")) {
                  return (
                    <div 
                      className="flex flex-col gap-4 font-serif text-[11px] leading-relaxed text-slate-800"
                      dangerouslySetInnerHTML={{ __html: cleanText }}
                    />
                  );
                } else {
                  return (
                    <div className="flex flex-col gap-4 font-serif text-[11px] leading-relaxed text-slate-800 whitespace-pre-wrap">
                      {text.split("\n").map((line: string, index: number) => {
                        const lineStr = line.trim();
                        if (!lineStr) return null;
                        const isHeader = lineStr.startsWith("SECTION") || lineStr.startsWith("ARTICLE") || (lineStr.length < 60 && lineStr.endsWith(":"));
                        return (
                          <p key={index} className={isHeader ? "font-bold text-[#031635] text-[11px] mt-2 font-sans" : "indent-4"}>
                            {lineStr}
                          </p>
                        );
                      })}
                    </div>
                  );
                }
              })()}

              {/* Signature block */}
              <div className="mt-12 pt-6 border-t border-slate-200">
                <p className="font-bold text-[10px] text-slate-800 mb-4 font-sans">
                  IN WITNESS WHEREOF, the parties hereto have executed this Agreement:
                </p>
                <div className="grid grid-cols-2 gap-8 text-[9px] text-slate-700 font-sans">
                  <div>
                    <p className="font-bold text-slate-800">PARTY A (LexDocx Firm Representative):</p>
                    {contract?.status === "Executed" ? (
                      <div className="mt-4 text-xs font-bold text-green-600 border border-green-600/30 bg-green-50 p-2 rounded max-w-xs text-center uppercase tracking-wide">
                        ✓ Digitally Signed By Firm
                      </div>
                    ) : (
                      <p className="mt-6 border-b border-slate-300 pb-1 italic text-slate-400">Signature: __________________________</p>
                    )}
                    <p className="mt-2 font-medium">Name: Marcus Thorne</p>
                    <p className="mt-1 border-b border-slate-300 pb-1 italic text-slate-400">Date: ____________________</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-800">PARTY B (Counterparty / Client):</p>
                    {contract?.status === "Executed" || signed ? (
                      <div className="mt-4 text-xs font-bold text-blue-600 border border-blue-600/30 bg-blue-50 p-2 rounded max-w-xs text-center uppercase tracking-wide">
                        ✓ Signed Electronically
                      </div>
                    ) : (
                      <p className="mt-6 border-b border-slate-300 pb-1 italic text-slate-400">Signature: __________________________</p>
                    )}
                    <p className="mt-2 font-medium">Name: {contract?.counterparty_name || "[Counterparty Name]"}</p>
                    <p className="mt-1 border-b border-slate-300 pb-1 italic text-slate-400">Date: ____________________</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Suggest Changes form */}
          {contract?.status === "Dispatched_For_Esign" && !suggested && (
            <div className="bg-slate-950/60 border border-slate-900 rounded-2xl p-6 shadow-xl flex flex-col gap-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-550">SECTION 3 — Suggest Revisions</h2>
              <p className="text-xs text-slate-400">
                If you would like to request changes to any terms in the draft above, please enter them below. Your assigned attorney will be notified immediately to review and revise.
              </p>
              <textarea
                value={suggestChangesText}
                onChange={(e) => setSuggestChangesText(e.target.value)}
                placeholder="Example: Please revise Section 2 to specify Net 60 payment terms instead of Net 30..."
                rows={4}
                className="w-full bg-[#0d131f] border border-slate-800 rounded-xl p-3.5 text-xs text-slate-205 focus:outline-none focus:border-blue-500 transition placeholder-slate-600"
              />
              <button
                onClick={handleSuggestChanges}
                disabled={submittingChanges || !suggestChangesText.trim()}
                className="bg-blue-600/20 hover:bg-blue-600/40 border border-blue-900/50 hover:border-blue-700 text-blue-400 font-semibold text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 self-start transition disabled:opacity-50"
              >
                {submittingChanges ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    Submitting...
                  </>
                ) : (
                  "Submit Revisions"
                )}
              </button>
            </div>
          )}

          {/* Ledger Table */}
          <div className="bg-slate-950/60 border border-slate-900 rounded-2xl p-6 shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-550">SECTION 4 — Trust Account Ledger (Read-Only)</h2>
              <span className="flex items-center gap-1 text-[10px] text-slate-400 bg-slate-900 px-2 py-0.5 rounded">
                <CreditCard size={10} /> Escrow Protected
              </span>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-900 text-slate-400">
                    <th className="py-3 px-2 font-semibold">Date</th>
                    <th className="py-3 px-2 font-semibold">Description</th>
                    <th className="py-3 px-2 font-semibold text-right">Credit</th>
                    <th className="py-3 px-2 font-semibold text-right">Debit</th>
                    <th className="py-3 px-2 font-semibold text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.length > 0 ? (
                    ledger.map((item, idx) => (
                      <tr key={idx} className="border-b border-slate-950 text-slate-300 hover:bg-slate-900/10">
                        <td className="py-3 px-2">{item.date}</td>
                        <td className="py-3 px-2">{item.description}</td>
                        <td className="py-3 px-2 text-right text-green-400">{item.credit > 0 ? `$${item.credit.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : "-"}</td>
                        <td className="py-3 px-2 text-right text-red-400">{item.debit > 0 ? `$${item.debit.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : "-"}</td>
                        <td className="py-3 px-2 text-right font-semibold text-slate-200">${item.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-550">No ledger transactions mapped to this matter.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {contract?.status === "Executed" && (
              <a 
                href={`/api/clm/contracts/${contractId}/download?token=${token}`}
                className="mt-6 w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition shadow-lg shadow-blue-500/20"
                target="_blank"
                rel="noreferrer"
              >
                <Download size={16} />
                Download Executed Agreement
              </a>
            )}
          </div>

        </div>

        {/* RIGHT COLUMN: Execution signing canvas */}
        <div className="bg-slate-950/60 border border-slate-900 rounded-2xl p-6 shadow-xl flex flex-col gap-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-550">SECTION 5 — Signature Canvas</h2>

          {contract?.status === "Reviewed" ? (
            <div className="bg-blue-950/20 border border-blue-900/60 text-blue-300 p-6 rounded-xl text-center flex flex-col items-center justify-center gap-4 py-16">
              <Clock size={48} className="text-blue-400 animate-pulse mx-auto" />
              <div>
                <h3 className="font-bold text-lg mb-1 text-slate-100">Suggestions Under Review</h3>
                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                  You requested revisions to this agreement. The attorney has been notified and is currently reviewing your suggestions.
                </p>
                <div className="bg-[#0b0f19]/60 border border-slate-800 p-3.5 rounded-lg text-left text-xs font-mono text-slate-300 whitespace-pre-wrap">
                  <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider block mb-1">Your Suggestions:</span>
                  {contract?.suggested_changes || suggested}
                </div>
              </div>
            </div>
          ) : signed ? (
            <div className="bg-green-950/20 border border-green-800 text-green-300 p-6 rounded-xl text-center flex flex-col items-center justify-center gap-4 py-16">
              <CheckCircle2 size={48} className="text-green-400" />
              <div>
                <h3 className="font-bold text-lg mb-1">Execution Complete</h3>
                <p className="text-xs text-green-400 leading-relaxed">
                  Agreement executed. A fully countersigned copy and signature audit record will be emailed to you shortly.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Summary info */}
              <div className="bg-slate-900/40 p-4 rounded-xl border border-slate-900 text-xs flex flex-col gap-2.5">
                <div>
                  <p className="text-slate-500">Agreement Title</p>
                  <p className="font-bold text-slate-300">{contract?.title}</p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-slate-500">Governing Law</p>
                    <p className="font-semibold text-slate-300">{contract?.governing_law || "Not Specified"}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Contract Value</p>
                    <p className="font-semibold text-slate-300">{contract?.contract_value ? `$${contract.contract_value.toLocaleString()}` : "Not Specified"}</p>
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div>
                <div className="flex border-b border-slate-900 mb-4">
                  <button 
                    onClick={() => setActiveTab('draw')}
                    className={`flex-1 pb-3 text-xs font-bold uppercase tracking-wider transition border-b-2 ${
                      activeTab === 'draw' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-505 hover:text-slate-300'
                    }`}
                  >
                    Draw Signature
                  </button>
                  <button 
                    onClick={() => setActiveTab('type')}
                    className={`flex-1 pb-3 text-xs font-bold uppercase tracking-wider transition border-b-2 ${
                      activeTab === 'type' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-505 hover:text-slate-300'
                    }`}
                  >
                    Type Signature
                  </button>
                </div>

                {activeTab === 'draw' ? (
                  <div className="flex flex-col gap-2">
                    <canvas 
                      ref={canvasRef}
                      width={320}
                      height={150}
                      onMouseDown={startDrawing}
                      onMouseMove={draw}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                      onTouchStart={handleTouchStart}
                      onTouchMove={handleTouchMove}
                      onTouchEnd={stopDrawing}
                      className="bg-slate-950 border border-slate-800 rounded-xl cursor-crosshair w-full"
                    />
                    <button 
                      onClick={clearCanvas}
                      className="text-right text-xs text-slate-500 hover:text-slate-300 transition uppercase tracking-wider font-semibold self-end"
                    >
                      Clear
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] uppercase font-bold text-slate-500">Type Your Full Name</label>
                      <input 
                        type="text" 
                        value={typedName}
                        onChange={(e) => setTypedName(e.target.value)}
                        placeholder="John Doe"
                        className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition w-full"
                      />
                    </div>
                    {typedName && (
                      <div className="bg-slate-950 border border-slate-900 p-5 rounded-xl text-center select-none">
                        <span className={`${dancingScript.className} text-3xl text-sky-400`}>
                          {typedName}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Consent check */}
              <div className="flex items-start gap-2.5 mt-4">
                <input 
                  type="checkbox" 
                  id="consent"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 cursor-pointer accent-blue-650 rounded bg-slate-900 border border-slate-850"
                />
                <label htmlFor="consent" className="text-[11px] leading-relaxed text-slate-400 cursor-pointer select-none">
                  I agree to execute this agreement electronically and acknowledge that my digital signature carries the same legal weight as a handwritten ink signature.
                </label>
              </div>

              {/* Submit */}
              <button
                onClick={handleSignExecute}
                disabled={signing || !agreed || (activeTab === 'type' && !typedName)}
                className="mt-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:from-slate-800 disabled:to-slate-800 text-white font-bold py-3.5 px-6 rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-50 shadow-xl w-full"
              >
                {signing ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Executing Agreement...
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    Sign & Execute
                  </>
                )}
              </button>
            </>
          )}

        </div>

      </div>

      {/* Subtle footer */}
      <div className="max-w-6xl mx-auto w-full text-center text-[10px] text-slate-600 border-t border-slate-900 pt-8 mt-12">
        Powered by LEXDOCX SecurSign™ Cryptographic E-Signature Network. All signature timestamps and client IP bindings are recorded onto secure tamper-evident audit logs.
      </div>

    </div>
  );
}
