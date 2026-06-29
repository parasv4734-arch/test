import React, { useState, useEffect } from 'react';
import { 
  Loader2, Plus, Edit2, Trash2, X, AlertTriangle, 
  CheckCircle, HelpCircle, Clock, Mail, Globe, Users 
} from 'lucide-react';

const API_BASE = "http://localhost:8000";

export default function CauseListConfig() {
  const [advocates, setAdvocates] = useState([]);
  const [courts, setCourts] = useState([]);
  const [associates, setAssociates] = useState([]);
  
  // Settings State
  const [emailTriggerTime, setEmailTriggerTime] = useState('17:00');
  const [additionalRecipients, setAdditionalRecipients] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [loadingAdvs, setLoadingAdvs] = useState(true);
  const [loadingCourts, setLoadingCourts] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  // Advocate Modal State
  const [isAdvModalOpen, setIsAdvModalOpen] = useState(false);
  const [editingAdvocate, setEditingAdvocate] = useState(null);
  const [fullName, setFullName] = useState('');
  const [stateName, setStateName] = useState('Delhi');
  const [selectedCourts, setSelectedCourts] = useState([]);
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

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  const fetchAdvocates = async () => {
    setLoadingAdvs(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/advocates/`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to fetch advocates list.");
      const data = await res.json();
      setAdvocates(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingAdvs(false);
    }
  };

  const fetchCourts = async () => {
    setLoadingCourts(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/courts/`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to fetch supported courts.");
      const data = await res.json();
      setCourts(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingCourts(false);
    }
  };

  const fetchAssociates = async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/associates/`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setAssociates(data);
      }
    } catch (err) {
      console.error("Failed to fetch associates list", err);
    }
  };

  const fetchSettings = async () => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/court-settings`, {
        headers: { "Authorization": `Bearer ${token}` }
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
    fetchAdvocates();
    fetchCourts();
    fetchAssociates();
    fetchSettings();
  }, []);

  // Save scheduler settings
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const token = localStorage.getItem("lexdocx_token");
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
      showToast("Daily scheduler and recipient settings saved successfully.");
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // Advocate Toggle Active state
  const handleToggleAdvocate = async (adv) => {
    const originalStatus = adv.is_active;
    const updatedStatus = !originalStatus;

    setAdvocates(prev => prev.map(a => a.id === adv.id ? { ...a, is_active: updatedStatus } : a));

    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/advocates/${adv.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ is_active: updatedStatus })
      });
      if (!res.ok) throw new Error("Failed to toggle advocate active status.");
      showToast(`Advocate ${adv.full_legal_name} is now ${updatedStatus ? 'Active' : 'Inactive'}.`, 'success');
    } catch (err) {
      setAdvocates(prev => prev.map(a => a.id === adv.id ? { ...a, is_active: originalStatus } : a));
      showToast(err.message, 'error');
    }
  };

  // Delete Advocate
  const handleDeleteAdvocate = async (adv) => {
    if (!window.confirm(`Are you sure you want to delete advocate ${adv.full_legal_name}?`)) return;

    const previousAdvs = [...advocates];
    setAdvocates(prev => prev.filter(a => a.id !== adv.id));

    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/advocates/${adv.id}`, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok && res.status !== 404) {
        throw new Error("Failed to delete advocate.");
      }
      showToast(`Advocate ${adv.full_legal_name} has been deleted successfully.`);
    } catch (err) {
      setAdvocates(previousAdvs);
      showToast(err.message, 'error');
    }
  };

  // Open Modal for Add/Edit Advocate
  const openAdvModal = (adv = null) => {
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

  const handleCheckboxChange = (courtCode) => {
    setSelectedCourts(prev => 
      prev.includes(courtCode) 
        ? prev.filter(c => c !== courtCode) 
        : [...prev, courtCode]
    );
  };

  // Submit Advocate Form
  const handleSubmitAdvForm = async (e) => {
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
      const token = localStorage.getItem("lexdocx_token");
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

      showToast(editingAdvocate ? "Advocate updated successfully." : "Advocate registered successfully.");
      closeAdvModal();
      fetchAdvocates();
    } catch (err) {
      setAdvFormError(err.message);
    } finally {
      setSubmittingAdv(false);
    }
  };

  // Submit Court Form
  const handleSubmitCourtForm = async (e) => {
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
      const token = localStorage.getItem("lexdocx_token");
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

      showToast("Court complex added successfully.");
      setIsCourtModalOpen(false);
      setCourtName('');
      setCourtCode('');
      setScrapeUrl('');
      fetchCourts();
    } catch (err) {
      setCourtFormError(err.message);
    } finally {
      setSubmittingCourt(false);
    }
  };

  // Toggle Court Supported status
  const handleToggleCourt = async (court) => {
    const originalStatus = court.is_supported;
    const updatedStatus = !originalStatus;

    setCourts(prev => prev.map(c => c.id === court.id ? { ...c, is_supported: updatedStatus } : c));

    try {
      const token = localStorage.getItem("lexdocx_token");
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

      showToast(`Court integration for ${court.court_name} updated successfully.`);
    } catch (err) {
      setCourts(prev => prev.map(c => c.id === court.id ? { ...c, is_supported: originalStatus } : c));
      showToast(err.message, 'error');
    }
  };

  const defaultStates = ["Delhi", "Maharashtra", "Karnataka", "West Bengal", "Tamil Nadu", "Telangana", "Uttar Pradesh"];
  const uniqueCourtStates = Array.from(new Set(courts.map(c => c.state))).filter(Boolean);
  const allStates = Array.from(new Set([...defaultStates, ...uniqueCourtStates]));

  // Helper to extract initials
  const getInitials = (name) => {
    if (!name) return "—";
    return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  };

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

      {/* Page Header */}
      <div className="max-w-6xl mx-auto border-b border-slate-800 pb-6 mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight">
            Court Board & Sync Settings
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Configure automated daily scheduler timing, recipient lists, supported court complexes, and active firm advocates.
          </p>
        </div>
      </div>

      {error && (
        <div className="max-w-6xl mx-auto bg-red-950/40 border border-red-900 text-red-300 p-4 rounded-xl mb-6">
          {error}
        </div>
      )}

      <div className="max-w-6xl mx-auto flex flex-col gap-8">
        
        {/* SECTION 1: SCHEDULER & EMAIL CONFIG */}
        <section className="bg-slate-900/30 border border-slate-850 rounded-2xl p-6 shadow-xl backdrop-blur-xl">
          <div className="flex items-center gap-3 mb-6 border-b border-slate-800/60 pb-4">
            <Clock className="text-blue-400" size={22} />
            <div>
              <h2 className="text-lg font-bold text-slate-100">Scheduler & Daily Digest Timing</h2>
              <p className="text-xs text-slate-500">Set the daily execution time and recipient parameters for tomorrow's schedule digest.</p>
            </div>
          </div>
          
          <form onSubmit={handleSaveSettings} className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                Daily Email Send Time (Asia/Kolkata)
              </label>
              <input
                type="time"
                value={emailTriggerTime}
                onChange={(e) => setEmailTriggerTime(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition font-mono"
              />
            </div>
            
            <div className="flex flex-col gap-2 md:col-span-1">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Mail size={12} className="text-slate-400" /> Additional Recipients (CC)
              </label>
              <input
                type="text"
                value={additionalRecipients}
                onChange={(e) => setAdditionalRecipients(e.target.value)}
                placeholder="e.g. partner@firm.com, clerk@firm.com"
                className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={savingSettings}
                className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-2.5 px-5 rounded-lg transition text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30"
              >
                {savingSettings && <Loader2 size={14} className="animate-spin" />}
                Save Settings
              </button>
            </div>
          </form>
          <div className="mt-3 text-[10px] text-slate-500 font-semibold uppercase tracking-wider">
            Note: Emails will be automatically dispatched daily at the specified time to all advocates matched with tomorrow's hearings, alongside any additional recipients listed.
          </div>
        </section>

        {/* BOTTOM GRID: COURTS & ADVOCATES */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* SECTION 2: COURTS REGISTRY */}
          <section className="lg:col-span-5 bg-slate-900/30 border border-slate-850 rounded-2xl p-6 shadow-xl backdrop-blur-xl flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-6 border-b border-slate-800/60 pb-4">
                <div className="flex items-center gap-2.5">
                  <Globe className="text-indigo-400" size={20} />
                  <div>
                    <h2 className="text-lg font-bold text-slate-100">Court Complexes</h2>
                    <p className="text-[10px] text-slate-500">Custom scrape links and supports</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsCourtModalOpen(true)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-750 font-semibold p-2 rounded-lg transition text-xs flex items-center gap-1"
                >
                  <Plus size={14} /> Add Court
                </button>
              </div>

              {loadingCourts ? (
                <div className="flex justify-center items-center py-10">
                  <Loader2 className="text-indigo-500 animate-spin" size={24} />
                </div>
              ) : courts.length > 0 ? (
                <div className="flex flex-col gap-3 max-h-[420px] overflow-y-auto pr-1">
                  {courts.map((court) => (
                    <div 
                      key={court.id}
                      className="bg-slate-950/40 border border-slate-850 rounded-xl p-3.5 flex items-center justify-between gap-4 hover:border-slate-800 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-200 text-xs sm:text-sm truncate">{court.court_name}</span>
                          <span className="bg-indigo-950/60 border border-indigo-900/40 text-indigo-400 text-[9px] font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0">
                            {court.court_code}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">{court.state}</p>
                      </div>
                      
                      <button
                        onClick={() => handleToggleCourt(court)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none shrink-0 ${
                          court.is_supported ? 'bg-indigo-600' : 'bg-slate-800'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                            court.is_supported ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-slate-950/20 border border-slate-850 rounded-xl py-10 text-center">
                  <p className="text-slate-500 text-xs">No court complexes registered.</p>
                </div>
              )}
            </div>
          </section>

          {/* SECTION 3: ADVOCATES REGISTRY */}
          <section className="lg:col-span-7 bg-slate-900/30 border border-slate-850 rounded-2xl p-6 shadow-xl backdrop-blur-xl">
            <div className="flex justify-between items-center mb-6 border-b border-slate-800/60 pb-4">
              <div className="flex items-center gap-2.5">
                <Users className="text-blue-400" size={20} />
                <div>
                  <h2 className="text-lg font-bold text-slate-100">Advocate Registry</h2>
                  <p className="text-[10px] text-slate-500">Attorneys monitored for daily cause list matches</p>
                </div>
              </div>
              <button
                onClick={() => openAdvModal()}
                className="bg-blue-600 hover:bg-blue-500 text-white font-semibold py-1.5 px-3 rounded-lg flex items-center gap-1.5 transition text-xs shadow-md shadow-blue-900/20"
              >
                <Plus size={14} /> Add Advocate
              </button>
            </div>

            {loadingAdvs ? (
              <div className="flex justify-center items-center py-12">
                <Loader2 className="text-blue-500 animate-spin" size={28} />
              </div>
            ) : advocates.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[420px] overflow-y-auto pr-1">
                {advocates.map((adv) => (
                  <div 
                    key={adv.id}
                    className="bg-slate-950/40 border border-slate-850 rounded-xl p-4 flex flex-col justify-between hover:border-slate-800 transition"
                  >
                    <div>
                      <div className="flex justify-between items-start mb-2.5">
                        <div className="min-w-0">
                          <h3 className="font-bold text-slate-200 text-sm truncate">{adv.full_legal_name}</h3>
                          <span className="text-[9px] text-slate-500 font-semibold uppercase tracking-wider mt-0.5">{adv.state}</span>
                        </div>
                        <button
                          onClick={() => handleToggleAdvocate(adv)}
                          className={`relative inline-flex h-4.5 w-8 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            adv.is_active ? 'bg-blue-600' : 'bg-slate-800'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                              adv.is_active ? 'translate-x-3.5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      {/* Associated User */}
                      {adv.associate_name ? (
                        <div className="flex items-center gap-1.5 mt-2 bg-slate-900/60 p-1.5 rounded-lg border border-slate-850">
                          <div className="w-5 h-5 rounded-full bg-blue-950/80 border border-blue-900/40 flex items-center justify-center text-[8px] font-bold text-blue-400 shrink-0">
                            {getInitials(adv.associate_name)}
                          </div>
                          <div className="min-w-0 text-[10px]">
                            <p className="text-slate-300 font-semibold truncate leading-tight">{adv.associate_name}</p>
                            <p className="text-slate-500 truncate leading-none">{adv.associate_email}</p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[10px] text-slate-550 italic mt-2">No associate linked</p>
                      )}

                      {/* Court Complex Pills */}
                      <div className="flex flex-wrap gap-1 mt-3">
                        {adv.court_complexes && adv.court_complexes.map(code => (
                          <span key={code} className="bg-slate-900 border border-slate-800 text-slate-400 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">
                            {code}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex justify-end gap-1.5 border-t border-slate-900/50 mt-4 pt-2.5">
                      <button
                        onClick={() => openAdvModal(adv)}
                        className="p-1 hover:bg-slate-800 rounded text-slate-500 hover:text-slate-300 transition"
                        title="Edit Advocate"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() => handleDeleteAdvocate(adv)}
                        className="p-1 hover:bg-red-950/20 rounded text-slate-655 hover:text-red-400 transition"
                        title="Delete Advocate"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-slate-950/20 border border-slate-850 rounded-xl py-12 text-center">
                <p className="text-slate-500 text-xs">No advocates registered. Register one to monitor listings.</p>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* ADVOCATE REGISTRY FORM MODAL */}
      {isAdvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-950 border border-slate-850 rounded-2xl w-full max-w-md p-6 relative shadow-2xl">
            
            <button 
              onClick={closeAdvModal}
              className="absolute top-4 right-4 p-1 text-slate-500 hover:text-slate-300 transition"
            >
              <X size={18} />
            </button>

            <h3 className="text-lg font-bold text-slate-100 mb-2">
              {editingAdvocate ? 'Edit Registered Advocate' : 'Register New Advocate'}
            </h3>
            <p className="text-xs text-slate-500 mb-5">
              Specify advocate parameters for crawler matching and notifications.
            </p>

            {advFormError && (
              <div className="bg-red-950/30 border border-red-900/60 text-red-300 text-xs p-3 rounded-lg mb-4">
                {advFormError}
              </div>
            )}

            <form onSubmit={handleSubmitAdvForm} className="flex flex-col gap-4">
              
              {/* Full Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Full Legal Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Adv. John Doe"
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition"
                />
                <span className="text-[9px] text-slate-500">Name as it appears on cause list PDFs</span>
              </div>

              {/* Associate Link Dropdown */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">Link Firm Associate</label>
                <select
                  value={mappedAssociateId}
                  onChange={(e) => setMappedAssociateId(e.target.value)}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                >
                  <option value="">-- Select Associate (Optional) --</option>
                  {associates.map(assoc => (
                    <option key={assoc.id} value={assoc.id}>
                      {assoc.firstName} {assoc.lastName} ({assoc.email})
                    </option>
                  ))}
                </select>
                <span className="text-[9px] text-slate-500">Associates are automatically emailed matched listings</span>
              </div>

              {/* State */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">State complex Complex</label>
                <select
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                >
                  {allStates.map(st => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              {/* Court Complexes */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Active Court Complexes <span className="text-red-500">*</span>
                </label>
                <div className="border border-slate-850 bg-slate-900/50 rounded-lg p-3 max-h-32 overflow-y-auto flex flex-col gap-2">
                  {courts.length > 0 ? (
                    courts.map(court => (
                      <label key={court.court_code} className="flex items-center gap-3.5 cursor-pointer py-1 hover:bg-slate-900/30 rounded px-1.5 transition">
                        <input
                          type="checkbox"
                          checked={selectedCourts.includes(court.court_code)}
                          onChange={() => handleCheckboxChange(court.court_code)}
                          className="rounded border-slate-850 text-blue-600 focus:ring-blue-500 bg-slate-950 w-4 h-4"
                        />
                        <span className="text-xs text-slate-300 font-semibold">{court.court_name} ({court.court_code})</span>
                      </label>
                    ))
                  ) : (
                    <span className="text-xs text-slate-550">No supported courts loaded.</span>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-850 pt-4 mt-2">
                <button
                  type="button"
                  onClick={closeAdvModal}
                  className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-200 transition bg-transparent border-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAdv}
                  className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-2 px-5 rounded-lg transition text-xs flex items-center gap-1.5"
                >
                  {submittingAdv && <Loader2 size={12} className="animate-spin" />}
                  {editingAdvocate ? 'Save Changes' : 'Register Advocate'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* COURT COMPLEX FORM MODAL */}
      {isCourtModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-950 border border-slate-850 rounded-2xl w-full max-w-md p-6 relative shadow-2xl">
            
            <button 
              onClick={() => setIsCourtModalOpen(false)}
              className="absolute top-4 right-4 p-1 text-slate-500 hover:text-slate-300 transition"
            >
              <X size={18} />
            </button>

            <h3 className="text-lg font-bold text-slate-100 mb-2">
              Add Court Integration
            </h3>
            <p className="text-xs text-slate-500 mb-5">
              Add a new court complex with its unique code and crawler fallback website.
            </p>

            {courtFormError && (
              <div className="bg-red-950/30 border border-red-900/60 text-red-300 text-xs p-3 rounded-lg mb-4">
                {courtFormError}
              </div>
            )}

            <form onSubmit={handleSubmitCourtForm} className="flex flex-col gap-4">
              
              {/* Court Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Court Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={courtName}
                  onChange={(e) => setCourtName(e.target.value)}
                  placeholder="e.g. Bombay High Court"
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition"
                />
              </div>

              {/* Court Code */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Unique Court Code (e.g. BHC, SC, DHC) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={courtCode}
                  onChange={(e) => setCourtCode(e.target.value)}
                  placeholder="e.g. BHC"
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition uppercase"
                />
              </div>

              {/* Scrape Fallback Url */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Website URL / Scrape URL <span className="text-red-500">*</span>
                </label>
                <input
                  type="url"
                  value={scrapeUrl}
                  onChange={(e) => setScrapeUrl(e.target.value)}
                  placeholder="https://bombayhighcourt.nic.in/causelist"
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 placeholder-slate-650 focus:outline-none focus:border-blue-500 transition"
                />
              </div>

              {/* State */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">State Location</label>
                <select
                  value={courtState}
                  onChange={(e) => setCourtState(e.target.value)}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                >
                  {allStates.map(st => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-850 pt-4 mt-2">
                <button
                  type="button"
                  onClick={() => setIsCourtModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-200 transition bg-transparent border-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCourt}
                  className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold py-2 px-5 rounded-lg transition text-xs flex items-center gap-1.5"
                >
                  {submittingCourt && <Loader2 size={12} className="animate-spin" />}
                  Add Court Complex
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
