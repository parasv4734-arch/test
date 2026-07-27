"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { useToast } from '@/components/Toast';
import HeaderStopwatch from "@/components/HeaderStopwatch";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import { Loader2, Plus, X, FolderGit2, AlertTriangle, CheckCircle, Shield, Briefcase, FileText, RefreshCw, Trash2, UserCheck, Users } from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

function DiligenceDashboard() {
  const router = useRouter();
  const { token, role, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<any[]>([]);
  const [matters, setMatters] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [projectTitle, setProjectTitle] = useState('');
  const [selectedMatterId, setSelectedMatterId] = useState('');
  const [selectedAssociateId, setSelectedAssociateId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [associates, setAssociates] = useState<any[]>([]);

  // Assign modal state
  const [assignModalProject, setAssignModalProject] = useState<any>(null);
  const [assigningAssociateId, setAssigningAssociateId] = useState('');
  const [assigning, setAssigning] = useState(false);

  // Delete project state
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  // Auth Guard & Role Setup
  useEffect(() => {
    if (authInitialized) {
      if (!token) {
        router.push("/login");
      } else {
        setIsAdmin(role === "ADMIN");
      }
    }
  }, [authInitialized, token, role, router]);

  // Fetch Projects
  const fetchProjects = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to load diligence projects.");
      const data = await res.json();
      setProjects(data);
    } catch (err: any) {
      setError(`Failed to connect to the backend server. Please ensure the API is running at ${API_BASE}. (${err.message})`);
    } finally {
      setLoading(false);
    }
  }, [token]);

  // Fetch Matters
  const fetchMatters = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/matters/`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setMatters(data);
        if (data.length > 0) {
          setSelectedMatterId(data[0].id);
        }
      } else {
        throw new Error(`Server returned status ${res.status}`);
      }
    } catch (err: any) {
      console.error("Failed to load matters:", err);
      showToast("Failed to load cases/matters. Please verify the API is running.", "error", "error");
    }
  }, [token, showToast]);

  useEffect(() => {
    if (token) {
      fetchProjects();
      fetchMatters();
      if (role === 'ADMIN') fetchAssociates();
    }
  }, [token, fetchProjects, fetchMatters]);

  // Fetch Associates (Admin only)
  const fetchAssociates = async () => {
    try {
      const res = await fetch(`${API_BASE}/associates/`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setAssociates(await res.json());
      } else {
        throw new Error(`Server returned status ${res.status}`);
      }
    } catch (err: any) {
      console.error('Failed to load associates:', err);
      showToast("Failed to load associates. Please verify the API is running.", "error", "error");
    }
  };

  // Create Project
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!projectTitle.trim()) {
      setModalError("Project title is required.");
      return;
    }
    if (!selectedMatterId) {
      setModalError("Matter selection is required.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          title: projectTitle,
          matter_id: selectedMatterId,
          assigned_associate_id: selectedAssociateId || null
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to create diligence project.");
      }

      showToast("Due diligence project created successfully.", "check_circle", "success");
      setIsModalOpen(false);
      setProjectTitle('');
      setSelectedAssociateId('');
      fetchProjects();
    } catch (err: any) {
      setModalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    setDeletingProjectId(projectId);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${projectId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Failed to delete project.');
      }
      showToast('Project deleted successfully.', 'check_circle', 'success');
      setDeleteConfirmId(null);
      fetchProjects();
    } catch (err: any) {
      showToast(err.message, 'error', 'error');
    } finally {
      setDeletingProjectId(null);
    }
  };

  const handleAssignAssociate = async () => {
    if (!assignModalProject) return;
    setAssigning(true);
    try {
      const res = await fetch(`${API_BASE}/diligence/projects/${assignModalProject.id}/assign`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ assigned_associate_id: assigningAssociateId || null })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Failed to assign associate.');
      }
      showToast('Associate assigned successfully.', 'check_circle', 'success');
      setAssignModalProject(null);
      fetchProjects();
    } catch (err: any) {
      showToast(err.message, 'error', 'error');
    } finally {
      setAssigning(false);
    }
  };

  const getScoreRingClass = (score: number | null | undefined) => {
    if (score === null || score === undefined) return "border-outline-variant text-on-surface-variant bg-surface-container-low";
    if (score >= 0 && score <= 3.9) return "border-green-500 text-green-600 bg-green-50";
    if (score >= 4 && score <= 6.9) return "border-amber-500 text-amber-600 bg-amber-50";
    return "border-error text-error bg-error-container/20";
  };

  const getStatusBadgeClass = (status: string) => {
    const s = (status || "").toLowerCase();
    if (s === 'active') return "bg-green-50 text-green-700 border border-green-200";
    if (s === 'completed') return "bg-blue-50 text-blue-700 border border-blue-200";
    return "bg-surface-container-high text-on-surface-variant border border-outline-variant";
  };

  if (!authInitialized || !token) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center text-primary">
        <Loader2 size={40} className="text-primary animate-spin mb-4" />
        <p className="font-semibold">Loading Diligence Workspace...</p>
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
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">Due Diligence</h2>
        </div>
        <div className="flex items-center gap-md">
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      <main className={`mt-16 min-h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar flex flex-col bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        <div className="p-gutter flex flex-col gap-md">
          
          {/* Header & Actions */}
          <div className="flex justify-between items-end">
            <div>
              <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
                <Shield className="text-[#bd8a12]" size={24} />
                Due Diligence Projects
              </h3>
              <p className="font-body-sm text-on-surface-variant">Review matter transaction risks and audit compliance terms using GPT-OSS 120B.</p>
            </div>
            <div className="flex items-center gap-xs">
              <button
                onClick={fetchProjects}
                className="bg-surface border border-outline-variant text-on-surface-variant hover:bg-surface-container-low p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center"
                title="Refresh Projects"
              >
                <RefreshCw size={16} />
              </button>
              {isAdmin && (
                <button
                  onClick={() => setIsModalOpen(true)}
                  className="bg-primary text-on-primary px-md py-xs rounded flex items-center gap-xs font-label-md hover:opacity-90 transition-all shadow-sm border-none cursor-pointer"
                >
                  <Plus size={16} /> New Project
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="bg-error-container text-on-error-container border border-error/20 p-4 rounded-xl flex items-center gap-3 shadow-sm">
              <AlertTriangle size={18} className="text-error" />
              <span className="font-medium">{error}</span>
              <button onClick={() => setError(null)} className="ml-auto text-on-error-container hover:opacity-85"><X size={16} /></button>
            </div>
          )}

          {/* Projects Content */}
          {loading ? (
            <div className="flex justify-center items-center py-28 bg-surface border border-outline-variant rounded-2xl shadow-sm">
              <Loader2 size={40} className="text-primary animate-spin" />
            </div>
          ) : projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-28 text-on-surface-variant border border-dashed border-outline-variant rounded-2xl bg-surface/50">
              <FolderGit2 size={48} className="mb-4 text-on-surface-variant/40" />
              <p className="font-semibold text-on-surface mb-1">No due diligence projects found</p>
              <p className="text-sm text-on-surface-variant mb-5 max-w-xs text-center">
                {isAdmin 
                  ? "Start by creating a new project linked to a practice matter."
                  : "No active diligence audits exist for your assigned cases."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {projects.map((proj) => {
                const score = proj.aggregate_risk_score;
                return (
                  <div
                    key={proj.id}
                    onClick={() => router.push(`/due-diligence/${proj.id}`)}
                    className="group bg-surface border border-outline-variant hover:border-primary/50 rounded-2xl p-5 md:p-6 transition-all duration-200 hover:shadow-md flex flex-col gap-4 justify-between min-h-[180px] relative cursor-pointer"
                  >
                    <div className="flex justify-between items-start gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider ${getStatusBadgeClass(proj.status)}`}>
                            {proj.status}
                          </span>
                        </div>
                        <h3 className="font-bold text-primary text-sm truncate group-hover:text-[#bd8a12] transition-colors">{proj.title}</h3>
                        <p className="text-xs text-on-surface-variant flex items-center gap-1.5 mt-2 truncate">
                          <Briefcase size={12} className="text-on-surface-variant shrink-0" />
                          {proj.matter_name}
                        </p>
                        {proj.assigned_associate_name && (
                          <p className="text-xs text-on-surface-variant flex items-center gap-1.5 mt-1 truncate">
                            <UserCheck size={12} className="text-primary shrink-0" />
                            <span className="text-primary font-medium">{proj.assigned_associate_name}</span>
                          </p>
                        )}
                        {!proj.assigned_associate_name && isAdmin && (
                          <p className="text-[10px] text-amber-600 flex items-center gap-1 mt-1">
                            <Users size={10} className="shrink-0" />
                            No associate assigned
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        {isAdmin && (
                          <>
                            <button
                              onClick={(e) => { e.stopPropagation(); setAssignModalProject(proj); setAssigningAssociateId(proj.assigned_associate_id || ''); }}
                              className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg text-on-surface-variant hover:text-primary hover:bg-primary/10 border border-transparent hover:border-primary/20 cursor-pointer"
                              title="Assign/reassign associate"
                            >
                              <UserCheck size={14} />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(proj.id); }}
                              className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container/30 border border-transparent hover:border-error/30 cursor-pointer"
                              title="Delete project"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                        <div className={`w-11 h-11 rounded-full border-2 flex flex-col items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${getScoreRingClass(score)}`}>
                          <span className="text-[8px] uppercase font-bold leading-none">Risk</span>
                          <span className="text-xs font-bold leading-none mt-0.5">
                            {score !== null && score !== undefined ? score.toFixed(1) : 'N/A'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-outline-variant pt-3 mt-4 flex justify-between items-center text-xs text-on-surface-variant">
                      <span className="flex items-center gap-1">
                        <FileText size={12} />
                        {proj.document_count} {proj.document_count === 1 ? 'document' : 'documents'}
                      </span>
                      <span className="text-primary group-hover:translate-x-1 transition-transform">
                        Open Project &rarr;
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      </main>

      {/* ASSIGN ASSOCIATE MODAL */}
      {assignModalProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-surface border border-outline-variant rounded-2xl w-full max-w-sm p-6 relative shadow-2xl flex flex-col gap-4 text-on-surface animate-in fade-in zoom-in duration-200">
            <button onClick={() => setAssignModalProject(null)} className="absolute top-4 right-4 p-1 text-on-surface-variant hover:text-on-surface transition bg-transparent border-none cursor-pointer">
              <X size={18} />
            </button>
            <div className="flex items-start gap-3">
              <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                <UserCheck size={18} className="text-primary" />
              </div>
              <div>
                <h3 className="font-bold text-primary">Assign Associate</h3>
                <p className="text-xs text-on-surface-variant mt-0.5">Project: <span className="font-semibold text-on-surface">{assignModalProject.title}</span></p>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-on-surface-variant">Select Associate</label>
              <select
                value={assigningAssociateId}
                onChange={(e) => setAssigningAssociateId(e.target.value)}
                className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
              >
                <option value="">— Unassigned —</option>
                {associates.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.firstName} {a.lastName} ({a.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-3 border-t border-outline-variant pt-4">
              <button
                onClick={() => setAssignModalProject(null)}
                disabled={assigning}
                className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant font-semibold text-xs py-2 px-4 rounded-lg border border-outline-variant transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleAssignAssociate}
                disabled={assigning}
                className="bg-primary text-on-primary font-semibold text-xs py-2 px-4 rounded-lg border-none transition cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                {assigning && <Loader2 size={12} className="animate-spin" />}
                Save Assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE PROJECT CONFIRM MODAL */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-surface border border-outline-variant rounded-2xl w-full max-w-sm p-6 relative shadow-2xl flex flex-col gap-4 text-on-surface animate-in fade-in zoom-in duration-200">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-error-container rounded-lg shrink-0">
                <Trash2 size={18} className="text-error" />
              </div>
              <div>
                <h3 className="font-bold text-primary">Delete Project?</h3>
                <p className="text-xs text-on-surface-variant mt-1">This will permanently delete the project, all uploaded documents, and all analysis data. This action cannot be undone.</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-outline-variant pt-4">
              <button
                onClick={() => setDeleteConfirmId(null)}
                disabled={!!deletingProjectId}
                className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant font-semibold text-xs py-2 px-4 rounded-lg border border-outline-variant transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteProject(deleteConfirmId)}
                disabled={!!deletingProjectId}
                className="bg-error text-on-error font-semibold text-xs py-2 px-4 rounded-lg border-none transition cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                {deletingProjectId === deleteConfirmId && <Loader2 size={12} className="animate-spin" />}
                Delete Project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE PROJECT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-surface border border-outline-variant rounded-2xl w-full max-w-md p-6 relative shadow-2xl flex flex-col gap-4 text-on-surface animate-in fade-in zoom-in duration-200">
            
            <button 
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 p-1 text-on-surface-variant hover:text-on-surface transition bg-transparent border-none cursor-pointer"
              disabled={submitting}
            >
              <X size={20} />
            </button>

            <div>
              <h2 className="text-lg font-bold text-primary flex items-center gap-2">
                <Shield className="text-[#bd8a12]" size={20} />
                New Diligence Project
              </h2>
              <p className="text-xs text-on-surface-variant mt-1">
                Create an AI-powered due diligence project linked to a practice matter.
              </p>
            </div>

            {modalError && (
              <div className="bg-error-container text-on-error-container border border-error/20 p-3 rounded-lg text-xs flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateProject} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-on-surface-variant">Project Title *</label>
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="e.g. M&A Target Lease Audit"
                  className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface placeholder-on-surface-variant/40 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-on-surface-variant">Linked Case / Practice Matter *</label>
                {matters.length > 0 ? (
                  <select
                    value={selectedMatterId}
                    onChange={(e) => setSelectedMatterId(e.target.value)}
                    className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                  >
                    {matters.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.caseNumber || m.id})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="text-xs text-error bg-error-container/20 border border-error/30 p-2.5 rounded-lg">
                    No active matters found. Please create a case in the Matter Directory first.
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-on-surface-variant">Assign Associate <span className="text-on-surface-variant/50">(optional)</span></label>
                <select
                  value={selectedAssociateId}
                  onChange={(e) => setSelectedAssociateId(e.target.value)}
                  className="bg-surface border border-outline-variant rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                >
                  <option value="">— Auto-assign from matter or leave unassigned —</option>
                  {associates.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.firstName} {a.lastName} ({a.email})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-on-surface-variant/60">If left blank, the matter's assigned associate is used automatically.</p>
              </div>

              <div className="flex justify-end gap-3 border-t border-outline-variant pt-4 mt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant font-semibold text-xs py-2 px-4 rounded-lg border border-outline-variant transition cursor-pointer"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || matters.length === 0}
                  className="bg-primary text-on-primary font-semibold text-xs py-2 px-4 rounded-lg border-none transition cursor-pointer flex items-center gap-1.5 shadow-sm"
                >
                  {submitting && <Loader2 size={12} className="animate-spin" />}
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default function DiligenceDashboardPage() {
  return (
    <React.Suspense fallback={
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <Loader2 size={40} className="text-primary animate-spin" />
      </div>
    }>
      <DiligenceDashboard />
    </React.Suspense>
  );
}
