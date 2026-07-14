"use client";

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { useDropzone } from 'react-dropzone';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { useToast } from '@/components/Toast';
import HeaderStopwatch from "@/components/HeaderStopwatch";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
// @ts-ignore
import { diff_match_patch } from 'diff-match-patch';
import { 
  Upload, FileText, AlertTriangle, CheckCircle, RefreshCw, 
  ChevronDown, ChevronUp, Check, FileCheck, ShieldAlert, 
  Loader2, Mail, X, Send, Inbox, ArrowLeft, Plus,
  Layers, GitCompare, Landmark, CheckSquare, FileDown, User, Calendar, MessageSquare, Trash2
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

interface UploadingFilesMap {
  [key: string]: number;
}

function DiligenceProject() {
  const router = useRouter();
  const params = useParams();
  const projectId = params?.projectId as string;

  const { token, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const { showToast: showGlobalToast } = useToast();

  const [project, setProject] = useState<any>(null);
  const [loadingProject, setLoadingProject] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  // Active Tab
  const [activeTab, setActiveTab] = useState<'risks' | 'compare' | 'matching' | 'reconcile' | 'checklist' | 'report'>('risks');

  // Upload state
  const [uploadingFiles, setUploadingFiles] = useState<UploadingFilesMap>({}); // filename -> progress

  // Selected document risk details
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [selectedDocDetails, setSelectedDocDetails] = useState<any>(null);
  const [loadingDocDetails, setLoadingDocDetails] = useState(false);

  // Accordion open state
  const [sectionsExpanded, setSectionsExpanded] = useState<any>({
    Critical: true,
    Medium: true,
    Informational: false
  });
  const [expandedRisks, setExpandedRisks] = useState<any>({});

  // Share/Forward Modal State
  const [isForwardModalOpen, setIsForwardModalOpen] = useState(false);
  const [forwardRiskItem, setForwardRiskItem] = useState<any>(null);
  const [recipientEmails, setRecipientEmails] = useState('');
  const [attorneyNote, setAttorneyNote] = useState('');
  const [forwarding, setForwarding] = useState(false);
  const [forwardError, setForwardError] = useState('');

  // Comment thread states
  const [riskComments, setRiskComments] = useState<any>({}); // riskId -> commentList
  const [newCommentBody, setNewCommentBody] = useState<any>({}); // riskId -> text

  // Clause Comparison states
  const [comparisons, setComparisons] = useState<any[]>([]);
  const [docA, setDocA] = useState('');
  const [docB, setDocB] = useState('');
  const [clauseTitle, setClauseTitle] = useState('Indemnification');
  const [comparing, setComparing] = useState(false);

  // Report Matching states
  const [reportMatches, setReportMatches] = useState<any[]>([]);
  const [matchSource, setMatchSource] = useState('');
  const [matchTarget, setMatchTarget] = useState('');
  const [matching, setMatching] = useState(false);

  // Reconciliation states
  const [reconciliation, setReconciliation] = useState<any>(null);
  const [loadingReconcile, setLoadingReconcile] = useState(false);
  const [reconcilingDocType, setReconcilingDocType] = useState<'invoice' | 'statement' | null>(null);

  // Checklist states
  const [checklist, setChecklist] = useState<any[]>([]);
  const [loadingChecklist, setLoadingChecklist] = useState(false);
  const [showAddChecklistForm, setShowAddChecklistForm] = useState(false);
  const [newChecklistLabel, setNewChecklistLabel] = useState('');
  const [newChecklistCategory, setNewChecklistCategory] = useState('Corporate');
  const [newChecklistAssignee, setNewChecklistAssignee] = useState('');
  const [newChecklistDueDate, setNewChecklistDueDate] = useState('');
  const [newChecklistNotes, setNewChecklistNotes] = useState('');

  // Report states
  const [latestReport, setLatestReport] = useState<any>(null);
  const [reportType, setReportType] = useState('Full');
  const [generatingReport, setGeneratingReport] = useState(false);
  const [clientEmails, setClientEmails] = useState('');
  const [dispatching, setDispatching] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  // Keep track of active intervals to avoid duplicates
  const pollingIntervals = useRef<any>({});

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  // Show Toast wrapper
  const showToast = (message: string, type: "success" | "error" = "success") => {
    showGlobalToast(message, type === "success" ? "check_circle" : "error", type);
  };

  // Auth Guard
  useEffect(() => {
    if (authInitialized && !token) {
      router.push("/login");
    }
  }, [authInitialized, token, router]);

  // Fetch Project Details
  const fetchProjectDetails = useCallback(async (showLoader = true) => {
    if (!projectId || !token) return;
    if (showLoader) setLoadingProject(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to load project details.");
      const data = await res.json();
      setProject(data);
    } catch (err: any) {
      setError(`Failed to connect to the backend server. Please verify the API is running at ${API_BASE}. (${err.message})`);
    } finally {
      if (showLoader) setLoadingProject(false);
    }
  }, [projectId, token]);

  useEffect(() => {
    if (token && projectId) {
      fetchProjectDetails();
    }
    return () => {
      // Clean up all intervals on unmount
      Object.values(pollingIntervals.current).forEach(clearInterval as any);
    };
  }, [projectId, token, fetchProjectDetails]);

  // Fetch Risk Details
  const fetchDocRisks = async (docId: string, showLoader = true) => {
    if (!token) return;
    if (showLoader) setLoadingDocDetails(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/documents/${docId}`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to load document risk analysis.");
      const data = await res.json();
      setSelectedDocDetails(data);
      setSelectedDocId(docId);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      if (showLoader) setLoadingDocDetails(false);
    }
  };

  // ─── EXTENSION FETCHERS & HANDLERS ───

  // 1. Inline Comments Threads
  const fetchRiskComments = async (riskId: string) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/diligence/risks/${riskId}/comments`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setRiskComments((prev: any) => ({ ...prev, [riskId]: data }));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleAddComment = async (riskId: string, parentCommentId: string | null = null) => {
    const body = newCommentBody[riskId] || "";
    if (!body.trim() || !token) return;

    try {
      const res = await fetch(`${API_BASE}/diligence/risks/${riskId}/comments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          body,
          parent_comment_id: parentCommentId
        })
      });
      if (res.ok) {
        setNewCommentBody((prev: any) => ({ ...prev, [riskId]: "" }));
        fetchRiskComments(riskId);
        showToast("Comment added.", "success");
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleResolveComment = async (riskId: string, commentId: string) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/diligence/comments/${commentId}/resolve`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        fetchRiskComments(riskId);
        showToast("Comment marked resolved.", "success");
      }
    } catch (e) {
      console.error(e);
    }
  };

  // 2. Clause Comparisons
  const fetchComparisons = async () => {
    if (!token || !projectId) return;
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/compare-clauses`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) setComparisons(await res.json());
    } catch (e) {
      console.error(e);
    }
  };

  const handleCompare = async () => {
    if (!docA || !docB || !clauseTitle) return;
    setComparing(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/compare-clauses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          document_a_id: docA,
          document_b_id: docB,
          clause_title: clauseTitle
        })
      });
      if (res.ok) {
        showToast("Comparison completed successfully.", "success");
        fetchComparisons();
      } else {
        const err = await res.json();
        showToast(err.detail || "Comparison failed", "error");
      }
    } catch (e: any) {
      showToast(e.message, "error");
    } finally {
      setComparing(false);
    }
  };

  // 3. Report Matching
  const fetchMatches = async () => {
    if (!token || !projectId) return;
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/match-reports`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) setReportMatches(await res.json());
    } catch (e) {
      console.error(e);
    }
  };

  const handleMatch = async () => {
    if (!matchSource || !matchTarget) return;
    setMatching(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/match-reports`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          source_document_id: matchSource,
          target_document_id: matchTarget
        })
      });
      if (res.ok) {
        showToast("Cross-matching analysis complete.", "success");
        fetchMatches();
      } else {
        const err = await res.json();
        showToast(err.detail || "Matching failed", "error");
      }
    } catch (e: any) {
      showToast(e.message, "error");
    } finally {
      setMatching(false);
    }
  };

  // 4. Financial Reconciliation
  const fetchReconciliation = async () => {
    if (!token || !projectId) return;
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/reconcile`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) setReconciliation(await res.json());
      else setReconciliation(null);
    } catch (e) {
      console.error(e);
    }
  };

  const handleReconcile = async () => {
    setLoadingReconcile(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/reconcile`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        showToast("Financial reconciliation report generated.", "success");
        fetchReconciliation();
      } else {
        const err = await res.json();
        showToast(err.detail || "Reconciliation failed", "error");
      }
    } catch (e: any) {
      showToast(e.message, "error");
    } finally {
      setLoadingReconcile(false);
    }
  };

  const uploadSpecialDoc = async (file: File, type: "invoice" | "statement") => {
    setReconcilingDocType(type);
    const formData = new FormData();
    formData.append("file", file);

    try {
      // 1. Upload file
      const docType = type === "invoice" ? "Invoice" : "BankStatement";
      const response = await fetch(`${API_BASE}/diligence/projects/${projectId}/documents/upload?document_type=${docType}`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` },
        body: formData
      });
      if (!response.ok) throw new Error("File upload failed");
      const uploadData = await response.json();
      const documentId = uploadData.document_id;

      // 2. Trigger Extraction
      const endpoint = type === "invoice" ? "extract-invoice" : "extract-bank-statement";
      const extractRes = await fetch(`${API_BASE}/diligence/projects/${projectId}/documents/${documentId}/${endpoint}`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (extractRes.ok) {
        showToast(`${type === "invoice" ? "Invoice" : "Bank statement"} details extracted successfully.`, "success");
        fetchProjectDetails(false);
        fetchReconciliation();
      } else {
        throw new Error("Data extraction failed");
      }
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setReconcilingDocType(null);
    }
  };

  // 5. Checklist Items
  const fetchChecklist = async () => {
    if (!token || !projectId) return;
    setLoadingChecklist(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/checklist`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) setChecklist(await res.json());
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingChecklist(false);
    }
  };

  const handleUpdateChecklist = async (itemId: string, updates: any) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/diligence/checklist/${itemId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(updates)
      });
      if (res.ok) {
        showToast("Checklist item updated.", "success");
        fetchChecklist();
      } else {
        const err = await res.json();
        showToast(err.detail || "Failed to update checklist item", "error");
      }
    } catch (e: any) {
      showToast(e.message, "error");
    }
  };

  const handleCreateChecklistItem = async (newItem: { category: string; item_label: string; assigned_to?: string; due_date?: string; notes?: string }) => {
    if (!token || !projectId) return;
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/checklist`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(newItem)
      });
      if (res.ok) {
        showToast("Checklist item created successfully.", "success");
        fetchChecklist();
        return true;
      } else {
        const err = await res.json();
        showToast(err.detail || "Failed to create checklist item", "error");
        return false;
      }
    } catch (e: any) {
      showToast(e.message, "error");
      return false;
    }
  };

  // 6. Reports Generation
  const fetchLatestReport = async () => {
    if (!token || !projectId) return;
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/report/latest`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) setLatestReport(await res.json());
      else setLatestReport(null);
    } catch (e) {
      console.error(e);
    }
  };

  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/report/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ report_type: reportType })
      });
      if (res.ok) {
        showToast("PDF Diligence Report generated successfully.", "success");
        fetchLatestReport();
      } else {
        const err = await res.json();
        showToast(err.detail || "Report generation failed", "error");
      }
    } catch (e: any) {
      showToast(e.message, "error");
    } finally {
      setGeneratingReport(false);
    }
  };

  // Tab change side-effect
  useEffect(() => {
    if (!token || !projectId) return;
    if (activeTab === 'compare') {
      fetchComparisons();
    } else if (activeTab === 'matching') {
      fetchMatches();
    } else if (activeTab === 'reconcile') {
      fetchReconciliation();
    } else if (activeTab === 'checklist') {
      fetchChecklist();
    } else if (activeTab === 'report') {
      fetchLatestReport();
    }
  }, [activeTab, projectId, token]);

  // Polling loop for active documents
  const setupDocumentPolling = useCallback((doc: any) => {
    if (pollingIntervals.current[doc.id] || !token) return;

    pollingIntervals.current[doc.id] = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/diligence/documents/${doc.id}/status`, {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });
        if (res.ok) {
          const data = await res.json(); // { status, chunks_processed, total_chunks, critical_flag_count }
          
          // Update document list state
          setProject((prev: any) => {
            if (!prev) return prev;
            const updatedDocs = prev.documents.map((d: any) => {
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
            
            // Reload the project details
            fetchProjectDetails(false);

            if (data.status === 'Complete') {
              showToast(`Document "${doc.filename}" risk analysis complete.`, 'success');
              // Auto-select completed document
              fetchDocRisks(doc.id);
            } else {
              showToast(`Document "${doc.filename}" risk analysis failed.`, 'error');
            }
          }
        }
      } catch (err) {
        console.error("Polling error for doc:", doc.id, err);
      }
    }, 3000);
  }, [fetchProjectDetails, token]);

  // Monitor document list to start/stop polling
  useEffect(() => {
    if (!project || !project.documents) return;
    project.documents.forEach((doc: any) => {
      const status = doc.status.value || doc.status;
      if (['Pending', 'Chunking', 'Analyzing'].includes(status)) {
        setupDocumentPolling(doc);
      }
    });
  }, [project, setupDocumentPolling]);

  // Dropzone File Drop Handler
  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0 || !token) return;

    for (const file of acceptedFiles) {
      setUploadingFiles(prev => ({ ...prev, [file.name]: 5 }));
      
      const progressInterval = setInterval(() => {
        setUploadingFiles(prev => {
          const current = prev[file.name] || 0;
          if (current >= 90) {
            clearInterval(progressInterval);
            return { ...prev, [file.name]: 90 };
          }
          return { ...prev, [file.name]: current + 15 };
        });
      }, 150);

      const formData = new FormData();
      formData.append("file", file);

      try {
        const response = await fetch(`${API_BASE}/diligence/projects/${projectId}/documents/upload`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${token}`
          },
          body: formData
        });

        clearInterval(progressInterval);
        setUploadingFiles(prev => ({ ...prev, [file.name]: 100 }));

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.detail || "Upload failed");
        }

        setTimeout(() => {
          setUploadingFiles(prev => {
            const copy = { ...prev };
            delete copy[file.name];
            return copy;
          });
          fetchProjectDetails(false);
        }, 500);

      } catch (err: any) {
        clearInterval(progressInterval);
        setUploadingFiles(prev => {
          const copy = { ...prev };
          delete copy[file.name];
          return copy;
        });
        showToast(`Upload failed for ${file.name}: ${err.message}`, 'error');
      }
    }
  }, [projectId, token, fetchProjectDetails]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
    },
    multiple: true
  });

  // Grouping agreements only for Risk Analysis Tab
  const getGroupedAgreements = () => {
    const groups: { [key: string]: any[] } = { Pending: [], Analyzing: [], Complete: [], Failed: [] };
    if (!project || !project.documents) return groups;
    
    project.documents.forEach((doc: any) => {
      if (doc.document_type && doc.document_type !== "Agreement") return;
      const status = doc.status.value || doc.status;
      if (status === 'Pending') groups.Pending.push(doc);
      else if (status === 'Chunking' || status === 'Analyzing') groups.Analyzing.push(doc);
      else if (status === 'Complete') groups.Complete.push(doc);
      else if (status === 'Failed') groups.Failed.push(doc);
    });
    return groups;
  };

  const toggleRisk = (riskId: string) => {
    setExpandedRisks((prev: any) => ({
      ...prev,
      [riskId]: !prev[riskId]
    }));
  };

  const handleDeleteDocument = async (docId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!token || !projectId) return;
    setDeletingDocId(docId);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}/documents/${docId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Failed to delete document.');
      }
      showToast('Document deleted successfully.', 'success');
      if (selectedDocId === docId) {
        setSelectedDocId(null);
        setSelectedDocDetails(null);
      }
      fetchProjectDetails(false);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setDeletingDocId(null);
    }
  };

  const openForwardModal = (risk: any) => {
    setForwardRiskItem(risk);
    setRecipientEmails('');
    setAttorneyNote('');
    setForwardError('');
    setIsForwardModalOpen(true);
  };

  const handleForwardRisk = async (e: React.FormEvent) => {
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

      showToast("Risk item forwarded successfully.", "success");
      setIsForwardModalOpen(false);
    } catch (err: any) {
      setForwardError(err.message);
    } finally {
      setForwarding(false);
    }
  };

  const getCategoryLabel = (cat: string) => {
    const labels: { [key: string]: string } = {
      ChangeOfControl: "Change Of Control",
      OnerousIndemnities: "Onerous Indemnities",
      RestrictiveCovenants: "Restrictive Covenants",
      NonCompete: "Non-Compete",
      RegulatoryEncumbrance: "Regulatory Encumbrance",
      Other: "Other"
    };
    return labels[cat] || cat;
  };

  const getScoreRingClass = (score: number | null | undefined) => {
    if (score === null || score === undefined) return "border-outline-variant text-on-surface-variant bg-surface-container-low";
    if (score >= 0 && score <= 3.9) return "border-green-500 text-green-600 bg-green-50";
    if (score >= 4 && score <= 6.9) return "border-amber-500 text-amber-600 bg-amber-50";
    return "border-error text-error bg-error-container/20";
  };

  const renderDiff = (textA: string, textB: string) => {
    if (!textA || !textB) return <p className="text-xs text-on-surface-variant italic">No text to diff</p>;
    try {
      const dmp = new diff_match_patch();
      const diffs = dmp.diff_main(textA, textB);
      dmp.diff_cleanupSemantic(diffs);
      
      return (
        <div className="flex flex-col gap-1">
          <span className="font-bold text-[10px] uppercase text-on-surface-variant block mb-1">Clause Visual Diff (Added/Removed)</span>
          <div className="bg-surface border border-outline-variant p-4 rounded-lg font-mono text-xs text-on-surface leading-relaxed whitespace-pre-wrap">
            {diffs.map(([op, text]: [number, string], index: number) => {
              if (op === -1) {
                return (
                  <span key={index} className="bg-red-105/40 text-red-800 line-through px-0.5 rounded">
                    {text}
                  </span>
                );
              } else if (op === 1) {
                return (
                  <span key={index} className="bg-green-105/40 text-green-800 font-bold px-0.5 rounded">
                    {text}
                  </span>
                );
              } else {
                return <span key={index}>{text}</span>;
              }
            })}
          </div>
        </div>
      );
    } catch (e) {
      console.error(e);
      return (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <span className="font-bold text-[10px] uppercase text-on-surface-variant block mb-1">Original Text</span>
            <div className="bg-surface border border-outline-variant p-3 rounded-lg font-mono text-xs whitespace-pre-wrap text-on-surface-variant">{textA}</div>
          </div>
          <div>
            <span className="font-bold text-[10px] uppercase text-on-surface-variant block mb-1">Comparison Text</span>
            <div className="bg-surface border border-outline-variant p-3 rounded-lg font-mono text-xs whitespace-pre-wrap text-on-surface">{textB}</div>
          </div>
        </div>
      );
    }
  };

  if (!authInitialized || !token) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center text-primary">
        <Loader2 size={40} className="text-primary animate-spin mb-4" />
        <p className="font-semibold">Loading Diligence Project...</p>
      </div>
    );
  }

  const groupedDocs = getGroupedAgreements();
  const completedDocs = (project?.documents || []).filter((d: any) => d.document_type === "Agreement" && (d.status.value || d.status) === "Complete");
  const invoices = (project?.documents || []).filter((d: any) => d.document_type === "Invoice");
  const statements = (project?.documents || []).filter((d: any) => d.document_type === "BankStatement");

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
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">Due Diligence Audit</h2>
        </div>
        <div className="flex items-center gap-md">
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      <main className={`mt-16 min-h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar flex flex-col bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        <div className="p-gutter flex flex-col gap-md">
          
          {/* Breadcrumbs & Title */}
          <div className="flex justify-between items-start">
            <div>
              <div className="flex items-center gap-2 text-xs text-on-surface-variant mb-2">
                <Link href="/due-diligence" className="hover:text-primary transition flex items-center gap-1 font-semibold text-decoration-none">
                  <ArrowLeft size={12} />
                  Diligence Projects
                </Link>
                <span>/</span>
                <span className="text-on-surface truncate max-w-xs">{project ? project.title : 'Loading...'}</span>
              </div>
              <h3 className="font-headline-md text-headline-md text-primary truncate max-w-xl">
                {project ? project.title : 'Loading Project Details...'}
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Linked Case Matter ID: <span className="font-mono text-on-surface font-semibold">{project ? project.matter_id : '...'}</span>
              </p>
            </div>
          </div>

          {error && (
            <div className="bg-error-container text-on-error-container border border-error/20 p-4 rounded-xl flex items-center gap-3 shadow-sm">
              <AlertTriangle size={18} className="text-error animate-pulse" />
              <span className="font-medium">{error}</span>
            </div>
          )}

          {/* TAB BAR NAVIGATION */}
          <div className="flex border-b border-outline-variant gap-4 mb-2 overflow-x-auto pb-1">
            {[
              { id: 'risks', label: 'Risk Analysis', icon: ShieldAlert },
              { id: 'compare', label: 'Clause Comparison', icon: GitCompare },
              { id: 'matching', label: 'Report Matching', icon: Layers },
              { id: 'reconcile', label: 'Reconciliation', icon: Landmark },
              { id: 'checklist', label: 'Checklist', icon: CheckSquare },
              { id: 'report', label: 'Diligence Report', icon: FileDown },
            ].map(t => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as any)}
                  className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeTab === t.id
                      ? 'border-primary text-primary bg-primary/[0.02]'
                      : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low/40'
                  }`}
                >
                  <Icon size={14} />
                  {t.label}
                </button>
              );
            })}
          </div>

          {loadingProject ? (
            <div className="flex justify-center items-center py-28 bg-surface border border-outline-variant rounded-2xl shadow-sm">
              <Loader2 size={40} className="text-primary animate-spin" />
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              
              {/* TAB 1: RISKS ANALYSIS & DOCUMENT QUEUE */}
              {activeTab === 'risks' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* LEFT PANEL — Document Queue (35% width -> col-span-4) */}
                  <div className="lg:col-span-4 bg-surface border border-outline-variant rounded-2xl p-5 shadow-sm flex flex-col gap-6">
                    
                    {/* Upload Zone */}
                    <div>
                      <h4 className="text-xs font-bold text-on-surface-variant flex items-center gap-1.5 mb-2.5 uppercase tracking-wider">
                        <Upload className="text-primary" size={14} />
                        Document Uploader
                      </h4>
                      <div 
                        {...getRootProps()} 
                        className={`border border-dashed rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                          isDragActive 
                            ? 'border-primary bg-primary/[0.04] text-primary' 
                            : 'border-outline hover:border-primary hover:bg-surface-container-low/40 text-on-surface-variant'
                        }`}
                      >
                        <input {...getInputProps()} />
                        <FileText size={24} className="text-outline mb-2" />
                        <p className="font-bold text-xs text-on-surface">
                          {isDragActive ? "Drop files here..." : "Drag & drop files, or browse"}
                        </p>
                        <p className="text-[10px] text-on-surface-variant/70 mt-1">PDF or DOCX documents up to 50MB</p>
                      </div>
                    </div>

                    {/* Active Uploads list */}
                    {Object.keys(uploadingFiles).length > 0 && (
                      <div className="flex flex-col gap-2 border-t border-outline-variant pt-3">
                        <h5 className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider">Uploading</h5>
                        {Object.entries(uploadingFiles).map(([filename, progress]) => (
                          <div key={filename} className="bg-surface-container-lowest border border-outline-variant p-3 rounded-xl flex flex-col gap-1.5 shadow-sm">
                            <div className="flex justify-between items-center text-[10px] font-semibold text-on-surface-variant">
                              <span className="truncate pr-4">{filename}</span>
                              <span className="text-primary font-bold">{progress}%</span>
                            </div>
                            <div className="w-full bg-surface-container-high rounded-full h-1.5 overflow-hidden">
                              <div className="bg-primary h-1.5 rounded-full transition-all duration-150" style={{ width: `${progress}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Queue list */}
                    <div className="flex flex-col gap-4 border-t border-outline-variant pt-4">
                      <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider">Document Queue</h4>
                      
                      {project?.documents && project.documents.length > 0 ? (
                        <div className="flex flex-col gap-4">
                          {['Pending', 'Analyzing', 'Complete', 'Failed'].map(group => {
                            const docs = groupedDocs[group];
                            if (docs.length === 0) return null;
                            
                            return (
                              <div key={group} className="flex flex-col gap-2">
                                <div className="flex items-center justify-between border-b border-outline-variant pb-1.5">
                                  <span className={`text-[10px] uppercase font-bold tracking-wider ${
                                    group === 'Complete' ? 'text-green-600' :
                                    group === 'Analyzing' ? 'text-amber-600' :
                                    group === 'Failed' ? 'text-error' : 'text-on-surface-variant'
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
                                        className={`border p-3 rounded-xl transition flex flex-col gap-1.5 relative group/doccard ${
                                          status !== 'Complete' ? 'cursor-not-allowed border-outline-variant bg-surface-container-low/40 opacity-70' :
                                          isSelected ? 'border-primary bg-primary/[0.04]' : 'border-outline-variant hover:border-outline bg-surface hover:bg-surface-container-lowest cursor-pointer shadow-sm'
                                        }`}
                                      >
                                        <div className="flex justify-between items-start gap-2">
                                          <span className={`text-xs font-bold truncate flex-1 ${isSelected ? 'text-primary' : 'text-on-surface'}`}>
                                            {doc.filename}
                                          </span>
                                          <div className="flex items-center gap-1 shrink-0">
                                            {status === 'Complete' && doc.aggregate_risk_score !== null && (
                                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                                doc.aggregate_risk_score >= 7 ? 'bg-error-container/20 text-error border border-error/20' :
                                                doc.aggregate_risk_score >= 4 ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                                                'bg-green-50 text-green-700 border border-green-200'
                                              }`}>
                                                Risk: {doc.aggregate_risk_score.toFixed(1)}
                                              </span>
                                            )}
                                            <button
                                              onClick={(e) => handleDeleteDocument(doc.id, e)}
                                              disabled={deletingDocId === doc.id}
                                              className="transition-opacity p-1 rounded text-on-surface-variant hover:text-error hover:bg-error-container/30 cursor-pointer border-none bg-transparent"
                                              title="Delete document"
                                            >
                                              {deletingDocId === doc.id
                                                ? <Loader2 size={12} className="animate-spin text-error" />
                                                : <Trash2 size={12} />}
                                            </button>
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-between text-[10px] text-on-surface-variant">
                                          <span>{(doc.file_size_kb / 1024).toFixed(2)} MB</span>
                                          
                                          {group === 'Analyzing' && (
                                            <span className="flex items-center gap-1 text-amber-600 font-semibold">
                                              <Loader2 size={10} className="animate-spin" />
                                              {doc.chunks_processed || 0} / {doc.total_chunks || 0} chunks
                                            </span>
                                          )}

                                          {group === 'Failed' && (
                                            <div className="relative group/tooltip flex items-center gap-1 text-error cursor-help font-semibold">
                                              <AlertTriangle size={10} />
                                              Failed
                                              <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-surface-container-high border border-outline text-on-surface-variant p-2.5 rounded-lg w-52 opacity-0 pointer-events-none group-hover/tooltip:opacity-100 transition-opacity z-50 text-xs shadow-xl leading-relaxed">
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
                        <div className="border border-dashed border-outline-variant rounded-xl py-8 text-center flex flex-col items-center justify-center bg-surface-container-low/20">
                          <Inbox className="text-outline mb-2" size={24} />
                          <p className="text-xs text-on-surface-variant">No documents uploaded. Drop files above.</p>
                        </div>
                      )}
                    </div>

                  </div>

                  {/* RIGHT PANEL — Risk Analysis View (65% width -> col-span-8) */}
                  <div className="lg:col-span-8 flex flex-col gap-6">
                    
                    {loadingDocDetails ? (
                      <div className="bg-surface border border-outline-variant rounded-2xl p-28 text-center flex justify-center items-center shadow-sm">
                        <Loader2 className="text-primary animate-spin" size={36} />
                      </div>
                    ) : selectedDocDetails ? (
                      <div className="flex flex-col gap-6">
                        
                        {/* Document details header */}
                        <div className="bg-surface border border-outline-variant p-5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-sm">
                          <div>
                            <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                              <FileCheck className="text-primary" size={18} />
                              {selectedDocDetails.document.filename}
                            </h4>
                            <p className="text-on-surface-variant text-xs mt-1">
                              Analysis completed: {new Date(selectedDocDetails.document.processing_completed_at).toLocaleString()}
                            </p>
                          </div>

                          <div className="flex items-center gap-3">
                            <button
                              onClick={(e) => handleDeleteDocument(selectedDocDetails.document.id, e)}
                              disabled={deletingDocId === selectedDocDetails.document.id}
                              className="bg-error-container/20 hover:bg-error-container/40 text-error border border-error/20 font-bold text-xs py-1.5 px-3 rounded-lg transition flex items-center gap-1 cursor-pointer shrink-0"
                              title="Delete this document and all its risks"
                            >
                              {deletingDocId === selectedDocDetails.document.id ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Trash2 size={12} />
                              )}
                              Delete Document
                            </button>
                            <span className="text-xs text-on-surface-variant">Overall Document Risk:</span>
                            <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center font-bold text-xs shrink-0 ${getScoreRingClass(selectedDocDetails.document.aggregate_risk_score)}`}>
                              {selectedDocDetails.document.aggregate_risk_score !== null ? selectedDocDetails.document.aggregate_risk_score.toFixed(1) : 'N/A'}
                            </div>
                          </div>
                        </div>

                        {/* SUMMARY STATS BAR */}
                        <div className="grid grid-cols-3 gap-4 bg-surface border border-outline-variant p-4 rounded-2xl shadow-sm text-center">
                          <div className="flex flex-col items-center justify-center border-r border-outline-variant p-1">
                            <span className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider">Critical Flags</span>
                            <span className="text-xl font-black text-error mt-1">
                              {selectedDocDetails.risks.Critical ? selectedDocDetails.risks.Critical.length : 0}
                            </span>
                          </div>
                          <div className="flex flex-col items-center justify-center border-r border-outline-variant p-1">
                            <span className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider">Medium Flags</span>
                            <span className="text-xl font-black text-amber-600 mt-1">
                              {selectedDocDetails.risks.Medium ? selectedDocDetails.risks.Medium.length : 0}
                            </span>
                          </div>
                          <div className="flex flex-col items-center justify-center p-1">
                            <span className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider">Informational</span>
                            <span className="text-xl font-black text-blue-600 mt-1">
                              {selectedDocDetails.risks.Informational ? selectedDocDetails.risks.Informational.length : 0}
                            </span>
                          </div>
                        </div>

                        {/* RED-FLAG TRACKER */}
                        <div className="flex flex-col gap-4">
                          {['Critical', 'Medium', 'Informational'].map(severity => {
                            const risks = selectedDocDetails.risks[severity] || [];
                            const isSectionOpen = sectionsExpanded[severity];
                            
                            if (risks.length === 0) return null;

                            const headerBgClass = 
                              severity === 'Critical' ? 'bg-red-700 text-white hover:bg-red-800' :
                              severity === 'Medium' ? 'bg-amber-600 text-white hover:bg-amber-705' :
                              'bg-blue-600 text-white hover:bg-blue-700';

                            const icon = 
                              severity === 'Critical' ? '🚨' :
                              severity === 'Medium' ? '⚠' :
                              'ℹ';

                            return (
                              <div key={severity} className="flex flex-col gap-2">
                                <div 
                                  onClick={() => setSectionsExpanded((prev: any) => ({ ...prev, [severity]: !prev[severity] }))}
                                  className={`px-4 py-3 rounded-xl flex justify-between items-center cursor-pointer font-bold text-xs transition-colors shadow-sm ${headerBgClass}`}
                                >
                                  <span className="flex items-center gap-2 uppercase tracking-wide">
                                    <span>{icon}</span>
                                    {severity} Risk Flags ({risks.length})
                                  </span>
                                  {isSectionOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </div>

                                {isSectionOpen && (
                                  <div className="flex flex-col gap-2.5 pl-0.5">
                                    {risks.map((risk: any) => {
                                      const isRiskExpanded = !!expandedRisks[risk.id];
                                      
                                      return (
                                        <div 
                                          key={risk.id}
                                          className="border border-outline-variant rounded-xl overflow-hidden bg-surface shadow-sm"
                                        >
                                          <div 
                                            onClick={() => toggleRisk(risk.id)}
                                            className="p-4 cursor-pointer hover:bg-surface-container-lowest transition flex items-center justify-between gap-4 select-none"
                                          >
                                            <div className="flex flex-wrap items-center gap-3.5 min-w-0">
                                              <span className="bg-surface-container-high border border-outline-variant text-on-surface-variant text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wider shrink-0">
                                                {getCategoryLabel(risk.category)}
                                              </span>
                                              <span className="text-xs font-bold text-on-surface truncate">
                                                {risk.title}
                                              </span>
                                            </div>

                                            <div className="flex items-center gap-3 shrink-0 text-on-surface-variant text-xs font-semibold">
                                              <span>Page {risk.page_number || 'N/A'}</span>
                                              {isRiskExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                            </div>
                                          </div>

                                          {isRiskExpanded && (
                                            <div className="border-t border-outline-variant bg-surface-container-lowest/40 p-4 flex flex-col gap-4 text-on-surface">
                                              
                                              <div className="flex flex-col gap-1">
                                                <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Extracted Clause Verbatim</span>
                                                <blockquote className="bg-surface-container-high border-l-4 border-outline p-4 rounded-r-lg font-mono text-xs text-on-surface whitespace-pre-wrap leading-relaxed">
                                                  {risk.extracted_text}
                                                </blockquote>
                                              </div>

                                              {risk.statutory_reference && (
                                                <p className="text-xs text-on-surface-variant italic font-semibold">
                                                  Statutory Reference: <span className="text-on-surface font-sans">{risk.statutory_reference}</span>
                                                </p>
                                              )}

                                              <div className="flex flex-col gap-1">
                                                <span className="text-[10px] font-bold text-green-700 uppercase tracking-wider">AI Attorney recommendation</span>
                                                <div className="bg-green-50 border border-green-200 p-4 rounded-xl text-xs text-green-800 leading-relaxed font-medium">
                                                  {risk.ai_recommendation}
                                                </div>
                                              </div>

                                              {/* Comments section */}
                                              <div className="mt-4 pt-3 border-t border-outline-variant">
                                                <h5 className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider flex items-center gap-1 mb-2">
                                                  <MessageSquare size={12} />
                                                  Discussion Thread
                                                </h5>
                                                <div className="flex flex-col gap-2 mb-3 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                                                  {riskComments[risk.id] && riskComments[risk.id].length > 0 ? (
                                                    riskComments[risk.id].map((comment: any) => (
                                                      <div key={comment.id} className="bg-surface-container-high p-2.5 rounded-lg flex flex-col gap-1 border border-outline-variant">
                                                        <div className="flex justify-between items-center text-[10px] text-on-surface-variant font-semibold">
                                                          <span>{comment.author_name}</span>
                                                          <div className="flex items-center gap-2">
                                                            <span>{new Date(comment.created_at).toLocaleString()}</span>
                                                            {comment.resolved ? (
                                                              <span className="text-green-600 font-bold bg-green-50 px-1 py-0.5 rounded text-[8px]">Resolved</span>
                                                            ) : (
                                                              <button
                                                                onClick={() => handleResolveComment(risk.id, comment.id)}
                                                                className="text-primary hover:underline font-bold bg-transparent border-none p-0 text-[8px] cursor-pointer"
                                                              >
                                                                Resolve
                                                              </button>
                                                            )}
                                                          </div>
                                                        </div>
                                                        <p className="text-xs text-on-surface leading-normal">{comment.body}</p>
                                                      </div>
                                                    ))
                                                  ) : (
                                                    <p className="text-[10px] text-on-surface-variant italic">No comments yet. Start the discussion below.</p>
                                                  )}
                                                </div>
                                                
                                                <div className="flex gap-2">
                                                  <input
                                                    type="text"
                                                    placeholder="Type a comment or ask for review..."
                                                    value={newCommentBody[risk.id] || ""}
                                                    onChange={e => setNewCommentBody((prev: any) => ({ ...prev, [risk.id]: e.target.value }))}
                                                    className="flex-1 bg-surface border border-outline-variant rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-primary text-on-surface"
                                                    onKeyDown={e => e.key === 'Enter' && handleAddComment(risk.id)}
                                                  />
                                                  <button
                                                    onClick={() => handleAddComment(risk.id)}
                                                    className="bg-primary text-on-primary font-bold text-xs px-3 py-1.5 rounded-lg hover:bg-primary/90 transition cursor-pointer"
                                                  >
                                                    Send
                                                  </button>
                                                </div>
                                              </div>

                                              <div className="flex justify-end pt-2 border-t border-outline-variant mt-2">
                                                <button
                                                  onClick={() => openForwardModal(risk)}
                                                  className="bg-surface hover:bg-surface-container-low border border-outline-variant text-on-surface font-bold py-2 px-4 rounded-lg transition text-xs flex items-center gap-1.5 cursor-pointer"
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
                      <div className="border border-dashed border-outline-variant rounded-2xl py-36 text-center flex flex-col items-center justify-center bg-surface-container-low/20">
                        <ShieldAlert className="text-outline mb-4" size={48} />
                        <h3 className="text-lg font-bold text-on-surface mb-1">No Document Selected</h3>
                        <p className="text-on-surface-variant text-sm max-w-sm mt-1">
                          Select a completed document from the queue on the left to review parsed AI risk analysis.
                        </p>
                      </div>
                    )}

                  </div>
                </div>
              )}

              {/* TAB 2: CLAUSE COMPARISON */}
              {activeTab === 'compare' && (
                <div className="bg-surface border border-outline-variant rounded-2xl p-5 shadow-sm flex flex-col gap-6">
                  <div className="flex flex-col md:flex-row gap-4 items-end border-b border-outline-variant pb-5">
                    
                    <div className="flex-1 flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-on-surface-variant">Document A</label>
                      <select 
                        value={docA} 
                        onChange={e => setDocA(e.target.value)}
                        className="bg-surface border border-outline-variant rounded-lg p-2 text-xs text-on-surface focus:outline-none"
                      >
                        <option value="">-- Select Document A --</option>
                        {completedDocs.map((d: any) => (
                          <option key={d.id} value={d.id}>{d.filename}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex-1 flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-on-surface-variant">Document B</label>
                      <select 
                        value={docB} 
                        onChange={e => setDocB(e.target.value)}
                        className="bg-surface border border-outline-variant rounded-lg p-2 text-xs text-on-surface focus:outline-none"
                      >
                        <option value="">-- Select Document B --</option>
                        {completedDocs.map((d: any) => (
                          <option key={d.id} value={d.id}>{d.filename}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex-1 flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-on-surface-variant">Clause Topic/Title</label>
                      <input 
                        type="text" 
                        value={clauseTitle} 
                        onChange={e => setClauseTitle(e.target.value)}
                        placeholder="e.g. Indemnification"
                        className="bg-surface border border-outline-variant rounded-lg p-2 text-xs text-on-surface focus:outline-none"
                      />
                    </div>

                    <button
                      onClick={handleCompare}
                      disabled={comparing || !docA || !docB || !clauseTitle}
                      className="bg-primary text-on-primary font-bold text-xs py-2 px-5 rounded-lg border-none hover:bg-primary/90 transition cursor-pointer flex items-center gap-1.5 h-10 disabled:opacity-50"
                    >
                      {comparing && <Loader2 size={12} className="animate-spin" />}
                      Compare Clauses
                    </button>
                  </div>

                  {/* Comparisons history */}
                  <div className="flex flex-col gap-4">
                    <h4 className="font-bold text-xs text-on-surface uppercase tracking-wider">Comparison Analysis Results</h4>
                    {comparisons.length === 0 ? (
                      <p className="text-xs text-on-surface-variant italic">No clause comparisons run yet. Select documents and trigger above.</p>
                    ) : (
                      comparisons.map((c: any) => (
                        <div key={c.id} className="border border-outline-variant rounded-xl p-4 flex flex-col gap-3.5 bg-surface-container-lowest">
                          <div className="flex justify-between items-center border-b border-outline-variant pb-2">
                            <span className="text-xs font-bold text-primary">{c.clause_title}</span>
                            <div className="flex items-center gap-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                c.risk_delta === 'Escalated' ? 'bg-error-container/20 text-error' :
                                c.risk_delta === 'Improved' ? 'bg-green-50 text-green-700' : 'bg-surface-container-high text-on-surface-variant'
                              }`}>
                                {c.risk_delta} Risk
                              </span>
                              <span className="text-[10px] text-on-surface-variant font-bold">
                                Similarity: {(c.similarity_score * 100).toFixed(0)}%
                              </span>
                            </div>
                          </div>
                          
                          <div className="p-3 bg-surface border border-outline-variant rounded-lg text-xs leading-relaxed text-on-surface">
                            <span className="font-bold text-[10px] uppercase text-on-surface-variant block mb-1">AI Deviation Summary</span>
                            {c.deviation_summary}
                          </div>

                          {renderDiff(c.text_a, c.text_b)}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: REPORT MATCHING */}
              {activeTab === 'matching' && (
                <div className="bg-surface border border-outline-variant rounded-2xl p-5 shadow-sm flex flex-col gap-6">
                  <div className="flex flex-col md:flex-row gap-4 items-end border-b border-outline-variant pb-5">
                    
                    <div className="flex-1 flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-on-surface-variant">Source Document</label>
                      <select 
                        value={matchSource} 
                        onChange={e => setMatchSource(e.target.value)}
                        className="bg-surface border border-outline-variant rounded-lg p-2 text-xs text-on-surface focus:outline-none"
                      >
                        <option value="">-- Select Source Document --</option>
                        {completedDocs.map((d: any) => (
                          <option key={d.id} value={d.id}>{d.filename}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex-1 flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-on-surface-variant">Target Document</label>
                      <select 
                        value={matchTarget} 
                        onChange={e => setMatchTarget(e.target.value)}
                        className="bg-surface border border-outline-variant rounded-lg p-2 text-xs text-on-surface focus:outline-none"
                      >
                        <option value="">-- Select Target Document --</option>
                        {completedDocs.map((d: any) => (
                          <option key={d.id} value={d.id}>{d.filename}</option>
                        ))}
                      </select>
                    </div>

                    <button
                      onClick={handleMatch}
                      disabled={matching || !matchSource || !matchTarget}
                      className="bg-primary text-on-primary font-bold text-xs py-2 px-5 rounded-lg border-none hover:bg-primary/90 transition cursor-pointer flex items-center gap-1.5 h-10 disabled:opacity-50"
                    >
                      {matching && <Loader2 size={12} className="animate-spin" />}
                      Cross-Match Reports
                    </button>
                  </div>

                  {/* Matches history */}
                  <div className="flex flex-col gap-4">
                    <h4 className="font-bold text-xs text-on-surface uppercase tracking-wider">Cross-Matching Ledger</h4>
                    {reportMatches.length === 0 ? (
                      <p className="text-xs text-on-surface-variant italic">No cross-matching runs completed yet.</p>
                    ) : (
                      reportMatches.map((m: any) => (
                        <div key={m.id} className="border border-outline-variant rounded-xl p-5 flex flex-col gap-4 bg-surface-container-lowest">
                          
                          <div className="flex justify-between items-center border-b border-outline-variant pb-3">
                            <div className="flex items-center gap-4">
                              {/* circular score */}
                              <div className="relative flex items-center justify-center">
                                <svg className="w-12 h-12" viewBox="0 0 36 36">
                                  <path className="text-outline-variant" strokeWidth="3" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                  <path className="text-primary" strokeDasharray={`${(m.overall_match_score * 100).toFixed(0)}, 100`} strokeWidth="3" strokeLinecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                </svg>
                                <span className="absolute text-[10px] font-bold text-on-surface">{(m.overall_match_score * 100).toFixed(0)}%</span>
                              </div>
                              <div>
                                <h5 className="text-xs font-bold text-on-surface">Section Compatibility Analysis</h5>
                                <p className="text-[10px] text-on-surface-variant mt-0.5">Overall Compatibility Score</p>
                              </div>
                            </div>

                            <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                              m.match_type === 'Duplicate' ? 'bg-green-50 text-green-700' :
                              m.match_type === 'Contradiction' ? 'bg-error-container/20 text-error' :
                              'bg-amber-50 text-amber-700'
                            }`}>
                              {m.match_type}
                            </span>
                          </div>

                          {m.contradiction_summary && (
                            <div className="bg-error-container/20 text-on-error-container border border-error/10 p-3 rounded-lg text-xs">
                              <span className="font-bold block mb-1">⚠ Contradictions Summary</span>
                              {m.contradiction_summary}
                            </div>
                          )}

                          {/* Table of sections */}
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left border-collapse">
                              <thead>
                                <tr className="border-b border-outline-variant bg-surface-container-high text-on-surface-variant font-bold">
                                  <th className="p-2.5">Source Section</th>
                                  <th className="p-2.5">Target Section</th>
                                  <th className="p-2.5">Similarity</th>
                                  <th className="p-2.5">Compatibility</th>
                                  <th className="p-2.5">Notes</th>
                                </tr>
                              </thead>
                              <tbody>
                                {m.matched_sections && m.matched_sections.map((sect: any, idx: number) => (
                                  <tr key={idx} className="border-b border-outline-variant hover:bg-surface-container-low text-on-surface">
                                    <td className="p-2.5 font-semibold">{sect.source_section}</td>
                                    <td className="p-2.5">{sect.target_section}</td>
                                    <td className="p-2.5 font-mono">{(sect.match_score * 100).toFixed(0)}%</td>
                                    <td className="p-2.5">
                                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                        sect.compatibility === 'Compatible' ? 'bg-green-50 text-green-700' : 'bg-error-container/20 text-error'
                                      }`}>
                                        {sect.compatibility}
                                      </span>
                                    </td>
                                    <td className="p-2.5 text-on-surface-variant">{sect.notes}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: RECONCILIATION */}
              {activeTab === 'reconcile' && (
                <div className="bg-surface border border-outline-variant rounded-2xl p-5 shadow-sm flex flex-col gap-6">
                  
                  {/* Two columns for dropzones */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-bold text-on-surface">1. Upload Vendor Invoices</span>
                      <div className="border border-dashed border-outline hover:border-primary rounded-xl p-6 text-center bg-surface-container-low/20">
                        <input 
                          type="file" 
                          id="invoice-upload" 
                          className="hidden" 
                          onChange={e => e.target.files && uploadSpecialDoc(e.target.files[0], 'invoice')}
                        />
                        <label htmlFor="invoice-upload" className="cursor-pointer flex flex-col items-center">
                          <FileText size={24} className="text-outline mb-2" />
                          <span className="text-xs font-bold text-primary">Browse Invoice PDF/Word</span>
                          <span className="text-[10px] text-on-surface-variant mt-1">Extracts metadata & line items</span>
                        </label>
                      </div>
                      
                      {/* Render uploaded invoices */}
                      <div className="flex flex-col gap-2 mt-3">
                        {invoices.length > 0 && (
                          <span className="text-[10px] font-bold uppercase text-on-surface-variant tracking-wider">Uploaded Invoices ({invoices.length})</span>
                        )}
                        {invoices.map((doc: any) => (
                          <div key={doc.id} className="flex flex-col gap-2 bg-surface-container-high/60 border border-outline-variant p-3 rounded-xl text-xs shadow-sm">
                            <div className="flex justify-between items-center">
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText size={14} className="text-primary shrink-0" />
                                <span className="font-semibold truncate text-on-surface text-xs" title={doc.filename}>{doc.filename}</span>
                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  doc.status === 'Complete' ? 'bg-green-50 text-green-700' :
                                  doc.status === 'Failed' ? 'bg-error-container/20 text-error' : 'bg-amber-50 text-amber-700 animate-pulse'
                                }`}>{doc.status}</span>
                              </div>
                              <button
                                onClick={(e) => handleDeleteDocument(doc.id, e)}
                                disabled={deletingDocId === doc.id}
                                className="p-1.5 rounded text-on-surface-variant hover:text-error hover:bg-error-container/30 cursor-pointer border-none bg-transparent shrink-0"
                                title="Delete file"
                              >
                                {deletingDocId === doc.id ? <Loader2 size={12} className="animate-spin text-error" /> : <Trash2 size={12} />}
                              </button>
                            </div>
                            
                            {doc.status === 'Complete' && doc.invoice_metadata && (
                              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-outline-variant/60 pt-2 text-[10px] text-on-surface-variant">
                                <div><span className="font-bold">Invoice #:</span> {doc.invoice_metadata.invoice_number || 'N/A'}</div>
                                <div><span className="font-bold">Vendor:</span> {doc.invoice_metadata.vendor_name || 'N/A'}</div>
                                <div><span className="font-bold">Amount:</span> {doc.invoice_metadata.total_amount?.toFixed(2)} {doc.invoice_metadata.currency}</div>
                                <div><span className="font-bold">Tax:</span> {doc.invoice_metadata.tax_amount !== null && doc.invoice_metadata.tax_amount !== undefined ? `${doc.invoice_metadata.tax_amount.toFixed(2)} ${doc.invoice_metadata.currency}` : 'N/A'}</div>
                                {doc.invoice_metadata.invoice_date && (
                                  <div className="col-span-2"><span className="font-bold">Invoice Date:</span> {doc.invoice_metadata.invoice_date}</div>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-bold text-on-surface">2. Upload Bank Statements</span>
                      <div className="border border-dashed border-outline hover:border-primary rounded-xl p-6 text-center bg-surface-container-low/20">
                        <input 
                          type="file" 
                          id="statement-upload" 
                          className="hidden" 
                          onChange={e => e.target.files && uploadSpecialDoc(e.target.files[0], 'statement')}
                        />
                        <label htmlFor="statement-upload" className="cursor-pointer flex flex-col items-center">
                          <Landmark size={24} className="text-outline mb-2" />
                          <span className="text-xs font-bold text-primary">Browse Bank Statement PDF/Word</span>
                          <span className="text-[10px] text-on-surface-variant mt-1">Extracts credits, debits, reference no.</span>
                        </label>
                      </div>
                      
                      {/* Render uploaded statements */}
                      <div className="flex flex-col gap-2 mt-3">
                        {statements.length > 0 && (
                          <span className="text-[10px] font-bold uppercase text-on-surface-variant tracking-wider">Uploaded Bank Statements ({statements.length})</span>
                        )}
                        {statements.map((doc: any) => (
                          <div key={doc.id} className="flex flex-col gap-2 bg-surface-container-high/60 border border-outline-variant p-3 rounded-xl text-xs shadow-sm">
                            <div className="flex justify-between items-center">
                              <div className="flex items-center gap-2 min-w-0">
                                <Landmark size={14} className="text-primary shrink-0" />
                                <span className="font-semibold truncate text-on-surface text-xs" title={doc.filename}>{doc.filename}</span>
                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  doc.status === 'Complete' ? 'bg-green-50 text-green-700' :
                                  doc.status === 'Failed' ? 'bg-error-container/20 text-error' : 'bg-amber-50 text-amber-700 animate-pulse'
                                }`}>{doc.status}</span>
                              </div>
                              <button
                                onClick={(e) => handleDeleteDocument(doc.id, e)}
                                disabled={deletingDocId === doc.id}
                                className="p-1.5 rounded text-on-surface-variant hover:text-error hover:bg-error-container/30 cursor-pointer border-none bg-transparent shrink-0"
                                title="Delete file"
                              >
                                {deletingDocId === doc.id ? <Loader2 size={12} className="animate-spin text-error" /> : <Trash2 size={12} />}
                              </button>
                            </div>
                            
                            {doc.status === 'Complete' && doc.statement_metadata && (
                              <div className="border-t border-outline-variant/60 pt-2 text-[10px] text-on-surface-variant">
                                <div><span className="font-bold">Extracted Transactions:</span> {doc.statement_metadata.transaction_count} items</div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {reconcilingDocType && (
                    <div className="bg-primary/[0.04] border border-primary/20 p-4 rounded-xl flex items-center justify-center gap-3">
                      <Loader2 size={16} className="text-primary animate-spin" />
                      <span className="text-xs font-semibold text-primary">Parsing file & extracting {reconcilingDocType} details...</span>
                    </div>
                  )}

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={handleReconcile}
                      disabled={loadingReconcile}
                      className="bg-primary text-on-primary font-bold text-xs py-2 px-5 rounded-lg border-none hover:bg-primary/90 transition cursor-pointer flex items-center gap-1.5 h-10 disabled:opacity-50"
                    >
                      {loadingReconcile && <Loader2 size={12} className="animate-spin" />}
                      Run Reconciliation Audit
                    </button>
                  </div>

                  {reconciliation && (
                    <div className="flex flex-col gap-6 border-t border-outline-variant pt-5">
                      
                      {/* STAT INDICATORS */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="bg-surface-container-lowest border border-outline-variant p-4 rounded-xl text-center shadow-sm">
                          <span className="text-[9px] uppercase font-bold text-on-surface-variant">Total Invoices</span>
                          <span className="text-lg font-black text-on-surface block mt-1">{reconciliation.total_invoices}</span>
                        </div>
                        <div className="bg-surface-container-lowest border border-outline-variant p-4 rounded-xl text-center shadow-sm">
                          <span className="text-[9px] uppercase font-bold text-on-surface-variant">Total Transactions</span>
                          <span className="text-lg font-black text-on-surface block mt-1">{reconciliation.total_transactions}</span>
                        </div>
                        <div className="bg-surface-container-lowest border border-outline-variant p-4 rounded-xl text-center shadow-sm">
                          <span className="text-[9px] uppercase font-bold text-on-surface-variant">Matched Ledger Items</span>
                          <span className="text-lg font-black text-green-600 block mt-1">{reconciliation.matched_count}</span>
                        </div>
                        <div className="bg-surface-container-lowest border border-outline-variant p-4 rounded-xl text-center shadow-sm">
                          <span className="text-[9px] uppercase font-bold text-on-surface-variant">Financial Variance</span>
                          <span className={`text-lg font-black block mt-1 ${
                            Math.abs(reconciliation.variance) > 0.01 ? 'text-error' : 'text-green-600'
                          }`}>
                            {reconciliation.variance.toFixed(2)} INR
                          </span>
                        </div>
                      </div>

                      {/* DOWNLOAD BUTTON */}
                      {reconciliation.pdf_path && (
                        <div className="flex justify-start">
                          <a
                            href={`${API_BASE}/diligence/report/download?pdf_path=${reconciliation.pdf_path}&token=${token}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-green-600 text-white font-bold text-xs py-2 px-4 rounded-lg hover:bg-green-700 transition flex items-center gap-1.5 text-decoration-none shadow-sm"
                          >
                            <FileDown size={14} />
                            Download Reconciliation PDF Report
                          </a>
                        </div>
                      )}

                      {/* LEDGER MAPPING TABLE */}
                      <div className="flex flex-col gap-2">
                        <h5 className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider">Mapping Ledger</h5>
                        <div className="overflow-x-auto border border-outline-variant rounded-xl">
                          <table className="w-full text-xs text-left border-collapse bg-surface">
                            <thead>
                              <tr className="border-b border-outline-variant bg-surface-container-high text-on-surface-variant font-bold">
                                <th className="p-2.5">Invoice Number</th>
                                <th className="p-2.5">Vendor Name</th>
                                <th className="p-2.5">Amount</th>
                                <th className="p-2.5">Reconciliation Status</th>
                                <th className="p-2.5">Audit Note</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(() => {
                                if (!reconciliation.summary_json) return [];
                                let data = reconciliation.summary_json;
                                if (typeof data === 'string') {
                                  try {
                                    data = JSON.parse(data);
                                  } catch (e) {
                                    console.error("Failed to parse summary_json string:", e);
                                    return [];
                                  }
                                }
                                if (Array.isArray(data)) {
                                  return data;
                                }
                                const list: any[] = [];
                                if (data && typeof data === 'object') {
                                  if (data.matched_pairs) {
                                    data.matched_pairs.forEach((p: any) => {
                                      list.push({
                                        invoice_number: p.invoice_number || 'UNKNOWN',
                                        vendor_name: p.vendor_name || 'UNKNOWN',
                                        amount: p.total_amount || 0,
                                        status: p.status || 'Matched',
                                        notes: `Matched with transaction`
                                      });
                                    });
                                  }
                                  if (data.unmatched_invoices) {
                                    data.unmatched_invoices.forEach((inv: any) => {
                                      list.push({
                                        invoice_number: inv.invoice_number || 'UNKNOWN',
                                        vendor_name: inv.vendor_name || 'UNKNOWN',
                                        amount: inv.total_amount || 0,
                                        status: 'Unmatched',
                                        notes: 'No matching bank transaction found.'
                                      });
                                    });
                                  }
                                  if (data.unmatched_transactions) {
                                    data.unmatched_transactions.forEach((tx: any) => {
                                      list.push({
                                        invoice_number: 'N/A',
                                        vendor_name: 'N/A',
                                        amount: tx.amount || 0,
                                        status: 'Unmatched',
                                        notes: `Bank statement transaction: ${tx.description || ''}`
                                      });
                                    });
                                  }
                                }
                                return list;
                              })().map((ledger: any, idx: number) => (
                                <tr key={idx} className="border-b border-outline-variant hover:bg-surface-container-low text-on-surface">
                                  <td className="p-2.5 font-mono">{ledger.invoice_number || 'N/A'}</td>
                                  <td className="p-2.5">{ledger.vendor_name || 'N/A'}</td>
                                  <td className="p-2.5 font-mono">{(ledger.amount || 0).toFixed(2)}</td>
                                  <td className="p-2.5">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      ledger.status === 'Matched' ? 'bg-green-50 text-green-700' :
                                      ledger.status === 'PartialMatch' ? 'bg-amber-50 text-amber-700' : 'bg-error-container/20 text-error'
                                    }`}>
                                      {ledger.status}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-on-surface-variant">{ledger.notes}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                    </div>
                  )}

                </div>
              )}

              {/* TAB 5: CHECKLIST */}
              {activeTab === 'checklist' && (
                <div className="bg-surface border border-outline-variant rounded-2xl p-5 shadow-sm flex flex-col gap-6">
                  
                  {/* Progress Indicator and stats */}
                  <div className="flex justify-between items-center border-b border-outline-variant pb-5">
                    <div className="flex items-center gap-6">
                      <div className="relative flex items-center justify-center">
                        <svg className="w-16 h-16" viewBox="0 0 36 36">
                          <path className="text-outline-variant" strokeWidth="3" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                          <path className="text-primary" strokeDasharray={`${
                            checklist.length > 0 ? (checklist.filter(c => c.status === 'Complete').length / checklist.length * 100).toFixed(0) : 0
                          }, 100`} strokeWidth="3" strokeLinecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                        </svg>
                        <span className="absolute text-xs font-bold text-on-surface">
                          {checklist.length > 0 ? (checklist.filter(c => c.status === 'Complete').length / checklist.length * 100).toFixed(0) : 0}%
                        </span>
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-on-surface">M&A Audit Checklist Completion</h4>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          {checklist.filter(c => c.status === 'Complete').length} of {checklist.length} audit items complete.
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => setShowAddChecklistForm(!showAddChecklistForm)}
                      className="bg-primary text-on-primary font-bold text-xs py-2 px-4 rounded-lg hover:bg-primary/90 transition flex items-center gap-1.5 cursor-pointer border-none"
                    >
                      <Plus size={14} />
                      {showAddChecklistForm ? "Cancel" : "Add Item"}
                    </button>
                  </div>

                  {/* Add Checklist Item Form */}
                  {showAddChecklistForm && (
                    <form 
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newChecklistLabel.trim()) {
                          showToast("Audit item label is required", "error");
                          return;
                        }
                        const success = await handleCreateChecklistItem({
                          category: newChecklistCategory,
                          item_label: newChecklistLabel,
                          assigned_to: newChecklistAssignee || undefined,
                          due_date: newChecklistDueDate || undefined,
                          notes: newChecklistNotes || undefined
                        });
                        if (success) {
                          setNewChecklistLabel('');
                          setNewChecklistAssignee('');
                          setNewChecklistDueDate('');
                          setNewChecklistNotes('');
                          setShowAddChecklistForm(false);
                        }
                      }}
                      className="border border-outline-variant bg-surface-container-low rounded-xl p-4 flex flex-col gap-4"
                    >
                      <h5 className="font-bold text-sm text-on-surface">New Audit Checklist Item</h5>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-bold text-on-surface-variant uppercase">Category *</label>
                          <select
                            value={newChecklistCategory}
                            onChange={e => setNewChecklistCategory(e.target.value)}
                            className="bg-surface border border-outline-variant rounded p-2 text-xs text-on-surface focus:outline-none"
                          >
                            <option value="Corporate">Corporate</option>
                            <option value="Financial">Financial</option>
                            <option value="Legal">Legal</option>
                            <option value="Tax">Tax</option>
                            <option value="IP">IP</option>
                            <option value="Employment">Employment</option>
                            <option value="Environmental">Environmental</option>
                            <option value="Regulatory">Regulatory</option>
                          </select>
                        </div>
                        <div className="flex flex-col gap-1 md:col-span-2">
                          <label className="text-[10px] font-bold text-on-surface-variant uppercase">Audit Item Description *</label>
                          <input
                            type="text"
                            value={newChecklistLabel}
                            onChange={e => setNewChecklistLabel(e.target.value)}
                            placeholder="e.g. Verify intellectual property assignments"
                            className="bg-surface border border-outline-variant rounded p-2 text-xs text-on-surface focus:outline-none"
                            required
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-bold text-on-surface-variant uppercase">Assignee</label>
                          <input
                            type="text"
                            value={newChecklistAssignee}
                            onChange={e => setNewChecklistAssignee(e.target.value)}
                            placeholder="Name of attorney"
                            className="bg-surface border border-outline-variant rounded p-2 text-xs text-on-surface focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-bold text-on-surface-variant uppercase">Due Date</label>
                          <input
                            type="date"
                            value={newChecklistDueDate}
                            onChange={e => setNewChecklistDueDate(e.target.value)}
                            className="bg-surface border border-outline-variant rounded p-2 text-xs text-on-surface focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-col gap-1 md:col-span-2 lg:col-span-3">
                          <label className="text-[10px] font-bold text-on-surface-variant uppercase">Notes</label>
                          <input
                            type="text"
                            value={newChecklistNotes}
                            onChange={e => setNewChecklistNotes(e.target.value)}
                            placeholder="Additional details, scope, or requirements..."
                            className="bg-surface border border-outline-variant rounded p-2 text-xs text-on-surface focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddChecklistForm(false);
                            setNewChecklistLabel('');
                            setNewChecklistAssignee('');
                            setNewChecklistDueDate('');
                            setNewChecklistNotes('');
                          }}
                          className="bg-surface border border-outline-variant text-on-surface font-bold text-xs py-2 px-4 rounded-lg hover:bg-surface-container-high transition cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="bg-primary text-on-primary font-bold text-xs py-2 px-4 rounded-lg hover:bg-primary/90 transition cursor-pointer border-none"
                        >
                          Save Item
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Checklist Table */}
                  <div className="flex flex-col gap-4">
                    {loadingChecklist ? (
                      <div className="flex justify-center py-10"><Loader2 className="animate-spin text-primary" /></div>
                    ) : (
                      <div className="overflow-x-auto border border-outline-variant rounded-xl">
                        <table className="w-full text-xs text-left border-collapse bg-surface">
                          <thead>
                            <tr className="border-b border-outline-variant bg-surface-container-high text-on-surface-variant font-bold">
                              <th className="p-3">Category</th>
                              <th className="p-3">Audit Item Description</th>
                              <th className="p-3">Status</th>
                              <th className="p-3">Assignee</th>
                              <th className="p-3">Due Date</th>
                              <th className="p-3">Evidence Document</th>
                              <th className="p-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {checklist.map((item: any) => (
                              <tr key={item.id} className="border-b border-outline-variant hover:bg-surface-container-low text-on-surface">
                                <td className="p-3 font-bold text-[10px] uppercase text-on-surface-variant">{item.category}</td>
                                <td className="p-3 font-semibold">
                                  <div>{item.item_label}</div>
                                  <div className="mt-1 flex items-center gap-1">
                                    <span className="text-[10px] text-on-surface-variant font-bold uppercase shrink-0">Notes:</span>
                                    <input
                                      type="text"
                                      value={item.notes || ""}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setChecklist(prev => prev.map(c => c.id === item.id ? { ...c, notes: val } : c));
                                      }}
                                      onBlur={(e) => handleUpdateChecklist(item.id, { notes: e.target.value })}
                                      placeholder="Add notes..."
                                      className="bg-transparent hover:bg-surface-container-low border-b border-transparent hover:border-outline-variant focus:border-primary focus:bg-surface text-on-surface text-[11px] p-0.5 px-1 rounded flex-1 focus:outline-none transition-all"
                                    />
                                  </div>
                                </td>
                                <td className="p-3">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    item.status === 'Complete' ? 'bg-green-50 text-green-700' :
                                    item.status === 'InProgress' ? 'bg-blue-50 text-blue-700' :
                                    item.status === 'Flagged' ? 'bg-error-container/20 text-error' : 'bg-surface-container-high text-on-surface-variant'
                                  }`}>
                                    {item.status}
                                  </span>
                                </td>
                                <td className="p-3 text-on-surface-variant">
                                  <input
                                    type="text"
                                    value={item.assigned_to || ""}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setChecklist(prev => prev.map(c => c.id === item.id ? { ...c, assigned_to: val } : c));
                                    }}
                                    onBlur={(e) => handleUpdateChecklist(item.id, { assigned_to: e.target.value })}
                                    placeholder="Unassigned"
                                    className="bg-transparent hover:bg-surface-container-low border-b border-transparent hover:border-outline-variant focus:border-primary focus:bg-surface text-on-surface text-xs p-1 rounded w-full focus:outline-none transition-all"
                                  />
                                </td>
                                <td className="p-3 font-mono text-on-surface-variant">
                                  <input
                                    type="date"
                                    value={item.due_date ? item.due_date.substring(0, 10) : ""}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setChecklist(prev => prev.map(c => c.id === item.id ? { ...c, due_date: val || null } : c));
                                      handleUpdateChecklist(item.id, { due_date: val || null });
                                    }}
                                    className="bg-transparent hover:bg-surface-container-low border border-transparent hover:border-outline-variant focus:border-primary focus:bg-surface text-on-surface text-xs p-1 rounded focus:outline-none transition-all"
                                  />
                                </td>
                                <td className="p-3 text-on-surface-variant truncate max-w-xs">
                                  {completedDocs.find((d: any) => d.id === item.evidence_document_id)?.filename || 'No evidence'}
                                </td>
                                <td className="p-3 text-right">
                                  <div className="flex gap-2 justify-end">
                                    <select
                                      value={item.status}
                                      onChange={e => handleUpdateChecklist(item.id, { status: e.target.value })}
                                      className="bg-surface border border-outline-variant rounded p-1 text-[10px] text-on-surface focus:outline-none"
                                    >
                                      <option value="Pending">Pending</option>
                                      <option value="InProgress">In Progress</option>
                                      <option value="Complete">Complete</option>
                                      <option value="Flagged">Flagged</option>
                                      <option value="NA">N/A</option>
                                    </select>
                                    <select
                                      value={item.evidence_document_id || ""}
                                      onChange={e => handleUpdateChecklist(item.id, { evidence_document_id: e.target.value || null })}
                                      className="bg-surface border border-outline-variant rounded p-1 text-[10px] text-on-surface focus:outline-none max-w-[120px]"
                                    >
                                      <option value="">Attach Doc...</option>
                                      {completedDocs.map((d: any) => (
                                        <option key={d.id} value={d.id}>{d.filename}</option>
                                      ))}
                                    </select>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                </div>
              )}

              {/* TAB 6: REPORTS */}
              {activeTab === 'report' && (
                <div className="bg-surface border border-outline-variant rounded-2xl p-5 shadow-sm flex flex-col gap-6">
                  
                  <div className="flex flex-col md:flex-row gap-4 items-end border-b border-outline-variant pb-5">
                    <div className="flex flex-col gap-1.5 flex-1">
                      <label className="text-xs font-semibold text-on-surface-variant">Select Report Format Type</label>
                      <select
                        value={reportType}
                        onChange={e => setReportType(e.target.value)}
                        className="bg-surface border border-outline-variant rounded-lg p-2 text-xs text-on-surface focus:outline-none"
                      >
                        <option value="Full">Full Due Diligence Report</option>
                        <option value="Executive">Executive Summary Report</option>
                        <option value="RiskOnly">Risk-Only Flags Digest</option>
                        <option value="Reconciliation">Financial Reconciliation Overview</option>
                      </select>
                    </div>

                    <button
                      onClick={handleGenerateReport}
                      disabled={generatingReport}
                      className="bg-primary text-on-primary font-bold text-xs py-2 px-5 rounded-lg border-none hover:bg-primary/90 transition cursor-pointer flex items-center gap-1.5 h-10 disabled:opacity-50"
                    >
                      {generatingReport && <Loader2 size={12} className="animate-spin" />}
                      Compile PDF Report
                    </button>
                  </div>

                  {latestReport ? (
                    <div className="border border-outline-variant rounded-xl p-5 bg-surface-container-lowest flex flex-col gap-4">
                      
                      <div className="flex justify-between items-center border-b border-outline-variant pb-3">
                        <div>
                          <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                            <FileCheck size={18} />
                            Latest Audit Report Document
                          </h4>
                          <p className="text-[10px] text-on-surface-variant mt-0.5">
                            Compiled on: {new Date(latestReport.generated_at).toLocaleString()}
                          </p>
                        </div>

                        <span className="bg-surface-container-high border border-outline-variant text-on-surface-variant text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider">
                          {latestReport.report_type} Format
                        </span>
                      </div>

                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="bg-surface border border-outline-variant p-3.5 rounded-lg text-center">
                          <span className="text-[9px] uppercase font-bold text-on-surface-variant block">Risk score snapshot</span>
                          <span className="text-lg font-black text-error block mt-1">{latestReport.risk_score_snapshot.toFixed(1)} / 10.0</span>
                        </div>
                        <div className="bg-surface border border-outline-variant p-3.5 rounded-lg text-center">
                          <span className="text-[9px] uppercase font-bold text-on-surface-variant block">Critical risks</span>
                          <span className="text-lg font-black text-error block mt-1">{latestReport.critical_count}</span>
                        </div>
                        <div className="bg-surface border border-outline-variant p-3.5 rounded-lg text-center">
                          <span className="text-[9px] uppercase font-bold text-on-surface-variant block">Medium risks</span>
                          <span className="text-lg font-black text-amber-600 block mt-1">{latestReport.medium_count}</span>
                        </div>
                        <div className="bg-surface border border-outline-variant p-3.5 rounded-lg text-center">
                          <span className="text-[9px] uppercase font-bold text-on-surface-variant block">Informational</span>
                          <span className="text-lg font-black text-blue-600 block mt-1">{latestReport.informational_count}</span>
                        </div>
                      </div>

                      <div className="flex justify-start">
                        <a
                          href={`${API_BASE}/diligence/report/download?pdf_path=${latestReport.pdf_path}&token=${token}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-primary text-on-primary font-bold text-xs py-2 px-4 rounded-lg hover:bg-primary/90 transition flex items-center gap-1.5 text-decoration-none shadow-sm"
                        >
                          <FileDown size={14} />
                          Download Report PDF
                        </a>
                      </div>

                    </div>
                  ) : (
                    <p className="text-xs text-on-surface-variant italic">No due diligence reports generated for this project yet. Trigger compilation above.</p>
                  )}

                </div>
              )}

            </div>
          )}

        </div>
      </main>

      {/* SHARE / FORWARD RISK MODAL */}
      {isForwardModalOpen && forwardRiskItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-surface border border-outline-variant rounded-2xl w-full max-w-md p-6 relative shadow-2xl flex flex-col gap-4 text-on-surface animate-in fade-in zoom-in duration-200">
            
            <button 
              onClick={() => setIsForwardModalOpen(false)}
              className="absolute top-4 right-4 p-1 text-on-surface-variant hover:text-on-surface transition bg-transparent border-none cursor-pointer"
              disabled={forwarding}
            >
              <X size={20} />
            </button>

            <div>
              <h2 className="text-lg font-bold text-primary flex items-center gap-2">
                <Mail className="text-primary" size={20} />
                Forward Risk Clause
              </h2>
              <p className="text-xs text-on-surface-variant mt-1">
                Dispatch the verbatim clause and recommendation via email for review.
              </p>
            </div>

            {forwardError && (
              <div className="bg-error-container text-on-error-container border border-error/20 p-3 rounded-lg text-xs flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{forwardError}</span>
              </div>
            )}

            <form onSubmit={handleForwardRisk} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-on-surface-variant">Recipient Email Addresses *</label>
                <input
                  type="text"
                  value={recipientEmails}
                  onChange={(e) => setRecipientEmails(e.target.value)}
                  placeholder="e.g. partner@firm.com, client@domain.com"
                  className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface placeholder-on-surface-variant/40 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                  required
                  disabled={forwarding}
                />
                <span className="text-[9px] text-on-surface-variant/70 leading-normal">
                  Separate multiple email addresses with commas.
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-on-surface-variant">Attorney Consultation Note</label>
                <textarea
                  value={attorneyNote}
                  onChange={(e) => setAttorneyNote(e.target.value)}
                  placeholder="Provide context or queries regarding this clause..."
                  rows={4}
                  className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface placeholder-on-surface-variant/40 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition resize-none"
                  disabled={forwarding}
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-outline-variant pt-4 mt-2">
                <button
                  type="button"
                  onClick={() => setIsForwardModalOpen(false)}
                  className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant font-semibold text-xs py-2 px-4 rounded-lg border-outline-variant border transition cursor-pointer"
                  disabled={forwarding}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={forwarding}
                  className="bg-primary text-on-primary font-semibold text-xs py-2 px-4 rounded-lg border-none transition cursor-pointer flex items-center gap-1.5 shadow-sm"
                >
                  {forwarding && <Loader2 size={12} className="animate-spin" />}
                  Forward Clause
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default function DiligenceProjectPage() {
  return (
    <React.Suspense fallback={
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <Loader2 size={40} className="text-primary animate-spin" />
      </div>
    }>
      <DiligenceProject />
    </React.Suspense>
  );
}
