"use client";

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useDropzone } from 'react-dropzone';
import { useAuthStore } from '@/lib/store/authStore';
import { 
  Upload, FileText, AlertTriangle, CheckCircle, RefreshCw, 
  ChevronDown, ChevronUp, Check, FileCheck, ShieldAlert, Loader2
} from 'lucide-react';
import { useUIStore } from "@/lib/store/uiStore";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";

const API_BASE = "/api/clm";

export default function FirmReview() {
  const params = useParams();
  const id = params?.id as string;
  const { token } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize, initialized } = useUIStore();
  
  const [contract, setContract] = useState<any>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiReview, setAiReview] = useState<any>(null);
  const [expandedClauses, setExpandedClauses] = useState<any>({});
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingStep, setLoadingStep] = useState("Analyzing contract text...");
  const pollingRef = useRef<any>(null);

  const isCollapsed = initialized ? sidebarCollapsed : false;

  useEffect(() => {
    initialize();
  }, [initialize]);


  const fetchContract = useCallback(async () => {
    if (!id) return;
    try {
      const token = localStorage.getItem("lexdocx_token");
      // Use Next.js API route which reads directly from SQLite
      const res = await fetch(`/api/clm/contracts/${id}`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) {
        throw new Error("Failed to fetch contract details.");
      }
      const data = await res.json();
      setContract(data);
    } catch (err: any) {
      console.error(err);
      setError(err.message);
    }
  }, [id]);

  const checkExistingReview = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/contracts/${id}/ai-review`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });

      if (res.ok) {
        const data = await res.json();
        if (data.status === "completed") {
          setAiReview(data);
          setAnalyzing(false);
        } else if (data.status === "pending") {
          setAnalyzing(true);
          startPolling();
        } else if (data.status === "idle") {
          setAnalyzing(false);
        }
      }
    } catch (err: any) {
      console.warn("AI Review connection warning:", err);
      setError("AI playbook review engine is offline. Please make sure the backend uvicorn server is running on port 8000.");
      setAnalyzing(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) {
      fetchContract();
      checkExistingReview();
    }
    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [id, fetchContract, checkExistingReview]);

  useEffect(() => {
    let interval: any;
    if (analyzing) {
      const steps = [
        "Initializing RAG vector database guidelines...",
        "Analyzing contract text with Llama-3.3-70b-versatile...",
        "Supervising review findings...",
        "Resolving review discrepancies...",
        "Refinement loop in progress...",
        "Finalizing redline analysis report..."
      ];
      let idx = 0;
      setLoadingStep(steps[0]);
      interval = setInterval(() => {
        idx = (idx + 1) % steps.length;
        setLoadingStep(steps[idx]);
      }, 3000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [analyzing]);


  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  const startPolling = () => {
    if (pollingRef.current) clearInterval(pollingRef.current);

    pollingRef.current = setInterval(async () => {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/contracts/${id}/ai-review`, {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.status === "completed") {
            setAiReview(data);
            setAnalyzing(false);
            if (pollingRef.current) {
              clearInterval(pollingRef.current);
              pollingRef.current = null;
            }
            showToast("AI Redline analysis completed successfully.");
          } else if (data.status === "idle") {
            setAnalyzing(false);
            if (pollingRef.current) {
              clearInterval(pollingRef.current);
              pollingRef.current = null;
            }
            setError("AI Redline analysis failed to produce findings. Please try again.");
          }
        }
      } catch (err) {
        console.warn("AI Review polling connection warning:", err);
        if (pollingRef.current) {
          clearInterval(pollingRef.current);
          pollingRef.current = null;
        }
        setAnalyzing(false);
        setError("AI Playbook review connection interrupted. Backend server offline.");
      }
    }, 3000);
  };

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    const file = acceptedFiles[0];
    
    setUploading(true);
    setUploadProgress(10);
    setError(null);

    const formData = new FormData();
    formData.append("file", file);

    const token = localStorage.getItem("lexdocx_token");

    const progressInterval = setInterval(() => {
      setUploadProgress(prev => {
        if (prev >= 90) {
          clearInterval(progressInterval);
          return 90;
        }
        return prev + 15;
      });
    }, 200);

    try {
      const response = await fetch(`${API_BASE}/contracts/${id}/analyze-draft`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`
        },
        body: formData
      });

      clearInterval(progressInterval);
      setUploadProgress(100);

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "Upload failed");
      }

      setTimeout(() => {
        setUploading(false);
        setAnalyzing(true);
        startPolling();
      }, 500);

    } catch (err: any) {
      clearInterval(progressInterval);
      setUploading(false);
      setError(err.message);
    }
  }, [id]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
    },
    multiple: false
  });

  const toggleClause = (index: number) => {
    setExpandedClauses((prev: any) => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const handleSwapFallback = async (clauseTitle: string, fallbackId: string) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const response = await fetch(`${API_BASE}/contracts/${id}/apply-fallback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          clause_title: clauseTitle,
          fallback_id: fallbackId
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "Failed to swap clause");
      }

      showToast("Clause updated. Draft regenerated.");
      fetchContract();
      checkExistingReview();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleReviewCurrentDraft = async () => {
    setAnalyzing(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/contracts/${id}/review-current`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to trigger current draft review.");
      }
      showToast("AI review of current draft initiated.");
      startPolling();
    } catch (err: any) {
      setAnalyzing(false);
      setError(err.message);
    }
  };

  const getRiskBadge = (risk: string) => {
    const r = (risk || "").toLowerCase();
    if (r === "high") {
      return (
        <span className="bg-error-container text-on-error-container border border-error/20 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0">
          <ShieldAlert size={12} className="text-error animate-pulse" /> High Risk
        </span>
      );
    } else if (r === "medium" || r === "amber") {
      return (
        <span className="bg-amber-50 text-amber-700 border border-amber-200 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0">
          <AlertTriangle size={12} className="text-amber-600" /> Medium Risk
        </span>
      );
    }
    return (
      <span className="bg-green-50 text-green-700 border border-green-200 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0">
        <CheckCircle size={12} className="text-green-600" /> Low Risk
      </span>
    );
  };

  const getClauseHeaderClass = (risk: string) => {
    const r = (risk || "").toLowerCase();
    if (r === "high") return "border border-error-container/60 bg-error-container/10";
    if (r === "medium" || r === "amber") return "border border-amber-200/60 bg-amber-50/40";
    return "border border-green-200/60 bg-green-50/40";
  };

  if (!initialized || !token) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center text-primary">
        <Loader2 size={40} className="text-primary animate-spin mb-4" />
        <p className="font-semibold text-sm">Loading AI Review Environment...</p>
      </div>
    );
  }

  return (
    <>
      <header className={`fixed top-0 right-0 h-16 bg-surface border-b border-outline-variant flex justify-between items-center px-gutter z-40 shadow-sm transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">AI Playbook Review</h2>
        </div>
        <div className="flex items-center gap-md">
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      <main className={`mt-16 min-h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar flex flex-col bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        <div className="p-gutter flex flex-col gap-md">
          
          {toast && (
            <div className="fixed bottom-6 right-6 z-50 bg-green-600 border border-green-500 text-white px-6 py-4 rounded-xl shadow-2xl flex items-center gap-3 animate-bounce">
              <CheckCircle size={18} className="text-white" />
              <span className="font-bold text-sm">{toast}</span>
            </div>
          )}

          {/* Breadcrumbs and Page title */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-outline-variant pb-6">
            <div>
              <div className="flex items-center gap-2 text-xs text-on-surface-variant mb-1">
                <Link href="/firm/contracts" className="hover:text-primary transition no-underline text-on-surface-variant font-semibold">Contracts CLM</Link>
                <span className="text-outline-variant">/</span>
                <span className="text-on-surface font-semibold">AI Playbook Review</span>
              </div>
              <h1 className="text-3xl font-extrabold text-primary tracking-tight">
                {contract ? contract.title : "Loading Contract..."}
              </h1>
              <p className="text-on-surface-variant text-xs mt-1">
                Contract ID: <span className="font-mono text-on-surface-variant/80">{id}</span>
              </p>
            </div>
            {contract && (
              <div className="flex items-center gap-3 bg-surface border border-outline-variant p-4 rounded-xl shadow-sm">
                <div>
                  <p className="text-[10px] text-on-surface-variant uppercase tracking-widest font-bold">Client / Counterparty</p>
                  <p className="font-bold text-primary text-sm mt-0.5">{contract.counterparty_name}</p>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="bg-error-container text-on-error-container border border-error/20 p-4 rounded-xl flex items-center gap-3 shadow-sm">
              <AlertTriangle className="text-error" />
              <span className="font-medium text-xs">{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter items-start">
            
            {/* LEFT PANE - Upload Zone */}
            <div className="bg-surface border border-outline-variant rounded-2xl p-6 md:p-8 hover:shadow-md transition flex flex-col gap-6 h-full">
              <div>
                <h2 className="text-xl font-bold text-primary flex items-center gap-2 mb-2">
                  <Upload className="text-primary" />
                  Counterparty Redline Upload
                </h2>
                <p className="text-on-surface-variant text-xs leading-relaxed">
                  Upload the marked-up contract draft provided by the counterparty (.pdf or .docx only). Gemini AI will parse the document and compare it against the standard Clause Library.
                </p>
              </div>

              {!uploading && !analyzing && (
                <div 
                  {...getRootProps()} 
                  className={`border-2 border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                    isDragActive 
                      ? 'border-primary bg-primary-container/10 text-primary' 
                      : 'border-outline-variant hover:border-primary/50 hover:bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  <input {...getInputProps()} />
                  <div className="bg-surface-container-high p-4 rounded-full mb-4">
                    <FileText size={32} className="text-primary" />
                  </div>
                  <p className="font-bold text-on-surface text-sm">
                    {isDragActive ? "Drop the file here" : "Drag & drop file here, or click to browse"}
                  </p>
                  <p className="text-[10px] text-on-surface-variant/80 mt-2 font-semibold">
                    Supports DOCX and PDF (Max 10MB)
                  </p>
                </div>
              )}

              {(uploading || analyzing) && (
                <div className="bg-surface border border-outline-variant rounded-xl p-8 flex flex-col items-center text-center shadow-sm transition-all duration-350">
                  {uploading ? (
                    <div className="w-full">
                      <Upload size={36} className="text-primary animate-bounce mx-auto mb-4" />
                      <p className="font-bold text-on-surface text-sm mb-2">Uploading Counterparty Draft...</p>
                      <div className="w-full bg-surface-container-high rounded-full h-2">
                        <div 
                          className="bg-primary h-2 rounded-full transition-all duration-300"
                          style={{ width: `${uploadProgress}%` }}
                        ></div>
                      </div>
                      <p className="text-[10px] text-on-surface-variant mt-2 font-mono">{uploadProgress}% uploaded</p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center">
                      <div className="relative flex items-center justify-center mb-6">
                        <div className="absolute inset-0 w-12 h-12 rounded-full border-2 border-primary/20 animate-ping"></div>
                        <RefreshCw size={36} className="text-primary animate-spin relative z-10" />
                      </div>
                      <p className="font-bold text-primary text-lg mb-2 tracking-tight">AI Multi-Agent Review</p>
                      <p className="font-semibold text-primary text-sm mb-3 animate-pulse">{loadingStep}</p>
                      <p className="text-xs text-on-surface-variant max-w-sm leading-relaxed">
                        Our dual-agent Llama-3.3-70b vector system is matching clauses against the standard playbook, identifying business exposures, and resolving conflicts. This takes about 15-30 seconds.
                      </p>
                    </div>
                  )}
                </div>
              )}


              {contract && (contract.document_path || contract.pdf_path) && (
                <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex items-center justify-between shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="bg-primary-container text-on-primary-container p-2 rounded">
                      <FileCheck size={20} />
                    </div>
                    <div>
                      <p className="text-[10px] text-on-surface-variant uppercase font-bold">Active Working Document</p>
                      <p className="text-xs font-bold text-on-surface truncate max-w-xs mt-0.5">
                        {contract.pdf_path ? "Final_Executed_Contract.pdf" : "Working_Draft.docx"}
                      </p>
                    </div>
                  </div>
                  <a 
                    href={`/api/clm/contracts/${id}/download?token=${token}`}
                    className="text-xs font-bold text-primary hover:text-primary/80 underline transition"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Download File
                  </a>
                </div>
              )}
            </div>

            {/* RIGHT PANE - AI Review Playbook */}
            <div className="bg-surface border border-outline-variant rounded-2xl p-6 md:p-8 hover:shadow-md transition flex flex-col gap-6 min-h-[500px]">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h2 className="text-xl font-bold text-primary flex items-center gap-2 mb-2">
                    <CheckCircle className="text-primary" />
                    AI Review Playbook
                  </h2>
                  <p className="text-on-surface-variant text-xs leading-relaxed">
                    Review highlighted risk deviations and instantly replace standard language with pre-approved lawyer-approved fallback clauses.
                  </p>
                </div>
                {aiReview && (
                  <a
                    href={`${API_BASE}/contracts/${id}/review-report?token=${localStorage.getItem("lexdocx_token")}`}
                    className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-outline-variant px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition duration-200 shadow-sm whitespace-nowrap self-start sm:self-center"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <FileText size={14} className="text-primary" />
                    <span>Download PDF Report</span>
                  </a>
                )}
              </div>

              {!aiReview && !analyzing && (
                <div className="flex flex-col items-center justify-center text-center py-16 px-6 bg-surface-container-low/50 border border-outline-variant rounded-xl">
                  <AlertTriangle size={32} className="text-on-surface-variant/60 mb-3" />
                  <p className="text-on-surface-variant text-xs max-w-xs mb-5 font-medium leading-relaxed">
                    No playbook review findings found. You can run the AI review on the current draft or upload a counterparty draft to analyze.
                  </p>
                  <button
                    onClick={handleReviewCurrentDraft}
                    className="bg-primary hover:bg-primary-container hover:text-on-primary-container text-on-primary font-bold text-xs py-3 px-6 rounded-xl flex items-center gap-2 transition duration-250 shadow-sm border-none cursor-pointer"
                  >
                    <RefreshCw size={14} className="animate-pulse" />
                    <span>Run AI Review on Current Draft</span>
                  </button>
                </div>
              )}

              {aiReview && (
                <div className="flex flex-col gap-5">
                  
                  <div className="bg-surface-container-low border border-outline-variant p-5 rounded-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shadow-sm">
                    <div className="flex-1">
                      <p className="text-[10px] text-on-surface-variant uppercase tracking-widest font-bold">Overall Playbook Risk Status</p>
                      <p className="text-xs text-on-surface font-semibold mt-1 leading-relaxed">
                        {aiReview.summary || "Summary review successfully generated."}
                      </p>
                    </div>
                    <div>
                      {getRiskBadge(aiReview.overall_risk)}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <p className="text-xs uppercase text-on-surface-variant tracking-wider font-bold">
                      Flagged Clause Deviations ({aiReview.flagged_clauses ? aiReview.flagged_clauses.length : 0})
                    </p>

                    <div className="flex flex-col gap-3 max-h-[500px] overflow-y-auto pr-1">
                      {aiReview.flagged_clauses && aiReview.flagged_clauses.length > 0 ? (
                        aiReview.flagged_clauses.map((clause: any, idx: number) => {
                          const isExpanded = !!expandedClauses[idx];
                          return (
                            <div 
                              key={idx} 
                              className={`rounded-xl overflow-hidden transition-all duration-200 ${getClauseHeaderClass(clause.risk_level)}`}
                            >
                              <div 
                                className="p-4 flex items-center justify-between cursor-pointer select-none hover:bg-black/5 transition"
                                onClick={() => toggleClause(idx)}
                              >
                                <div className="flex items-center gap-3">
                                  <span className="font-bold text-on-surface text-sm">
                                    {clause.clause_title}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3">
                                  {getRiskBadge(clause.risk_level)}
                                  {isExpanded ? <ChevronUp size={16} className="text-on-surface-variant" /> : <ChevronDown size={16} className="text-on-surface-variant" />}
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="p-4 bg-surface border-t border-outline-variant/60 flex flex-col gap-4">
                                  <div>
                                    <label className="text-[10px] uppercase font-bold text-on-surface-variant block mb-1">
                                      Counterparty Draft Language (Deviated)
                                    </label>
                                    <textarea 
                                      readOnly 
                                      className="w-full text-xs font-mono bg-surface-container-low border border-outline-variant text-on-surface p-3 rounded-lg focus:outline-none focus:ring-0" 
                                      rows={4}
                                      value={clause.counterparty_text || ""}
                                    />
                                  </div>

                                  <div>
                                    <label className="text-[10px] uppercase font-bold text-on-surface-variant block mb-1">
                                      Deviation Summary
                                    </label>
                                    <p className="text-xs text-on-surface leading-relaxed bg-surface-container-low p-3 rounded-lg border border-outline-variant/50">
                                      {clause.deviation_summary}
                                    </p>
                                  </div>

                                  {clause.recommended_fallback_text && (
                                    <div className="bg-green-50/70 border border-green-200 p-4 rounded-lg flex flex-col gap-3">
                                      <div>
                                        <span className="bg-green-600 text-white px-2 py-0.5 rounded text-[9px] uppercase font-bold tracking-wider">
                                          Recommended Fallback Replacement
                                        </span>
                                        <p className="text-xs text-green-800 mt-2 font-mono leading-relaxed bg-white/60 p-2.5 rounded border border-green-100">
                                          {clause.recommended_fallback_text}
                                        </p>
                                      </div>
                                      
                                      <button
                                        onClick={() => handleSwapFallback(clause.clause_title, clause.recommended_fallback_id)}
                                        className="bg-green-600 hover:bg-green-700 text-white font-bold text-xs py-2 px-4 rounded-lg flex items-center justify-center gap-1.5 self-start transition duration-200 border-none cursor-pointer shadow-sm hover:shadow-[0_4px_12px_rgba(22,163,74,0.15)] active:scale-95"
                                      >
                                        <Check size={14} />
                                        Swap in Fallback
                                      </button>
                                    </div>
                                  )}

                                </div>
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <div className="text-center py-10 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface-variant/70 text-xs font-semibold">
                          No matching deviations found in Counterparty document. Standard library is compliant.
                        </div>
                      )}
                    </div>
                  </div>

                </div>
              )}
            </div>

          </div>
        </div>
      </main>
    </>
  );
}
