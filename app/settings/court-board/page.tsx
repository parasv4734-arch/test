"use client";

import React, { useState, useEffect } from 'react';
import { Loader2, Plus, Edit2, Trash2, X, AlertTriangle, CheckCircle, HelpCircle, Clock, Mail, Globe, Users, ExternalLink } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { useToast } from '@/components/Toast';
import HeaderStopwatch from "@/components/HeaderStopwatch";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import Modal from '@/components/Modal';
import SyncControlPanel from '../../court-board/SyncControlPanel';

const API_BASE = "http://127.0.0.1:8000";

export default function CauseListConfigPage() {
  const router = useRouter();
  const { token, role, initialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const { showToast } = useToast();

  // Settings State
  const [emailTriggerTime, setEmailTriggerTime] = useState('17:00');
  const [additionalRecipients, setAdditionalRecipients] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Entities State
  const [advocates, setAdvocates] = useState<any[]>([]);
  const [courts, setCourts] = useState<any[]>([]);
  const [associates, setAssociates] = useState<any[]>([]);
  
  const [loadingAdvs, setLoadingAdvs] = useState(true);
  const [loadingCourts, setLoadingCourts] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Advocate Modal State
  const [isAdvModalOpen, setIsAdvModalOpen] = useState(false);
  const [editingAdvocate, setEditingAdvocate] = useState<any | null>(null);
  const [fullName, setFullName] = useState('');
  const [stateName, setStateName] = useState('Delhi');
  const [selectedCourts, setSelectedCourts] = useState<string[]>([]);
  const [mappedAssociateId, setMappedAssociateId] = useState('');
  const [advFormError, setAdvFormError] = useState('');
  const [submittingAdv, setSubmittingAdv] = useState(false);

  // Court Modal State
  const [isCourtModalOpen, setIsCourtModalOpen] = useState(false);
  const [courtName, setCourtName] = useState('');
  const [courtCode, setCourtCode] = useState('');
  const [scrapeUrl, setScrapeUrl] = useState('');
  const [courtState, setCourtState] = useState('Delhi');
  const [courtFormError, setCourtFormError] = useState('');
  const [submittingCourt, setSubmittingCourt] = useState(false);

  const isCollapsed = uiInitialized ? sidebarCollapsed : false;

  useEffect(() => {
    initializeUI();
  }, [initializeUI]);

  // Auth role check on mount
  useEffect(() => {
    if (initialized) {
      if (!token) {
        router.push("/login");
        return;
      }
      if (role !== "ADMIN") {
        router.push("/dashboard");
        showToast("Unauthorized settings access.", "shield_alert", "error");
      }
    }
  }, [initialized, token, role, router]);

  const fetchAdvocates = async () => {
    if (!token) return;
    setLoadingAdvs(true);
    try {
      const res = await fetch(`${API_BASE}/advocates/`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to fetch advocates list.");
      const data = await res.json();
      setAdvocates(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingAdvs(false);
    }
  };

  const fetchCourts = async () => {
    if (!token) return;
    setLoadingCourts(true);
    try {
      const res = await fetch(`${API_BASE}/courts/`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to fetch supported courts.");
      const data = await res.json();
      setCourts(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingCourts(false);
    }
  };

  const fetchAssociates = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/associates/`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setAssociates(data);
      }
    } catch (err) {
      console.error("Failed to fetch associates", err);
    }
  };

  const fetchSettings = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/court-settings`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setEmailTriggerTime(data.email_trigger_time);
        setAdditionalRecipients(data.additional_recipients || '');
      }
    } catch (err) {
      console.error("Failed to fetch settings", err);
    }
  };

  useEffect(() => {
    if (token && role === "ADMIN") {
      fetchAdvocates();
      fetchCourts();
      fetchAssociates();
      fetchSettings();
    }
  }, [token, role]);

  // Save scheduler settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch(`${API_BASE}/court-settings`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          email_trigger_time: emailTriggerTime,
          additional_recipients: additionalRecipients
        })
      });
      if (!res.ok) throw new Error("Failed to save settings.");
      showToast("Daily scheduler and CC recipients saved.", "check_circle", "success");
    } catch (err: any) {
      showToast(err.message, "error", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  // Advocate Toggle Active state
  const handleToggleAdvocate = async (adv: any) => {
    const originalStatus = adv.is_active;
    const updatedStatus = !originalStatus;

    setAdvocates(prev => prev.map(a => a.id === adv.id ? { ...a, is_active: updatedStatus } : a));

    try {
      const res = await fetch(`${API_BASE}/advocates/${adv.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ is_active: updatedStatus })
      });
      if (!res.ok) throw new Error("Failed to toggle advocate status.");
      
      showToast(`Advocate ${adv.full_legal_name} is now ${updatedStatus ? 'Active' : 'Inactive'}.`, "check_circle", "success");
    } catch (err: any) {
      setAdvocates(prev => prev.map(a => a.id === adv.id ? { ...a, is_active: originalStatus } : a));
      showToast(err.message, "error", "error");
    }
  };

  // Delete Advocate
  const handleDeleteAdvocate = async (adv: any) => {
    if (!window.confirm(`Are you sure you want to delete advocate ${adv.full_legal_name}?`)) return;

    const previousAdvs = [...advocates];
    setAdvocates(prev => prev.filter(a => a.id !== adv.id));

    try {
      const res = await fetch(`${API_BASE}/advocates/${adv.id}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      
      if (!res.ok && res.status !== 404) {
        throw new Error("Failed to delete advocate.");
      }

      showToast(`Advocate ${adv.full_legal_name} has been deleted.`, "delete", "warning");
    } catch (err: any) {
      setAdvocates(previousAdvs);
      showToast(err.message, "error", "error");
    }
  };

  // Open Advocate Modal
  const openAdvModal = (adv: any = null) => {
    setEditingAdvocate(adv);
    setAdvFormError('');
    if (adv) {
      setFullName(adv.full_legal_name);
      setStateName(adv.state);
      setSelectedCourts(adv.court_complexes || []);
      setMappedAssociateId(adv.associate_id || '');
    } else {
      setFullName('');
      setStateName('Delhi');
      setSelectedCourts([]);
      setMappedAssociateId('');
    }
    setIsAdvModalOpen(true);
  };

  const closeAdvModal = () => {
    setIsAdvModalOpen(false);
    setEditingAdvocate(null);
  };

  const handleCheckboxChange = (courtCode: string) => {
    setSelectedCourts(prev => 
      prev.includes(courtCode) 
        ? prev.filter(c => c !== courtCode) 
        : [...prev, courtCode]
    );
  };

  // Submit Advocate Add/Edit Form
  const handleSubmitAdvForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdvFormError('');

    if (!fullName.trim()) {
      setAdvFormError("Full Legal Name is required.");
      return;
    }
    if (selectedCourts.length === 0) {
      setAdvFormError("At least one court complex must be selected.");
      return;
    }

    setSubmittingAdv(true);
    try {
      const payload = {
        full_legal_name: fullName,
        state: stateName,
        court_complexes: selectedCourts,
        is_active: editingAdvocate ? editingAdvocate.is_active : true,
        associate_id: mappedAssociateId || null
      };

      let res;
      if (editingAdvocate) {
        res = await fetch(`${API_BASE}/advocates/${editingAdvocate.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      } else {
        res = await fetch(`${API_BASE}/advocates/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      }

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || "Request failed.");
      }

      showToast(editingAdvocate ? "Advocate updated successfully." : "Advocate registered successfully.", "check_circle", "success");
      closeAdvModal();
      fetchAdvocates();
    } catch (err: any) {
      setAdvFormError(err.message);
    } finally {
      setSubmittingAdv(false);
    }
  };

  // Submit Court Form
  const handleSubmitCourtForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setCourtFormError('');

    if (!courtName.trim()) {
      setCourtFormError("Court Name is required.");
      return;
    }
    if (!courtCode.trim()) {
      setCourtFormError("Unique Court Code is required.");
      return;
    }
    if (!scrapeUrl.trim()) {
      setCourtFormError("Website Scrape URL is required.");
      return;
    }

    setSubmittingCourt(true);
    try {
      const res = await fetch(`${API_BASE}/courts/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          court_name: courtName,
          court_code: courtCode.toUpperCase(),
          scrape_fallback_url: scrapeUrl,
          state: courtState,
          is_supported: true
        })
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || "Failed to add court.");
      }

      showToast("Court complex added successfully.", "check_circle", "success");
      setIsCourtModalOpen(false);
      setCourtName('');
      setCourtCode('');
      setScrapeUrl('');
      fetchCourts();
    } catch (err: any) {
      setCourtFormError(err.message);
    } finally {
      setSubmittingCourt(false);
    }
  };

  // Toggle Court Supported status
  const handleToggleCourt = async (court: any) => {
    const originalStatus = court.is_supported;
    const updatedStatus = !originalStatus;

    setCourts(prev => prev.map(c => c.id === court.id ? { ...c, is_supported: updatedStatus } : c));

    try {
      const res = await fetch(`${API_BASE}/courts/${court.court_code}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ is_supported: updatedStatus })
      });

      if (!res.ok && res.status !== 404) {
        throw new Error("Failed to update court integration status.");
      }

      showToast(`Court integration status updated.`, "check_circle", "success");
      fetchCourts();
    } catch (err: any) {
      setCourts(prev => prev.map(c => c.id === court.id ? { ...c, is_supported: originalStatus } : c));
      showToast(err.message, "error", "error");
    }
  };

  const defaultStates = ["Delhi", "Maharashtra", "Karnataka", "West Bengal", "Tamil Nadu", "Telangana", "Uttar Pradesh", "Gujarat", "Rajasthan", "Kerala"];
  const uniqueCourtStates = Array.from(new Set(courts.map(c => c.state))).filter(Boolean);
  const allStates = Array.from(new Set([...defaultStates, ...uniqueCourtStates]));

  // Helper to extract initials
  const getInitials = (name: string) => {
    if (!name) return "—";
    return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  };

  if (!initialized || !token || role !== "ADMIN") {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center text-primary">
        <Loader2 size={40} className="text-primary animate-spin mb-4" />
        <p className="font-semibold">Loading Configuration Settings...</p>
      </div>
    );
  }

  return (
    <>
      {/* Top Header Bar */}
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
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">Court Settings</h2>
        </div>
        <div className="flex items-center gap-md">
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      {/* Main Container */}
      <main className={`mt-16 min-h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar flex flex-col bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        <div className="p-gutter flex flex-col gap-md">
          
          <div className="border-b border-outline-variant/30 pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h3 className="font-headline-md text-headline-md text-primary">Court Board Settings</h3>
              <p className="font-body-sm text-on-surface-variant font-semibold">Manage automated crawler email scheduler, supported court complexes, and active firm advocates.</p>
            </div>
            <SyncControlPanel />
          </div>

          {error && (
            <div className="bg-error/10 border border-error/20 text-error p-4 rounded-xl mb-4">
              <span className="text-sm font-semibold">{error}</span>
            </div>
          )}

          {/* SECTION 1: SCHEDULER & EMAIL CONFIG */}
          <section className="bg-surface border border-outline-variant rounded-2xl p-6 shadow-sm backdrop-blur-xl">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-primary text-[28px] mt-0.5" style={{ fontVariationSettings: "'FILL' 1" }}>schedule</span>
                <div>
                  <h4 className="font-headline-sm text-headline-sm text-primary font-bold">Daily Email Scheduler</h4>
                  <p className="text-xs text-on-surface-variant max-w-md mt-0.5">
                    Configure daily timing for syncing tomorrow's cause list matches and set additional CC recipient emails.
                  </p>
                </div>
              </div>
              
              <form onSubmit={handleSaveSettings} className="flex flex-wrap items-end gap-md flex-1 justify-end">
                <div className="flex flex-col gap-1.5 min-w-[160px]">
                  <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Email Send Time (IST)</label>
                  <input
                    type="time"
                    value={emailTriggerTime}
                    onChange={(e) => setEmailTriggerTime(e.target.value)}
                    className="bg-surface border border-outline-variant rounded-lg p-2 text-sm text-on-surface font-semibold focus:outline-none focus:ring-2 focus:ring-primary/20 transition font-mono h-10"
                  />
                </div>
                
                <div className="flex flex-col gap-1.5 min-w-[260px] flex-1 max-w-sm">
                  <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-1">
                    <Mail size={12} className="text-on-surface-variant" /> CC Recipients
                  </label>
                  <input
                    type="text"
                    value={additionalRecipients}
                    onChange={(e) => setAdditionalRecipients(e.target.value)}
                    placeholder="e.g. partner@firm.com, manager@firm.com"
                    className="bg-surface border border-outline-variant rounded-lg p-2 text-sm text-on-surface placeholder-on-surface-variant/40 focus:outline-none focus:ring-2 focus:ring-primary/20 transition h-10"
                  />
                </div>
                
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="bg-[#031635] hover:opacity-90 disabled:opacity-50 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center justify-center gap-1.5 border-none cursor-pointer h-10 shrink-0"
                >
                  {savingSettings && <Loader2 size={12} className="animate-spin" />}
                  Save Settings
                </button>
              </form>
            </div>
            <div className="mt-4 text-[10px] text-on-surface-variant opacity-75 font-semibold uppercase tracking-wider">
              Note: Tomorrow's matching cause list is fetched month-wise as JSON. Daily alerts are routed directly to assigned advocates and CC emails at the specified hour.
            </div>
          </section>

          {/* BOTTOM GRID: COURTS & ADVOCATES */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* SECTION 2: COURT REGISTRY */}
            <section className="lg:col-span-5 bg-surface border border-outline-variant rounded-2xl p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-center mb-6 border-b border-outline-variant/30 pb-4">
                  <div className="flex items-center gap-2.5">
                    <Globe className="text-[#bd8a12]" size={22} />
                    <div>
                      <h2 className="text-lg font-bold text-primary">Court Complexes</h2>
                      <p className="text-[10px] text-on-surface-variant font-semibold">Active crawlers and fallback sites</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsCourtModalOpen(true)}
                    className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-outline-variant font-semibold px-3 py-1.5 rounded-lg transition text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={14} /> Add Court
                  </button>
                </div>

                {loadingCourts ? (
                  <div className="flex justify-center items-center py-10">
                    <Loader2 className="text-primary animate-spin" size={28} />
                  </div>
                ) : courts.length > 0 ? (
                  <div className="flex flex-col gap-3 max-h-[420px] overflow-y-auto pr-1">
                    {courts.map((court) => (
                      <div 
                        key={court.id}
                        className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-3.5 flex items-center justify-between gap-4 hover:border-outline-variant transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-primary text-xs sm:text-sm truncate">{court.court_name}</span>
                            <span className="bg-[#031635]/5 border border-[#031635]/20 text-[#031635] text-[9px] font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0">
                              {court.court_code}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-1.5">
                            <span className="text-[10px] text-on-surface-variant uppercase tracking-wider font-bold">{court.state}</span>
                            <a 
                              href={court.scrape_fallback_url} 
                              target="_blank" 
                              rel="noreferrer" 
                              className="text-on-surface-variant hover:text-[#bd8a12] flex items-center gap-0.5 text-[10px] font-semibold transition"
                              title="Visit Crawler Website"
                            >
                              <ExternalLink size={10} /> Link
                            </a>
                          </div>
                        </div>
                        
                        <button
                          onClick={() => handleToggleCourt(court)}
                          title="Toggle court integration supported state"
                          className={`relative inline-flex h-5.5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none border-none shrink-0 ${
                            court.is_supported ? 'bg-green-600' : 'bg-slate-350'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                              court.is_supported ? 'translate-x-4.5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl py-12 text-center">
                    <p className="text-on-surface-variant text-xs font-semibold">No court complexes registered.</p>
                  </div>
                )}
              </div>
            </section>

            {/* SECTION 3: ADVOCATES REGISTRY */}
            <section className="lg:col-span-7 bg-surface border border-outline-variant rounded-2xl p-6 shadow-sm">
              <div className="flex justify-between items-center mb-6 border-b border-outline-variant/30 pb-4">
                <div className="flex items-center gap-2.5">
                  <Users className="text-[#bd8a12]" size={22} />
                  <div>
                    <h2 className="text-lg font-bold text-primary">Advocate Registry</h2>
                    <p className="text-[10px] text-on-surface-variant font-semibold">Attorneys monitored for cause list matches</p>
                  </div>
                </div>
                <button
                  onClick={() => openAdvModal()}
                  className="bg-[#031635] hover:opacity-90 text-white font-semibold py-1.5 px-3 rounded-lg flex items-center gap-1.5 transition text-xs border-none cursor-pointer"
                >
                  <Plus size={14} /> Add Advocate
                </button>
              </div>

              {loadingAdvs ? (
                <div className="flex justify-center items-center py-12">
                  <Loader2 className="text-primary animate-spin" size={28} />
                </div>
              ) : advocates.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[420px] overflow-y-auto pr-1">
                  {advocates.map((adv) => (
                    <div 
                      key={adv.id}
                      className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 flex flex-col justify-between hover:border-outline-variant transition"
                    >
                      <div>
                        <div className="flex justify-between items-start mb-2.5">
                          <div className="min-w-0">
                            <h3 className="font-bold text-primary text-sm truncate">{adv.full_legal_name}</h3>
                            <span className="text-[9px] text-on-surface-variant font-bold uppercase tracking-wider mt-0.5">{adv.state}</span>
                          </div>
                          <button
                            onClick={() => handleToggleAdvocate(adv)}
                            className={`relative inline-flex h-4.5 w-8 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none border-none ${
                              adv.is_active ? 'bg-green-600' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                adv.is_active ? 'translate-x-3.5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        {/* Associated User / Associate Info */}
                        {adv.associate_name ? (
                          <div className="flex items-center gap-2 mt-2.5 bg-surface-container-high/40 p-2 rounded-lg border border-outline-variant/30">
                            <div className="w-6 h-6 rounded-full bg-[#031635] flex items-center justify-center text-[9px] font-bold text-white shrink-0">
                              {getInitials(adv.associate_name)}
                            </div>
                            <div className="min-w-0 text-[10px]">
                              <p className="text-primary font-bold truncate leading-tight">{adv.associate_name}</p>
                              <p className="text-on-surface-variant truncate leading-none mt-0.5">{adv.associate_email}</p>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[10px] text-on-surface-variant/60 italic mt-2.5">No firm associate linked</p>
                        )}

                        {/* Court Complex Pills */}
                        <div className="flex flex-wrap gap-1 mt-3">
                          {adv.court_complexes && adv.court_complexes.map((code: string) => (
                            <span key={code} className="bg-surface border border-outline-variant/60 text-on-surface-variant text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">
                              {code}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex justify-end gap-1.5 border-t border-outline-variant/40 mt-4 pt-2.5">
                        <button
                          onClick={() => openAdvModal(adv)}
                          className="p-1 hover:bg-surface-container-high rounded text-on-surface-variant hover:text-primary transition bg-transparent border-none cursor-pointer"
                          title="Edit Advocate"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          onClick={() => handleDeleteAdvocate(adv)}
                          className="p-1 hover:bg-rose-50 rounded text-rose-500 hover:text-rose-700 transition bg-transparent border-none cursor-pointer"
                          title="Delete Advocate"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl py-12 text-center">
                  <p className="text-on-surface-variant text-xs font-semibold">No advocates registered. Register one to monitor listings.</p>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* ADVOCATE REGISTRY FORM MODAL */}
      <Modal 
        isOpen={isAdvModalOpen} 
        onClose={closeAdvModal} 
        title={editingAdvocate ? 'Edit Registered Advocate' : 'Register New Advocate'}
        icon="person"
      >
        {advFormError && (
          <div className="bg-error/10 border border-error/20 text-error text-xs p-3 rounded-lg mb-4 font-semibold">
            {advFormError}
          </div>
        )}

        <form onSubmit={handleSubmitAdvForm} className="flex flex-col gap-4">
          
          {/* Full Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
              Full Legal Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Adv. John Doe"
              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
            />
            <span className="text-[10px] text-on-surface-variant opacity-70">Enter name exactly as it appears on court listings</span>
          </div>

          {/* Associate Link Dropdown */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Link Firm Associate</label>
            <select
              value={mappedAssociateId}
              onChange={(e) => setMappedAssociateId(e.target.value)}
              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
            >
              <option value="">-- No Associate Linked --</option>
              {associates.map(assoc => (
                <option key={assoc.id} value={assoc.id}>
                  {assoc.firstName} {assoc.lastName} ({assoc.email})
                </option>
              ))}
            </select>
            <span className="text-[10px] text-on-surface-variant opacity-70">Linking sends cause list updates to this user's profile</span>
          </div>

          {/* State */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">State Location</label>
            <select
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
            >
              {allStates.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>

          {/* Court Complexes */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
              Monitored Court Complexes <span className="text-rose-500">*</span>
            </label>
            <div className="border border-outline-variant bg-surface-container-lowest rounded-lg p-3 max-h-36 overflow-y-auto flex flex-col gap-2">
              {courts.length > 0 ? (
                courts.map(court => (
                  <label key={court.court_code} className="flex items-center gap-3 cursor-pointer py-1 hover:bg-surface-container-low rounded px-1.5 transition">
                    <input
                      type="checkbox"
                      checked={selectedCourts.includes(court.court_code)}
                      onChange={() => handleCheckboxChange(court.court_code)}
                      className="rounded border-outline-variant text-primary focus:ring-primary/20 bg-surface w-4 h-4"
                    />
                    <span className="text-xs text-on-surface font-semibold">{court.court_name} ({court.court_code})</span>
                  </label>
                ))
              ) : (
                <span className="text-xs text-on-surface-variant">No court complexes available. Please add a court first.</span>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-outline-variant/30 pt-4 mt-2">
            <button
              type="button"
              onClick={closeAdvModal}
              className="px-4 py-2 text-xs font-bold text-on-surface-variant hover:text-primary transition bg-transparent border-none cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingAdv}
              className="bg-[#031635] hover:opacity-90 disabled:opacity-50 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center gap-1.5 border-none cursor-pointer"
            >
              {submittingAdv && <Loader2 size={12} className="animate-spin" />}
              {editingAdvocate ? 'Save Changes' : 'Register Advocate'}
            </button>
          </div>
        </form>
      </Modal>

      {/* COURT COMPLEX FORM MODAL */}
      <Modal 
        isOpen={isCourtModalOpen} 
        onClose={() => setIsCourtModalOpen(false)} 
        title="Add Court Complex"
        icon="globe"
      >
        {courtFormError && (
          <div className="bg-error/10 border border-error/20 text-error text-xs p-3 rounded-lg mb-4 font-semibold">
            {courtFormError}
          </div>
        )}

        <form onSubmit={handleSubmitCourtForm} className="flex flex-col gap-4">
          
          {/* Court Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
              Court Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={courtName}
              onChange={(e) => setCourtName(e.target.value)}
              placeholder="e.g. Bombay High Court"
              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
            />
          </div>

          {/* Court Code */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
              Unique Court Code <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={courtCode}
              onChange={(e) => setCourtCode(e.target.value)}
              placeholder="e.g. BHC"
              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition uppercase"
            />
            <span className="text-[10px] text-on-surface-variant opacity-70">Short uppercase tag identifying this court (e.g. SC, DHC, BHC)</span>
          </div>

          {/* Scrape Fallback Url */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
              Website URL / Scrape URL <span className="text-rose-500">*</span>
            </label>
            <input
              type="url"
              value={scrapeUrl}
              onChange={(e) => setScrapeUrl(e.target.value)}
              placeholder="e.g. https://bombayhighcourt.nic.in/causelist"
              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
            />
          </div>

          {/* State */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">State Location</label>
            <select
              value={courtState}
              onChange={(e) => setCourtState(e.target.value)}
              className="bg-surface border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
            >
              {allStates.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-3 border-t border-outline-variant/30 pt-4 mt-2">
            <button
              type="button"
              onClick={() => setIsCourtModalOpen(false)}
              className="px-4 py-2 text-xs font-bold text-on-surface-variant hover:text-primary transition bg-transparent border-none cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingCourt}
              className="bg-[#031635] hover:opacity-90 disabled:opacity-50 text-white font-bold py-2.5 px-5 rounded-lg transition text-xs flex items-center gap-1.5 border-none cursor-pointer"
            >
              {submittingCourt && <Loader2 size={12} className="animate-spin" />}
              Add Court Complex
            </button>
          </div>

        </form>
      </Modal>
    </>
  );
}
