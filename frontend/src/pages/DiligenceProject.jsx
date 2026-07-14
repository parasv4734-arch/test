import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import { convertToMarkdown } from '../services/fileConverter';
import { 
  Upload, FileText, AlertTriangle, CheckCircle, RefreshCw, 
  ChevronDown, ChevronUp, Check, FileCheck, ShieldAlert, 
  Loader2, Mail, X, Send, Inbox, ArrowLeft
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function DiligenceProject() {
  const { projectId } = useParams();
  const [project, setProject] = useState(null);
  const [loadingProject, setLoadingProject] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  // Upload state
  const [uploadingFiles, setUploadingFiles] = useState({}); // filename -> progress

  // Selected document risk details
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [selectedDocDetails, setSelectedDocDetails] = useState(null);
  const [loadingDocDetails, setLoadingDocDetails] = useState(false);

  // Accordion open state
  const [sectionsExpanded, setSectionsExpanded] = useState({
    Critical: true,
    Medium: true,
    Informational: false
  });
  const [expandedRisks, setExpandedRisks] = useState({});

  // Share/Forward Modal State
  const [isForwardModalOpen, setIsForwardModalOpen] = useState(false);
  const [forwardRiskItem, setForwardRiskItem] = useState(null);
  const [recipientEmails, setRecipientEmails] = useState('');
  const [attorneyNote, setAttorneyNote] = useState('');
  const [forwarding, setForwarding] = useState(false);
  const [forwardError, setForwardError] = useState('');

  // Keep track of active intervals to avoid duplicates
  const pollingIntervals = useRef({});

  // Show Toast helper
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // Fetch Project Details on Mount
  const fetchProjectDetails = useCallback(async (showLoader = true) => {
    if (showLoader) setLoadingProject(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to load project details.");
      const data = await res.json();
      setProject(data);
    } catch (err) {
      setError(err.message);
    } finally {
      if (showLoader) setLoadingProject(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchProjectDetails();
    return () => {
      // Clean up all intervals on unmount
      Object.values(pollingIntervals.current).forEach(clearInterval);
    };
  }, [fetchProjectDetails]);

  // Fetch Risk Details of a completed document
  const fetchDocRisks = async (docId, showLoader = true) => {
    if (showLoader) setLoadingDocDetails(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/documents/${docId}`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to load document risk analysis.");
      const data = await res.json();
      setSelectedDocDetails(data);
      setSelectedDocId(docId);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (showLoader) setLoadingDocDetails(false);
    }
  };

  // Polling loop for active documents (Pending, Chunking, Analyzing)
  const setupDocumentPolling = useCallback((doc) => {
    if (pollingIntervals.current[doc.id]) return;

    pollingIntervals.current[doc.id] = setInterval(async () => {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/diligence/documents/${doc.id}/status`, {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });
        if (res.ok) {
          const data = await res.json(); // { status, chunks_processed, total_chunks, critical_flag_count }
          
          // Update document list state
          setProject(prev => {
            if (!prev) return prev;
            const updatedDocs = prev.documents.map(d => {
              if (d.id === doc.id) {
                return {
                  ...d,
                  status: data.status,
                  chunks_processed: data.chunks_processed,
                  total_chunks: data.total_chunks,
                  critical_flag_count: data.critical_flag_count
                };
              }
              return d;
            });
            return { ...prev, documents: updatedDocs };
          });

          // Check for terminal state
          if (data.status === 'Complete' || data.status === 'Failed') {
            clearInterval(pollingIntervals.current[doc.id]);
            delete pollingIntervals.current[doc.id];
            
            // Reload the project details to get files complete data
            fetchProjectDetails(false);

            if (data.status === 'Complete') {
              showToast(`Document "${doc.filename}" risk analysis complete.`);
              // If no document is selected, auto-select this newly completed one
              if (!selectedDocId) {
                fetchDocRisks(doc.id);
              } else if (selectedDocId === doc.id) {
                fetchDocRisks(doc.id, false);
              }
            } else {
              showToast(`Document "${doc.filename}" risk analysis failed.`, 'error');
            }
          }
        }
      } catch (err) {
        console.error("Polling error for doc:", doc.id, err);
      }
    }, 3000);
  }, [fetchProjectDetails, selectedDocId]);

  // Monitor document list to start/stop polling loops
  useEffect(() => {
    if (!project || !project.documents) return;
    project.documents.forEach(doc => {
      const status = doc.status.value || doc.status;
      if (['Pending', 'Chunking', 'Analyzing'].includes(status)) {
        setupDocumentPolling(doc);
      }
    });
  }, [project, setupDocumentPolling]);

  // Dropzone File Drop Handler
  const onDrop = useCallback(async (acceptedFiles) => {
    if (acceptedFiles.length === 0) return;
    const token = localStorage.getItem("lexdocx_token");

    for (const file of acceptedFiles) {
      // 1. Show "Converting..." status on the file item card while this runs
      setUploadingFiles(prev => ({
        ...prev,
        [file.name]: { progress: 20, status: "Converting..." }
      }));

      try {
        const markdown = await convertToMarkdown(file);

        // 2. Convert result to a Blob → new File([blob], filename+".md", {type: "text/markdown"})
        const blob = new Blob([markdown], { type: "text/markdown" });
        const mdFile = new File([blob], file.name + ".md", { type: "text/markdown" });

        // 3. Update status to "Uploading..."
        setUploadingFiles(prev => ({
          ...prev,
          [file.name]: { progress: 50, status: "Uploading..." }
        }));

        const formData = new FormData();
        formData.append("file", mdFile);

        const response = await fetch(`${API_BASE}/diligence/projects/${projectId}/documents/upload`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${token}`
          },
          body: formData
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.detail || "Upload failed");
        }

        const data = await response.json();

        // 4. Show "Analyzing..." once upload completes
        setUploadingFiles(prev => ({
          ...prev,
          [file.name]: { progress: 100, status: "Analyzing..." }
        }));

        // Remove from upload progress and refresh list
        setTimeout(() => {
          setUploadingFiles(prev => {
            const copy = { ...prev };
            delete copy[file.name];
            return copy;
          });
          fetchProjectDetails(false);
        }, 800);

      } catch (err) {
        setUploadingFiles(prev => {
          const copy = { ...prev };
          delete copy[file.name];
          return copy;
        });
        showToast(`Upload failed for ${file.name}: ${err.message}`, 'error');
      }
    }
  }, [projectId, fetchProjectDetails]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
    },
    multiple: true
  });

  // Grouping documents helper
  const getGroupedDocs = () => {
    const groups = { Pending: [], Analyzing: [], Complete: [], Failed: [] };
    if (!project || !project.documents) return groups;
    
    project.documents.forEach(doc => {
      const status = doc.status.value || doc.status;
      if (status === 'Pending') groups.Pending.push(doc);
      else if (status === 'Chunking' || status === 'Analyzing') groups.Analyzing.push(doc);
      else if (status === 'Complete') groups.Complete.push(doc);
      else if (status === 'Failed') groups.Failed.push(doc);
    });
    return groups;
  };

  // Toggle risk item expanded state
  const toggleRisk = (riskId) => {
    setExpandedRisks(prev => ({
      ...prev,
      [riskId]: !prev[riskId]
    }));
  };

  // Open Forwarding Modal
  const openForwardModal = (risk) => {
    setForwardRiskItem(risk);
    setRecipientEmails('');
    setAttorneyNote('');
    setForwardError('');
    setIsForwardModalOpen(true);
  };

  // Submit Forwarding
  const handleForwardRisk = async (e) => {
    e.preventDefault();
    setForwardError('');

    if (!recipientEmails.trim()) {
      setForwardError("Recipient email list is required.");
      return;
    }

    const emails = recipientEmails
      .split(',')
      .map(e => e.trim())
      .filter(e => e.length > 0);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmail = emails.find(email => !emailRegex.test(email));
    if (invalidEmail) {
      setForwardError(`"${invalidEmail}" is not a valid email address.`);
      return;
    }

    setForwarding(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/diligence/risks/${forwardRiskItem.id}/forward`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          recipient_emails: emails,
          note: attorneyNote
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to forward risk item.");
      }

      showToast("Risk item forwarded successfully.");
      setIsForwardModalOpen(false);
    } catch (err) {
      setForwardError(err.message);
    } finally {
      setForwarding(false);
    }
  };

  // Category display helper
  const getCategoryLabel = (cat) => {
    const labels = {
      ChangeOfControl: "Change Of Control",
      OnerousIndemnities: "Onerous Indemnities",
      RestrictiveCovenants: "Restrictive Covenants",
      NonCompete: "Non-Compete",
      RegulatoryEncumbrance: "Regulatory Encumbrance",
      Other: "Other"
    };
    return labels[cat] || cat;
  };

  // Score Ring color helper
  const getScoreRingClass = (score) => {
    if (score === null || score === undefined) return "border-slate-800 text-slate-500 bg-slate-900/40";
    if (score >= 0 && score <= 3.9) return "border-green-500 text-green-400 bg-green-950/20";
    if (score >= 4 && score <= 6.9) return "border-amber-500 text-amber-400 bg-amber-950/20";
    return "border-red-500 text-red-400 bg-red-950/20";
  };

  const groupedDocs = getGroupedDocs();

  return (
    <div className="min-h-screen bg-[#070b13] text-[#e2e8f0] p-6 md:p-10 font-sans">
      
      {/* Toast Alert overlay */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] border p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-pulse ${
          toast.type === 'success' 
            ? 'bg-green-950/90 border-green-700 text-green-200' 
            : 'bg-red-950/90 border-red-700 text-red-200'
        }`}>
          {toast.type === 'success' ? (
            <CheckCircle className="text-green-400" size={18} />
          ) : (
            <AlertTriangle className="text-red-400" size={18} />
          )}
          <span className="font-semibold text-xs">{toast.message}</span>
        </div>
      )}

      {/* Header Breadcrumbs */}
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-800 pb-6 mb-8">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
            <Link to="/due-diligence" className="hover:text-white transition flex items-center gap-1">
              <ArrowLeft size={12} />
              Diligence Projects
            </Link>
            <span>/</span>
            <span className="text-slate-350 truncate max-w-xs">{project ? project.title : 'Loading Project...'}</span>
          </div>
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight">
            {project ? project.title : 'Loading Project...'}
          </h1>
          <p className="text-slate-450 text-xs mt-1">
            Linked Case Matter ID: <span className="font-mono text-slate-300">{project ? project.matter_id : '...'}</span>
          </p>
        </div>
      </div>

      {error && (
        <div className="max-w-7xl mx-auto bg-red-950/40 border border-red-900 text-red-300 p-4 rounded-xl mb-6 flex items-center gap-3">
          <AlertTriangle className="text-red-400 font-bold shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loadingProject ? (
        <div className="flex justify-center items-center py-36">
          <Loader2 className="text-blue-500 animate-spin" size={44} />
        </div>
      ) : (
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* LEFT PANEL — Document Queue (35% width -> col-span-4) */}
          <div className="lg:col-span-4 bg-slate-900/20 border border-slate-850 rounded-2xl p-5 backdrop-blur-xl flex flex-col gap-6">
            
            {/* Upload Zone */}
            <div>
              <h2 className="text-sm font-bold text-slate-200 flex items-center gap-1.5 mb-2 uppercase tracking-wider">
                <Upload className="text-blue-400" size={16} />
                Document Uploader
              </h2>
              <div 
                {...getRootProps()} 
                className={`border border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                  isDragActive 
                    ? 'border-blue-500 bg-blue-950/20 text-blue-200' 
                    : 'border-slate-800 hover:border-slate-700 hover:bg-slate-800/10 text-slate-400'
                }`}
              >
                <input {...getInputProps()} />
                <FileText size={24} className="text-slate-600 mb-2" />
                <p className="font-bold text-xs text-slate-350">
                  {isDragActive ? "Drop files here..." : "Drag & drop files, or browse"}
                </p>
                <p className="text-[10px] text-slate-500 mt-1">PDF or DOCX documents up to 50MB</p>
              </div>
            </div>

            {/* Active Uploads list */}
            {Object.keys(uploadingFiles).length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Uploading</h3>
                {Object.entries(uploadingFiles).map(([filename, fileState]) => {
                  const progressVal = fileState.progress || 0;
                  const statusText = fileState.status || `${progressVal}%`;
                  return (
                    <div key={filename} className="bg-slate-950/40 border border-slate-900 p-3 rounded-lg flex flex-col gap-1.5">
                      <div className="flex justify-between items-center text-[10px] font-semibold text-slate-400">
                        <span className="truncate pr-4">{filename}</span>
                        <span className="text-blue-400 shrink-0 font-bold">{statusText}</span>
                      </div>
                      <div className="w-full bg-slate-900 rounded-full h-1.5 overflow-hidden">
                        <div className="bg-blue-600 h-1.5 rounded-full transition-all duration-150" style={{ width: `${progressVal}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Document Queue List */}
            <div className="flex flex-col gap-4">
              <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider">Document Queue</h2>
              
              {project.documents && project.documents.length > 0 ? (
                <div className="flex flex-col gap-4">
                  {/* Map status groups */}
                  {['Pending', 'Analyzing', 'Complete', 'Failed'].map(group => {
                    const docs = groupedDocs[group];
                    if (docs.length === 0) return null;
                    
                    return (
                      <div key={group} className="flex flex-col gap-2">
                        <div className="flex items-center justify-between border-b border-slate-850 pb-1.5">
                          <span className={`text-[10px] uppercase font-bold tracking-wider ${
                            group === 'Complete' ? 'text-green-400' :
                            group === 'Analyzing' ? 'text-amber-400 animate-pulse' :
                            group === 'Failed' ? 'text-red-400' : 'text-slate-450'
                          }`}>
                            {group} ({docs.length})
                          </span>
                        </div>

                        <div className="flex flex-col gap-2">
                          {docs.map(doc => {
                            const isSelected = selectedDocId === doc.id;
                            const status = doc.status.value || doc.status;
                            return (
                              <div
                                key={doc.id}
                                onClick={() => status === 'Complete' && fetchDocRisks(doc.id)}
                                className={`border p-3 rounded-xl transition flex flex-col gap-1.5 relative ${
                                  status !== 'Complete' ? 'cursor-not-allowed border-slate-900 bg-slate-950/20' :
                                  isSelected ? 'border-blue-500 bg-blue-950/10' : 'border-slate-850 hover:border-slate-700 bg-slate-900/10 cursor-pointer'
                                }`}
                              >
                                <div className="flex justify-between items-start gap-2">
                                  <span className={`text-xs font-bold truncate ${isSelected ? 'text-blue-400' : 'text-slate-200'}`}>
                                    {doc.filename}
                                  </span>
                                  {status === 'Complete' && doc.aggregate_risk_score !== null && (
                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      doc.aggregate_risk_score >= 7 ? 'bg-red-950/40 text-red-400 border border-red-900/30' :
                                      doc.aggregate_risk_score >= 4 ? 'bg-amber-950/40 text-amber-400 border border-amber-900/30' :
                                      'bg-green-950/40 text-green-400 border border-green-900/30'
                                    }`}>
                                      Risk: {doc.aggregate_risk_score.toFixed(1)}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center justify-between text-[10px] text-slate-500">
                                  <span>{(doc.file_size_kb / 1024).toFixed(2)} MB</span>
                                  
                                  {/* Status indicators */}
                                  {status === 'Pending' && (
                                    <span className="text-slate-450 font-semibold">Pending</span>
                                  )}
                                  {status === 'Chunking' && (
                                    <span className="flex items-center gap-1 text-amber-500 font-semibold">
                                      <Loader2 size={10} className="animate-spin" />
                                      Chunking...
                                    </span>
                                  )}
                                  {status === 'Analyzing' && (
                                    <span className="flex items-center gap-1 text-amber-500 font-semibold animate-pulse">
                                      <Loader2 size={10} className="animate-spin" />
                                      Analyzing ({doc.chunks_processed || 0}/{doc.total_chunks || 0} chunks)
                                    </span>
                                  )}
                                  {status === 'Complete' && (
                                    <span className="text-green-400 font-semibold">Complete</span>
                                  )}

                                  {/* Error Tooltip */}
                                  {group === 'Failed' && (
                                    <div className="relative group/tooltip flex items-center gap-1 text-red-400 cursor-help font-semibold">
                                      <AlertTriangle size={10} />
                                      Failed
                                      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-slate-950 border border-red-900/80 text-red-200 p-2.5 rounded-lg w-52 opacity-0 pointer-events-none group-hover/tooltip:opacity-100 transition-opacity z-50 text-xs shadow-xl leading-relaxed">
                                        {doc.error_message || "Unknown analysis pipeline error."}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="border border-slate-850 rounded-xl py-10 text-center flex flex-col items-center justify-center bg-slate-950/20">
                  <Inbox className="text-slate-700 mb-2" size={24} />
                  <p className="text-xs text-slate-500">No documents uploaded. Drop files above.</p>
                </div>
              )}
            </div>

          </div>

          {/* RIGHT PANEL — Risk Analysis View (65% width -> col-span-8) */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            
            {loadingDocDetails ? (
              <div className="bg-slate-900/20 border border-slate-850 rounded-2xl p-24 text-center flex justify-center items-center">
                <Loader2 className="text-blue-500 animate-spin" size={36} />
              </div>
            ) : selectedDocDetails ? (
              <div className="flex flex-col gap-6 animate-fade-in">
                
                {/* Document details header */}
                <div className="bg-slate-900/40 border border-slate-850 p-5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                      <FileCheck className="text-blue-400" size={20} />
                      {selectedDocDetails.document.filename}
                    </h2>
                    <p className="text-slate-450 text-xs mt-1">
                      Analysis completed at {new Date(selectedDocDetails.document.processing_completed_at).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400">Overall Document Risk:</span>
                    <div className={`w-11 h-11 rounded-full border-2 flex items-center justify-center font-bold text-sm shrink-0 ${getScoreRingClass(selectedDocDetails.document.aggregate_risk_score)}`}>
                      {selectedDocDetails.document.aggregate_risk_score !== null ? selectedDocDetails.document.aggregate_risk_score.toFixed(1) : 'N/A'}
                    </div>
                  </div>
                </div>

                {/* SUMMARY STATS BAR */}
                <div className="grid grid-cols-3 gap-4 bg-slate-900/20 border border-slate-850 p-4 rounded-xl">
                  
                  <div className="flex flex-col items-center justify-center border-r border-slate-850/60 p-2">
                    <span className="text-[10px] uppercase font-bold text-slate-450 tracking-wider">Critical Flags</span>
                    <span className="text-2xl font-black text-red-500 mt-1">
                      {selectedDocDetails.risks.Critical ? selectedDocDetails.risks.Critical.length : 0}
                    </span>
                  </div>

                  <div className="flex flex-col items-center justify-center border-r border-slate-850/60 p-2">
                    <span className="text-[10px] uppercase font-bold text-slate-450 tracking-wider">Medium Flags</span>
                    <span className="text-2xl font-black text-amber-500 mt-1">
                      {selectedDocDetails.risks.Medium ? selectedDocDetails.risks.Medium.length : 0}
                    </span>
                  </div>

                  <div className="flex flex-col items-center justify-center p-2">
                    <span className="text-[10px] uppercase font-bold text-slate-450 tracking-wider">Informational</span>
                    <span className="text-2xl font-black text-blue-500 mt-1">
                      {selectedDocDetails.risks.Informational ? selectedDocDetails.risks.Informational.length : 0}
                    </span>
                  </div>

                </div>

                {/* RED-FLAG TRACKER (RISK ACCORDIONS) */}
                <div className="flex flex-col gap-4">
                  {['Critical', 'Medium', 'Informational'].map(severity => {
                    const risks = selectedDocDetails.risks[severity] || [];
                    const isSectionOpen = sectionsExpanded[severity];
                    
                    if (risks.length === 0) return null;

                    // Section styling based on severity
                    const headerBgClass = 
                      severity === 'Critical' ? 'bg-red-700/90 hover:bg-red-700 text-white' :
                      severity === 'Medium' ? 'bg-amber-600/90 hover:bg-amber-600 text-white' :
                      'bg-blue-600/90 hover:bg-blue-600 text-white';

                    const icon = 
                      severity === 'Critical' ? '🚨' :
                      severity === 'Medium' ? '⚠' :
                      'ℹ';

                    return (
                      <div key={severity} className="flex flex-col gap-2">
                        {/* Section Header */}
                        <div 
                          onClick={() => setSectionsExpanded(prev => ({ ...prev, [severity]: !prev[severity] }))}
                          className={`px-4 py-3 rounded-xl flex justify-between items-center cursor-pointer font-bold text-sm transition-all duration-150 ${headerBgClass}`}
                        >
                          <span className="flex items-center gap-2">
                            <span>{icon}</span>
                            {severity} Risk Flags ({risks.length})
                          </span>
                          {isSectionOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </div>

                        {/* Collapsible risk list */}
                        {isSectionOpen && (
                          <div className="flex flex-col gap-3 pl-1">
                            {risks.map(risk => {
                              const isRiskExpanded = !!expandedRisks[risk.id];
                              
                              return (
                                <div 
                                  key={risk.id}
                                  className="border border-slate-850 rounded-xl overflow-hidden bg-slate-950/20"
                                >
                                  {/* Accordion trigger line */}
                                  <div 
                                    onClick={() => toggleRisk(risk.id)}
                                    className="p-4 cursor-pointer hover:bg-slate-900/20 transition flex items-center justify-between gap-4"
                                  >
                                    <div className="flex flex-wrap items-center gap-3 min-w-0">
                                      <span className="bg-slate-900 border border-slate-800 text-slate-350 text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wider shrink-0">
                                        {getCategoryLabel(risk.category)}
                                      </span>
                                      <span className="text-xs font-semibold text-slate-200 truncate">
                                        {risk.title}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-3 shrink-0 text-slate-500 text-xs font-semibold">
                                      <span>Page {risk.page_number || 'N/A'}</span>
                                      {isRiskExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                    </div>
                                  </div>

                                  {/* Accordion body details */}
                                  {isRiskExpanded && (
                                    <div className="border-t border-slate-900 bg-slate-950/40 p-4 flex flex-col gap-4">
                                      {/* Extracted Clause */}
                                      <div className="flex flex-col gap-1.5">
                                        <span className="text-[10px] font-bold text-slate-450 uppercase tracking-wider">Extracted Clause Verbatim</span>
                                        <blockquote className="bg-slate-950/70 border-l-4 border-slate-700 p-4 rounded-r-lg font-mono text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                                          {risk.extracted_text}
                                        </blockquote>
                                      </div>

                                      {/* Statutory Reference */}
                                      {risk.statutory_reference && (
                                        <p className="text-xs text-slate-400 italic font-semibold">
                                          Statutory Reference: <span className="text-slate-300 font-sans">{risk.statutory_reference}</span>
                                        </p>
                                      )}

                                      {/* AI Recommendation */}
                                      <div className="flex flex-col gap-1.5">
                                        <span className="text-[10px] font-bold text-green-450 uppercase tracking-wider">AI Attorney recommendation</span>
                                        <div className="bg-green-950/20 border border-green-900/40 p-4 rounded-xl text-xs text-green-300 leading-relaxed">
                                          {risk.ai_recommendation}
                                        </div>
                                      </div>

                                      {/* Forward Action Button */}
                                      <div className="flex justify-end pt-2 border-t border-slate-900/60">
                                        <button
                                          onClick={() => openForwardModal(risk)}
                                          className="border border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-200 hover:text-white font-bold py-2 px-4 rounded-lg transition text-xs flex items-center gap-1.5"
                                        >
                                          <Mail size={12} />
                                          Forward Risk
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

              </div>
            ) : (
              <div className="border border-slate-850 rounded-2xl py-36 text-center flex flex-col items-center justify-center bg-slate-900/10">
                <ShieldAlert className="text-slate-700 mb-4" size={48} />
                <h3 className="text-lg font-bold text-slate-350">No Document Selected</h3>
                <p className="text-slate-550 text-sm max-w-sm mt-2">
                  Select a completed document from the queue on the left to review parsed AI risk analysis.
                </p>
              </div>
            )}

          </div>

        </div>
      )}

      {/* SHARE / FORWARD RISK MODAL */}
      {isForwardModalOpen && forwardRiskItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-950 border border-slate-850 rounded-2xl w-full max-w-md p-6 relative shadow-2xl">
            
            <button 
              onClick={() => setIsForwardModalOpen(false)}
              className="absolute top-4 right-4 p-1 text-slate-500 hover:text-slate-300 transition"
              disabled={forwarding}
            >
              <X size={18} />
            </button>

            <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2 mb-2">
              <Mail className="text-blue-500" size={20} />
              Forward Risk Clause
            </h2>
            <p className="text-slate-450 text-xs mb-6">
              Dispatch the verbatim clause and recommendation via email for review.
            </p>

            {forwardError && (
              <div className="bg-red-950/40 border border-red-900 text-red-300 p-3 rounded-lg text-xs mb-4 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{forwardError}</span>
              </div>
            )}

            <form onSubmit={handleForwardRisk} className="flex flex-col gap-4">
              
              {/* Recipient Emails */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Recipient Email Addresses <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={recipientEmails}
                  onChange={(e) => setRecipientEmails(e.target.value)}
                  placeholder="e.g. partner@firm.com, client@domain.com"
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition"
                  required
                  disabled={forwarding}
                />
                <span className="text-[10px] text-slate-550 leading-normal">
                  Separate multiple email addresses with commas.
                </span>
              </div>

              {/* Note */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Attorney Consultation Note
                </label>
                <textarea
                  value={attorneyNote}
                  onChange={(e) => setAttorneyNote(e.target.value)}
                  placeholder="Provide context or queries regarding this clause..."
                  rows={4}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition resize-none"
                  disabled={forwarding}
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex justify-end gap-3 border-t border-slate-850 pt-4 mt-4">
                <button
                  type="button"
                  onClick={() => setIsForwardModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-200 transition bg-transparent border-none"
                  disabled={forwarding}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={forwarding}
                  className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center gap-1.5 shadow-lg shadow-blue-900/30"
                >
                  {forwarding && <Loader2 size={12} className="animate-spin" />}
                  Forward Clause
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
