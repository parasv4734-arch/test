import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import { 
  Upload, FileText, AlertTriangle, CheckCircle, RefreshCw, 
  ChevronDown, ChevronUp, Check, FileCheck, ShieldAlert
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function FirmReview() {
  const { id } = useParams(); // Contract ID
  const [contract, setContract] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiReview, setAiReview] = useState(null);
  const [expandedClauses, setExpandedClauses] = useState({});
  const [toast, setToast] = useState(null);
  const [error, setError] = useState(null);

  // Fetch contract details
  const fetchContract = useCallback(async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/contracts/${id}`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) {
        throw new Error("Failed to fetch contract details.");
      }
      const data = await res.json();
      setContract(data);
    } catch (err) {
      console.error(err);
      setError(err.message);
    }
  }, [id]);

  // Check if AI review is already present
  const checkExistingReview = useCallback(async () => {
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
        }
      }
    } catch (err) {
      console.error("Error checking existing review:", err);
    }
  }, [id]);

  useEffect(() => {
    fetchContract();
    checkExistingReview();
  }, [fetchContract, checkExistingReview]);

  // Show Toast helper
  const showToast = (message) => {
    setToast(message);
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  // Poll review status
  const startPolling = () => {
    const interval = setInterval(async () => {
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
            clearInterval(interval);
            showToast("AI Redline analysis completed successfully.");
          }
        }
      } catch (err) {
        console.error("Polling error:", err);
        clearInterval(interval);
        setAnalyzing(false);
      }
    }, 3000);

    return () => clearInterval(interval);
  };

  // Drag and Drop implementation
  const onDrop = useCallback(async (acceptedFiles) => {
    if (acceptedFiles.length === 0) return;
    const file = acceptedFiles[0];
    
    setUploading(true);
    setUploadProgress(10);
    setError(null);

    const formData = new FormData();
    formData.append("file", file);

    const token = localStorage.getItem("lexdocx_token");

    // Simulate progress while uploading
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

    } catch (err) {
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

  // Toggle Accordion Item
  const toggleClause = (index) => {
    setExpandedClauses(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  // Swap in Fallback action
  const handleSwapFallback = async (clauseTitle, fallbackId) => {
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
      
      // Refresh review and contract details
      fetchContract();
      checkExistingReview();
    } catch (err) {
      alert(err.message);
    }
  };

  // Badge rendering helper
  const getRiskBadge = (risk) => {
    const r = (risk || "").toLowerCase();
    if (r === "high") {
      return <span className="bg-red-950 text-red-400 border border-red-800 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"><ShieldAlert size={14}/> High Risk</span>;
    } else if (r === "medium" || r === "amber") {
      return <span className="bg-amber-950 text-amber-400 border border-amber-800 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"><AlertTriangle size={14}/> Medium Risk</span>;
    }
    return <span className="bg-green-950 text-green-400 border border-green-800 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"><CheckCircle size={14}/> Low Risk</span>;
  };

  // Accordion Header Border color helper
  const getClauseHeaderClass = (risk) => {
    const r = (risk || "").toLowerCase();
    if (r === "high") return "border border-red-600 bg-red-950/20";
    if (r === "medium" || r === "amber") return "border border-amber-500 bg-amber-950/20";
    return "border border-green-600 bg-green-950/20";
  };

  return (
    <div className="min-height-screen bg-[#070b13] text-[#e2e8f0] p-6 md:p-10 font-sans relative">
      
      {/* Toast Alert */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-green-900 border border-green-600 text-green-200 px-6 py-4 rounded-xl shadow-2xl flex items-center gap-3 animate-bounce">
          <CheckCircle className="text-green-400" />
          <span className="font-semibold text-sm">{toast}</span>
        </div>
      )}

      {/* Header Bar */}
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-800 pb-6 mb-8">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-400 mb-1">
            <Link to="/firm" className="hover:text-white transition">Firm Dashboard</Link>
            <span>/</span>
            <span className="text-slate-200">AI Playbook Review</span>
          </div>
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight">
            {contract ? contract.title : "Loading Contract..."}
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Contract ID: <span className="font-mono text-slate-300">{id}</span>
          </p>
        </div>
        {contract && (
          <div className="flex items-center gap-3 bg-slate-900/60 border border-slate-800 p-4 rounded-xl">
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-widest">Client / Counterparty</p>
              <p className="font-bold text-slate-100">{contract.counterparty_name}</p>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="max-w-7xl mx-auto bg-red-950/40 border border-red-900 text-red-300 p-4 rounded-xl mb-6 flex items-center gap-3">
          <AlertTriangle />
          <span>{error}</span>
        </div>
      )}

      {/* Main Split Screen */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        
        {/* LEFT PANE - Upload & File Zone */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 md:p-8 backdrop-blur-xl flex flex-col gap-6 h-full">
          <div>
            <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2 mb-2">
              <Upload className="text-blue-400" />
              Counterparty Redline Upload
            </h2>
            <p className="text-slate-400 text-sm">
              Upload the marked-up contract draft provided by the counterparty (.pdf or .docx only). Gemini AI will parse the document and compare it against the standard Clause Library.
            </p>
          </div>

          {/* Drag & Drop zone */}
          {!uploading && !analyzing && (
            <div 
              {...getRootProps()} 
              className={`border-2 border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                isDragActive 
                  ? 'border-blue-500 bg-blue-950/20 text-blue-200' 
                  : 'border-slate-700 hover:border-slate-500 hover:bg-slate-800/20 text-slate-400'
              }`}
            >
              <input {...getInputProps()} />
              <div className="bg-slate-800 p-4 rounded-full mb-4">
                <FileText size={32} className="text-blue-400" />
              </div>
              <p className="font-medium text-slate-200">
                {isDragActive ? "Drop the file here" : "Drag & drop file here, or click to browse"}
              </p>
              <p className="text-xs text-slate-500 mt-2">
                Supports DOCX and PDF (Max 10MB)
              </p>
            </div>
          )}

          {/* Progress / Analyzing Loader */}
          {(uploading || analyzing) && (
            <div className="bg-slate-950/60 border border-slate-800/60 rounded-xl p-8 flex flex-col items-center text-center">
              {uploading ? (
                <div className="w-full">
                  <Upload size={36} className="text-blue-400 animate-bounce mx-auto mb-4" />
                  <p className="font-medium text-slate-200 mb-2">Uploading Counterparty Draft...</p>
                  <div className="w-full bg-slate-800 rounded-full h-2">
                    <div 
                      className="bg-gradient-to-r from-blue-500 to-indigo-500 h-2 rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    ></div>
                  </div>
                  <p className="text-xs text-slate-500 mt-2">{uploadProgress}% uploaded</p>
                </div>
              ) : (
                <div>
                  <RefreshCw size={36} className="text-indigo-400 animate-spin mx-auto mb-4" />
                  <p className="font-medium text-slate-200 mb-2">Analysis in progress...</p>
                  <p className="text-sm text-slate-400 max-w-sm">
                    Gemini Legal AI is reviewing the contract text, flagging business risks, and aligning compliance rules. This may take up to 15 seconds.
                  </p>
                </div>
              )}
            </div>
          )}

          {contract && (contract.document_path || contract.pdf_path) && (
            <div className="bg-slate-950/40 border border-slate-800/60 rounded-xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="bg-blue-950 p-2 rounded text-blue-400">
                  <FileCheck size={20} />
                </div>
                <div>
                  <p className="text-xs text-slate-400">Active Working Document</p>
                  <p className="text-sm font-semibold text-slate-300 truncate max-w-xs">
                    {contract.pdf_path ? "Final_Executed_Contract.pdf" : "Working_Draft.docx"}
                  </p>
                </div>
              </div>
              <a 
                href={`${API_BASE}/contracts/${id}/download?token=${localStorage.getItem("lexdocx_token")}`}
                className="text-xs font-semibold text-blue-400 hover:text-blue-300 underline transition"
                target="_blank"
                rel="noreferrer"
              >
                Download File
              </a>
            </div>
          )}
        </div>

        {/* RIGHT PANE - AI Review Playbook */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 md:p-8 backdrop-blur-xl flex flex-col gap-6 min-h-[500px]">
          <div>
            <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2 mb-2">
              <CheckCircle className="text-indigo-400" />
              AI Review Playbook
            </h2>
            <p className="text-slate-400 text-sm">
              Review highlighted risk deviations and instantly replace standard language with pre-approved lawyer-approved fallback clauses.
            </p>
          </div>

          {!aiReview && !analyzing && (
            <div className="flex flex-col items-center justify-center text-center py-20 bg-slate-950/20 border border-slate-850 rounded-xl">
              <AlertTriangle size={32} className="text-slate-600 mb-3" />
              <p className="text-slate-400 text-sm max-w-xs">
                No playbook review findings found. Please upload a counterparty draft to run the AI redline analysis.
              </p>
            </div>
          )}

          {aiReview && (
            <div className="flex flex-col gap-5">
              
              {/* Summary Bar */}
              <div className="bg-slate-950/60 border border-slate-800 p-5 rounded-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shadow-xl">
                <div>
                  <p className="text-xs text-slate-500 uppercase tracking-widest">Overall Playbook Risk Status</p>
                  <p className="text-sm text-slate-300 font-semibold mt-1">
                    {aiReview.summary || "Summary review successfully generated."}
                  </p>
                </div>
                <div>
                  {getRiskBadge(aiReview.overall_risk)}
                </div>
              </div>

              {/* Accordion List */}
              <div className="flex flex-col gap-3">
                <p className="text-xs uppercase text-slate-400 tracking-wider font-semibold">
                  Flagged Clause Deviations ({aiReview.flagged_clauses ? aiReview.flagged_clauses.length : 0})
                </p>

                <div className="flex flex-col gap-3 max-h-[500px] overflow-y-auto pr-1">
                  {aiReview.flagged_clauses && aiReview.flagged_clauses.length > 0 ? (
                    aiReview.flagged_clauses.map((clause, idx) => {
                      const isExpanded = !!expandedClauses[idx];
                      return (
                        <div 
                          key={idx} 
                          className={`rounded-xl overflow-hidden transition-all duration-200 ${getClauseHeaderClass(clause.risk_level)}`}
                        >
                          {/* Header */}
                          <div 
                            className="p-4 flex items-center justify-between cursor-pointer select-none hover:bg-slate-800/10 transition"
                            onClick={() => toggleClause(idx)}
                          >
                            <div className="flex items-center gap-3">
                              <span className="font-semibold text-slate-200 text-sm">
                                {clause.clause_title}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              {getRiskBadge(clause.risk_level)}
                              {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </div>
                          </div>

                          {/* Body */}
                          {isExpanded && (
                            <div className="p-4 bg-slate-950/80 border-t border-slate-800 flex flex-col gap-4">
                              
                              {/* Counterparty text */}
                              <div>
                                <label className="text-xs font-semibold text-slate-400 block mb-1">
                                  Counterparty Draft Language (Deviated)
                                </label>
                                <textarea 
                                  readOnly 
                                  className="w-full text-xs font-mono bg-slate-900 border border-slate-800 text-slate-300 p-3 rounded-lg focus:outline-none focus:ring-0" 
                                  rows={4}
                                  value={clause.counterparty_text || ""}
                                />
                              </div>

                              {/* Deviation Summary */}
                              <div>
                                <label className="text-xs font-semibold text-slate-400 block mb-0.5">
                                  Deviation Summary
                                </label>
                                <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/30 p-3 rounded-lg border border-slate-900">
                                  {clause.deviation_summary}
                                </p>
                              </div>

                              {/* Recommended Fallback */}
                              {clause.recommended_fallback_text && (
                                <div className="bg-green-950/20 border border-green-800/60 p-4 rounded-lg flex flex-col gap-3">
                                  <div>
                                    <span className="bg-green-900/80 text-green-300 px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider">
                                      Recommended Fallback Replacement
                                    </span>
                                    <p className="text-xs text-green-200 mt-2 font-mono leading-relaxed">
                                      {clause.recommended_fallback_text}
                                    </p>
                                  </div>
                                  
                                  {/* Swap Button */}
                                  <button
                                    onClick={() => handleSwapFallback(clause.clause_title, clause.recommended_fallback_id)}
                                    className="bg-green-600 hover:bg-green-500 text-white font-semibold text-xs py-2 px-4 rounded-md flex items-center justify-center gap-1.5 self-start transition shadow-lg shadow-green-900/20"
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
                    <div className="text-center py-10 bg-slate-950/10 border border-slate-850 rounded-xl text-slate-500 text-xs">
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
  );
}
