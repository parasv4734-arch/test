"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Loader2, Plus, Edit2, Trash2, X, AlertTriangle,
  CheckCircle, Clock, Mail, Globe, Users,
  Settings, Database, Bell, ChevronDown, ChevronUp,
  Activity, Play, Wifi, WifiOff, RefreshCw, Scale
} from 'lucide-react';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { useToast } from '@/components/Toast';
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import HeaderStopwatch from "@/components/HeaderStopwatch";

const API_BASE = "http://127.0.0.1:8000";

function authFetch(url: string, token: string, opts: RequestInit = {}) {
  return fetch(`${API_BASE}${url}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
}

/* ────────────────────────────────────────────────────────── */
/* TAB: ADVOCATE REGISTRY                                     */
/* ────────────────────────────────────────────────────────── */
function AdvocateRegistryTab({ showToast, token }: { showToast: any; token: string }) {
  const [advocates, setAdvocates] = useState<any[]>([]);
  const [courts, setCourts] = useState<any[]>([]);
  const [associates, setAssociates] = useState<any[]>([]);
  const [loadingAdvs, setLoadingAdvs] = useState(true);
  const [loadingCourts, setLoadingCourts] = useState(true);
  const [emailTriggerTime, setEmailTriggerTime] = useState('17:00');
  const [additionalRecipients, setAdditionalRecipients] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [isAdvModalOpen, setIsAdvModalOpen] = useState(false);
  const [editingAdvocate, setEditingAdvocate] = useState<any | null>(null);
  const [fullName, setFullName] = useState('');
  const [stateName, setStateName] = useState('Delhi');
  const [selectedCourts, setSelectedCourts] = useState<string[]>([]);
  const [mappedAssociateId, setMappedAssociateId] = useState('');
  const [advFormError, setAdvFormError] = useState('');
  const [submittingAdv, setSubmittingAdv] = useState(false);
  const [isCourtModalOpen, setIsCourtModalOpen] = useState(false);
  const [courtName, setCourtName] = useState('');
  const [courtCode, setCourtCode] = useState('');
  const [scrapeUrl, setScrapeUrl] = useState('');
  const [courtState, setCourtState] = useState('Delhi');
  const [courtFormError, setCourtFormError] = useState('');
  const [submittingCourt, setSubmittingCourt] = useState(false);

  const allStates = ['Delhi', 'Maharashtra', 'Karnataka', 'West Bengal', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh'];

  const fetchAdvocates = useCallback(async () => {
    setLoadingAdvs(true);
    try {
      const res = await authFetch('/advocates/', token);
      if (res.ok) setAdvocates(await res.json());
    } catch {} finally { setLoadingAdvs(false); }
  }, [token]);

  const fetchCourts = useCallback(async () => {
    setLoadingCourts(true);
    try {
      const res = await authFetch('/courts/', token);
      if (res.ok) setCourts(await res.json());
    } catch {} finally { setLoadingCourts(false); }
  }, [token]);

  const fetchAssociates = useCallback(async () => {
    try {
      const res = await authFetch('/associates/', token);
      if (res.ok) setAssociates(await res.json());
    } catch {}
  }, [token]);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await authFetch('/court-settings', token);
      if (res.ok) {
        const d = await res.json();
        setEmailTriggerTime(d.email_trigger_time || '17:00');
        setAdditionalRecipients(d.additional_recipients || '');
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    fetchAdvocates();
    fetchCourts();
    fetchAssociates();
    fetchSettings();
  }, [fetchAdvocates, fetchCourts, fetchAssociates, fetchSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await authFetch('/court-settings', token, {
        method: 'PATCH',
        body: JSON.stringify({ email_trigger_time: emailTriggerTime, additional_recipients: additionalRecipients }),
      });
      if (!res.ok) throw new Error('Failed to save settings');
      showToast('Daily scheduler settings updated.', 'check_circle', 'success');
    } catch (err: any) { showToast(err.message, 'error', 'error'); }
    finally { setSavingSettings(false); }
  };

  const handleToggleAdvocate = async (adv: any) => {
    const next = !adv.is_active;
    setAdvocates(p => p.map(a => a.id === adv.id ? { ...a, is_active: next } : a));
    try {
      const res = await authFetch(`/advocates/${adv.id}`, token, { method: 'PATCH', body: JSON.stringify({ is_active: next }) });
      if (!res.ok) throw new Error();
      showToast(`Advocate ${adv.full_legal_name} updated.`);
    } catch {
      setAdvocates(p => p.map(a => a.id === adv.id ? { ...a, is_active: adv.is_active } : a));
      showToast('Failed to update advocate.', 'error', 'error');
    }
  };

  const handleDeleteAdvocate = async (adv: any) => {
    if (!window.confirm(`Delete advocate ${adv.full_legal_name}?`)) return;
    const prev = [...advocates];
    setAdvocates(p => p.filter(a => a.id !== adv.id));
    try {
      const res = await authFetch(`/advocates/${adv.id}`, token, { method: 'DELETE' });
      if (!res.ok && res.status !== 404) throw new Error();
      showToast(`Advocate ${adv.full_legal_name} deleted.`);
    } catch {
      setAdvocates(prev);
      showToast('Failed to delete advocate.', 'error', 'error');
    }
  };

  const openAdvModal = (adv: any = null) => {
    setEditingAdvocate(adv);
    setAdvFormError('');
    setFullName(adv ? adv.full_legal_name : '');
    setStateName(adv ? adv.state || 'Delhi' : 'Delhi');
    setSelectedCourts(adv ? adv.court_complexes || [] : []);
    setMappedAssociateId(adv ? adv.associate_id || '' : '');
    setIsAdvModalOpen(true);
  };

  const handleCheckboxChange = (code: string) => {
    setSelectedCourts(p => p.includes(code) ? p.filter(c => c !== code) : [...p, code]);
  };

  const handleSubmitAdvocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) { setAdvFormError('Full name required.'); return; }
    setSubmittingAdv(true);
    try {
      const payload = { full_legal_name: fullName, state: stateName, court_complexes: selectedCourts, associate_id: mappedAssociateId || null };
      const url = editingAdvocate ? `/advocates/${editingAdvocate.id}` : '/advocates/';
      const method = editingAdvocate ? 'PATCH' : 'POST';
      const res = await authFetch(url, token, { method, body: JSON.stringify(payload) });
      if (!res.ok) throw new Error('Save failed');
      showToast(editingAdvocate ? 'Advocate updated.' : 'Advocate registered.');
      setIsAdvModalOpen(false);
      fetchAdvocates();
    } catch (err: any) { setAdvFormError(err.message); }
    finally { setSubmittingAdv(false); }
  };

  const handleToggleCourt = async (court: any) => {
    const next = !court.is_supported;
    setCourts(p => p.map(c => c.id === court.id ? { ...c, is_supported: next } : c));
    try {
      const res = await authFetch(`/courts/${court.court_code}`, token, { method: 'PATCH', body: JSON.stringify({ is_supported: next }) });
      if (!res.ok) throw new Error();
      showToast(`${court.court_name} updated.`);
    } catch {
      setCourts(p => p.map(c => c.id === court.id ? { ...c, is_supported: court.is_supported } : c));
      showToast('Failed to update court.', 'error', 'error');
    }
  };

  const handleSubmitCourt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courtName || !courtCode || !scrapeUrl) { setCourtFormError('All fields required.'); return; }
    setSubmittingCourt(true);
    try {
      const res = await authFetch('/courts/', token, { method: 'POST', body: JSON.stringify({ court_name: courtName, court_code: courtCode.toUpperCase(), scrape_fallback_url: scrapeUrl, state: courtState }) });
      if (!res.ok) throw new Error('Failed to add court.');
      showToast('Court complex added.');
      setIsCourtModalOpen(false);
      fetchCourts();
    } catch (err: any) { setCourtFormError(err.message); }
    finally { setSubmittingCourt(false); }
  };

  return (
    <div className="space-y-6">
      {/* Scheduler settings */}
      <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-4 flex items-center gap-2"><Clock size={14} className="text-blue-500" />Daily Scheduler</h3>
        <form onSubmit={handleSaveSettings} className="flex flex-wrap gap-4 items-end">
          <div className="flex flex-col gap-1">
            <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Trigger Time</label>
            <input type="time" value={emailTriggerTime} onChange={e => setEmailTriggerTime(e.target.value)}
              className="border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none w-36" />
          </div>
          <div className="flex flex-col gap-1 flex-1 min-w-48">
            <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Recipient List (comma-separated)</label>
            <input type="text" value={additionalRecipients} onChange={e => setAdditionalRecipients(e.target.value)}
              placeholder="e.g. general@firm.com, admin@firm.com"
              className="border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none" />
          </div>
          <button type="submit" disabled={savingSettings}
            className="flex items-center gap-2 px-5 py-2 bg-[#031635] text-white rounded-lg text-xs font-bold transition hover:bg-slate-800 cursor-pointer border-none shadow-sm">
            {savingSettings && <Loader2 size={12} className="animate-spin" />} Save Settings
          </button>
        </form>
      </div>

      {/* Advocates */}
      <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2"><Users size={14} className="text-blue-500" />Firm Advocates</h3>
          <button onClick={() => openAdvModal()} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#031635] text-white rounded-lg text-xs font-bold transition hover:bg-slate-800 border-none cursor-pointer">
            <Plus size={12} /> Add Advocate
          </button>
        </div>
        {loadingAdvs ? <Loader2 className="animate-spin text-blue-500 mx-auto" size={20} /> : advocates.length === 0 ? (
          <p className="text-slate-400 text-xs text-center py-4">No advocates registered</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-outline-variant text-[#75777f]">
                  {['Name', 'State', 'Courts', 'Associate', 'Active', 'Actions'].map(h => (
                    <th key={h} className="px-3 py-2 text-xxs font-bold uppercase tracking-widest">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {advocates.map(adv => (
                  <tr key={adv.id} className="border-b border-outline-variant/40 hover:bg-slate-50 transition">
                    <td className="px-3 py-3 font-bold text-slate-800">{adv.full_legal_name}</td>
                    <td className="px-3 py-3 text-slate-500">{adv.state}</td>
                    <td className="px-3 py-3 text-slate-550">{(adv.court_complexes || []).join(', ') || '—'}</td>
                    <td className="px-3 py-3 text-slate-500">{associates.find(a => a.id === adv.associate_id)?.full_name || '—'}</td>
                    <td className="px-3 py-3">
                      <button onClick={() => handleToggleAdvocate(adv)}
                        className={`w-9 h-5 rounded-full relative transition-colors border-none cursor-pointer ${adv.is_active ? 'bg-green-600' : 'bg-slate-300'}`}>
                        <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${adv.is_active ? 'right-0.5' : 'left-0.5'}`} />
                      </button>
                    </td>
                    <td className="px-3 py-3 flex gap-2">
                      <button onClick={() => openAdvModal(adv)} className="p-1 text-slate-400 hover:text-blue-600 transition bg-transparent border-none cursor-pointer"><Edit2 size={12} /></button>
                      <button onClick={() => handleDeleteAdvocate(adv)} className="p-1 text-slate-400 hover:text-red-600 transition bg-transparent border-none cursor-pointer"><Trash2 size={12} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Supported Courts */}
      <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2"><Globe size={14} className="text-blue-500" />Supported Court complexes</h3>
          <button onClick={() => setIsCourtModalOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#bd8a12] hover:bg-[#a3760f] text-white rounded-lg text-xs font-bold transition border-none cursor-pointer">
            <Plus size={12} /> Add Court
          </button>
        </div>
        {loadingCourts ? <Loader2 className="animate-spin text-blue-500 mx-auto" size={20} /> : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {courts.map(c => (
              <div key={c.id} className="flex items-center justify-between bg-[#f5f3f6]/40 border border-outline-variant rounded-lg px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">{c.court_name}</p>
                  <p className="text-xxs text-slate-450 mt-0.5">{c.court_code} · {c.state}</p>
                </div>
                <button onClick={() => handleToggleCourt(c)}
                  className={`w-9 h-5 rounded-full relative transition-colors border-none cursor-pointer ${c.is_supported ? 'bg-green-600' : 'bg-slate-300'}`}>
                  <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${c.is_supported ? 'right-0.5' : 'left-0.5'}`} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ADVOCATE MODAL */}
      {isAdvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white border border-outline-variant rounded-xl w-full max-w-lg p-6 relative shadow-2xl">
            <button onClick={() => setIsAdvModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-655 transition bg-transparent border-none cursor-pointer"><X size={16} /></button>
            <h3 className="text-sm font-bold text-slate-850 uppercase mb-4">{editingAdvocate ? 'Edit Advocate' : 'Register Advocate'}</h3>
            {advFormError && <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg mb-4">{advFormError}</div>}
            <form onSubmit={handleSubmitAdvocate} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Full Legal Name *</label>
                <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Adv. Priya Sharma"
                  className="border border-outline-variant rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">State Location</label>
                <select value={stateName} onChange={e => setStateName(e.target.value)}
                  className="border border-outline-variant rounded-lg px-3 py-2 text-xs text-slate-755 focus:outline-none bg-white">
                  {allStates.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Courts Access</label>
                <div className="border border-outline-variant bg-[#f5f3f6]/40 rounded-lg p-3 max-h-32 overflow-y-auto flex flex-col gap-1.5">
                  {courts.map(c => (
                    <label key={c.court_code} className="flex items-center gap-2.5 cursor-pointer">
                      <input type="checkbox" checked={selectedCourts.includes(c.court_code)} onChange={() => handleCheckboxChange(c.court_code)}
                        className="rounded border-slate-350 text-blue-600 bg-slate-950 w-4 h-4" />
                      <span className="text-xs text-slate-700 font-medium">{c.court_name} ({c.court_code})</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Associate Mapping</label>
                <select value={mappedAssociateId} onChange={e => setMappedAssociateId(e.target.value)}
                  className="border border-outline-variant rounded-lg px-3 py-2 text-xs text-slate-755 focus:outline-none bg-white">
                  <option value="">— None —</option>
                  {associates.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                </select>
              </div>
              <div className="flex justify-end gap-2 border-t border-outline-variant/40 pt-4 mt-2">
                <button type="button" onClick={() => setIsAdvModalOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-450 hover:text-slate-700 transition bg-transparent border-none cursor-pointer">Cancel</button>
                <button type="submit" disabled={submittingAdv} className="flex items-center gap-2 px-5 py-2 bg-[#031635] text-white rounded-lg text-xs font-bold transition hover:bg-slate-800 cursor-pointer border-none">
                  {submittingAdv && <Loader2 size={12} className="animate-spin" />} {editingAdvocate ? 'Save Changes' : 'Register'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COURT MODAL */}
      {isCourtModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white border border-outline-variant rounded-xl w-full max-w-md p-6 relative shadow-2xl">
            <button onClick={() => setIsCourtModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-655 transition bg-transparent border-none cursor-pointer"><X size={16} /></button>
            <h3 className="text-sm font-bold text-slate-850 uppercase mb-4">Add Court complex</h3>
            {courtFormError && <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg mb-4">{courtFormError}</div>}
            <form onSubmit={handleSubmitCourt} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1"><label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Court Name *</label><input value={courtName} onChange={e => setCourtName(e.target.value)} placeholder="Bombay High Court" className="border border-outline-variant rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none" /></div>
              <div className="flex flex-col gap-1"><label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Court Code *</label><input value={courtCode} onChange={e => setCourtCode(e.target.value)} placeholder="BHC" className="border border-outline-variant rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none uppercase" /></div>
              <div className="flex flex-col gap-1"><label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Website URL *</label><input type="url" value={scrapeUrl} onChange={e => setScrapeUrl(e.target.value)} placeholder="https://bombayhighcourt.nic.in" className="border border-outline-variant rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none" /></div>
              <div className="flex flex-col gap-1"><label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">State complex</label><select value={courtState} onChange={e => setCourtState(e.target.value)} className="border border-outline-variant rounded-lg px-3 py-2 text-xs text-slate-755 focus:outline-none bg-white">{allStates.map(s => <option key={s}>{s}</option>)}</select></div>
              <div className="flex justify-end gap-2 border-t border-outline-variant/40 pt-4 mt-2">
                <button type="button" onClick={() => setIsCourtModalOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-450 hover:text-slate-700 transition bg-transparent border-none cursor-pointer">Cancel</button>
                <button type="submit" disabled={submittingCourt} className="flex items-center gap-2 px-5 py-2 bg-[#bd8a12] text-white rounded-lg text-xs font-bold transition hover:bg-[#a3760f] border-none cursor-pointer">
                  {submittingCourt && <Loader2 size={12} className="animate-spin" />} Add Court
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/* TAB: PIPELINE CONFIGURATION                                */
/* ────────────────────────────────────────────────────────── */
function PipelineConfigurationTab({ showToast, token }: { showToast: any; token: string }) {
  const [adapters, setAdapters] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [testLogs, setTestLogs] = useState<Record<string, string[]>>({});

  useEffect(() => {
    authFetch('/court-intelligence/adapters', token)
      .then(r => r.ok ? r.json() : [])
      .then(d => setAdapters(Array.isArray(d) ? d : []))
      .catch(() => setAdapters([]))
      .finally(() => setLoading(false));
  }, [token]);

  const handleTest = async (courtCode: string) => {
    setTesting(t => ({ ...t, [courtCode]: true }));
    setTestLogs(l => ({ ...l, [courtCode]: ['Launching browser adapter...', 'Connecting to e-courts portal...'] }));
    try {
      const res = await authFetch(`/court-intelligence/sync/court/${courtCode}`, token, { method: 'POST', body: JSON.stringify({ test: true }) });
      const d = await res.json().catch(() => ({}));
      setTestLogs(l => ({
        ...l,
        [courtCode]: [...(l[courtCode] || []), res.ok ? `✓ Test sync passed — ${d.urls_dispatched ?? 0} files found` : `✗ Test sync failed: ${d.detail || 'Connection Timeout'}`]
      }));
    } catch (e: any) {
      setTestLogs(l => ({ ...l, [courtCode]: [...(l[courtCode] || []), `✗ Connection Error: ${e.message}`] }));
    } finally {
      setTesting(t => ({ ...t, [courtCode]: false }));
    }
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-blue-500" /></div>;

  if (adapters.length === 0) return (
    <div className="text-center py-12 text-slate-400 bg-white border border-outline-variant/60 rounded-xl">
      <Wifi size={36} className="mx-auto mb-3 opacity-30 text-primary" />
      <p className="font-semibold text-sm text-[#1b1b1e]">No adapters configured</p>
      <p className="text-xs mt-1">Add supported courts in the registry tab</p>
    </div>
  );

  return (
    <div className="space-y-4">
      {adapters.map(adapter => (
        <div key={adapter.court_code} className="bg-white border border-outline-variant/60 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-slate-50 border border-outline-variant/60 flex items-center justify-center">
              <Scale size={18} className="text-slate-500" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="font-bold text-slate-800 text-sm">{adapter.court_name || adapter.court_code}</p>
                <span className="text-xxs px-2 py-0.5 bg-green-50 border border-green-200 text-green-700 rounded-full font-bold">
                  {adapter.is_active ? '✓ Active' : '✗ Inactive'}
                </span>
              </div>
              <div className="flex flex-wrap gap-3 mt-1.5 text-xxs text-slate-400">
                {adapter.last_success_at && <span>Last sync run success: {new Date(adapter.last_success_at).toLocaleString('en-IN')}</span>}
                {adapter.consecutive_failures > 0 && <span className="text-red-500">Failures: {adapter.consecutive_failures}</span>}
                {adapter.scrape_method && <span>Methodology: {adapter.scrape_method}</span>}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => handleTest(adapter.court_code)} disabled={testing[adapter.court_code]}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#031635] text-white rounded-lg text-xs font-bold transition hover:bg-slate-800 disabled:opacity-50 border-none cursor-pointer">
                {testing[adapter.court_code] ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                Test Adapter
              </button>
              <button onClick={() => setExpanded(e => ({ ...e, [adapter.court_code]: !e[adapter.court_code] }))}
                className="p-1.5 border border-outline-variant hover:bg-slate-100 text-slate-500 rounded-lg transition bg-white cursor-pointer">
                {expanded[adapter.court_code] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>
          </div>

          {testLogs[adapter.court_code] && (
            <div className="px-5 pb-3.5 bg-slate-950 border-t border-slate-900">
              <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 pt-3.5 mb-2">Live sync output</p>
              <div className="font-mono text-xs space-y-1 text-slate-350 leading-relaxed">
                {testLogs[adapter.court_code].map((log, idx) => (
                  <p key={idx} className={log.startsWith('✓') ? 'text-green-400' : log.startsWith('✗') ? 'text-red-400' : 'text-slate-450'}>{log}</p>
                ))}
                {testing[adapter.court_code] && <p className="text-slate-500 animate-pulse">Polling SSE log streams…</p>}
              </div>
            </div>
          )}

          {expanded[adapter.court_code] && (
            <div className="px-5 py-4 border-t border-outline-variant/40 bg-slate-50/20 space-y-4">
              <div>
                <p className="text-xxs font-bold uppercase tracking-widest text-[#75777f] mb-2">Capabilities</p>
                <div className="flex flex-wrap gap-4 text-xs">
                  {[['Daily Cause List', adapter.can_download_cause_list], ['Case Search', adapter.can_search_cases], ['Extracted Orders', adapter.can_download_orders]].map(([cap, val]) => (
                    <span key={cap} className={`flex items-center gap-1.5 font-semibold ${val ? 'text-green-600' : 'text-slate-400'}`}>
                      {val ? '✓' : '✗'} {cap}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5 max-w-sm">
                <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Rate limit (delay interval): {adapter.rate_limit_seconds || 2}s</label>
                <input type="range" min="0.5" max="10" step="0.5" defaultValue={adapter.rate_limit_seconds || 2}
                  className="w-full accent-[#031635]" />
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/* TAB: NOTIFICATION PREFERENCES                              */
/* ────────────────────────────────────────────────────────── */
function NotificationSettingsTab({ showToast, token }: { showToast: any; token: string }) {
  const [settings, setSettings] = useState({ daily_digest_time: '07:00', include_unmatched: false, cc_partner: false });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchNotifSettings = async () => {
      try {
        const res = await authFetch('/court-settings', token);
        if (res.ok) {
          const d = await res.json();
          if (d.notification_settings) {
            setSettings(d.notification_settings);
          }
        }
      } catch {}
    };
    fetchNotifSettings();
  }, [token]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await authFetch('/court-settings', token, { method: 'PATCH', body: JSON.stringify({ notification_settings: settings }) });
      if (!res.ok) throw new Error();
      showToast('Notification settings saved.', 'check_circle', 'success');
    } catch { showToast('Failed to save settings.', 'error', 'error'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-5 max-w-lg">
      <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm space-y-4">
        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2"><Bell size={14} className="text-blue-500" />Email digest</h3>
        <div className="flex flex-col gap-1">
          <label className="text-xxs font-bold uppercase tracking-widest text-[#75777f]">Daily Dispatch Time</label>
          <input type="time" value={settings.daily_digest_time} onChange={e => setSettings(s => ({ ...s, daily_digest_time: e.target.value }))}
            className="border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-slate-700 focus:outline-none w-36" />
        </div>
        {[['include_unmatched', 'Include unmatched cases in daily digest'], ['cc_partner', 'CC partner on all hearing alerts']].map(([key, label]) => (
          <label key={key} className="flex items-center justify-between cursor-pointer">
            <span className="text-xs text-slate-700 font-semibold">{label}</span>
            <button onClick={() => setSettings(s => ({ ...s, [key]: !s[key as keyof typeof settings] }))}
              className={`w-9 h-5 rounded-full relative transition-colors border-none cursor-pointer ${settings[key as keyof typeof settings] ? 'bg-[#031635]' : 'bg-slate-300'}`}>
              <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${settings[key as keyof typeof settings] ? 'right-0.5' : 'left-0.5'}`} />
            </button>
          </label>
        ))}
        <button onClick={save} disabled={saving}
          className="flex items-center gap-2 px-5 py-2 bg-[#031635] text-white rounded-lg text-xs font-bold transition hover:bg-slate-800 border-none cursor-pointer shadow-sm">
          {saving && <Loader2 size={12} className="animate-spin" />} Save Settings
        </button>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/* TAB: SEARCH & INDEX                                        */
/* ────────────────────────────────────────────────────────── */
function SearchIndexTab({ showToast, token }: { showToast: any; token: string }) {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [reindexing, setReindexing] = useState(false);

  useEffect(() => {
    authFetch('/court-intelligence/analytics', token)
      .then(r => r.ok ? r.json() : ({} as any))
      .then(d => setStats(d.stats || {}))
      .catch(() => setStats({}))
      .finally(() => setLoading(false));
  }, [token]);

  const handleReindex = async () => {
    if (!window.confirm('This will trigger a full background reindex. Continue?')) return;
    setReindexing(true);
    try {
      const res = await authFetch('/court-intelligence/search/reindex', token, { method: 'POST', body: '{}' });
      if (!res.ok) throw new Error('Reindex trigger failed');
      showToast('Reindexing job queued successfully.', 'database', 'success');
    } catch (e: any) { showToast(e.message, 'error', 'error'); }
    finally { setReindexing(false); }
  };

  return (
    <div className="space-y-5 max-w-xl">
      <div className="bg-white border border-outline-variant/60 rounded-xl p-5 shadow-sm">
        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2 mb-4"><Database size={14} className="text-blue-500" />Elastic/Full-text statistics</h3>
        {loading ? <Loader2 size={20} className="animate-spin text-blue-500 mx-auto" /> : (
          <div className="grid grid-cols-2 gap-3 text-xs mb-4">
            {[['Total Cases', stats?.total_cases ?? 0], ['Hearings', stats?.total_hearings ?? 0], ['Extracted Orders', stats?.orders_processed ?? 0]].map(([k, v]) => (
              <div key={k} className="bg-slate-50 border border-outline-variant rounded-lg p-3">
                <p className="text-slate-500 text-xxs font-bold uppercase tracking-widest">{k}</p>
                <p className="text-base font-bold text-slate-850 mt-1">{v}</p>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <button onClick={handleReindex} disabled={reindexing}
            className="flex items-center gap-1.5 px-4 py-2 bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 rounded-lg text-xs font-bold transition cursor-pointer">
            {reindexing ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Reindex Search Vectors
          </button>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/* MAIN CourtSettingsPage                                     */
/* ────────────────────────────────────────────────────────── */
export default function CourtSettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { token, role, initialized: authInitialized } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'advocates');

  const isCollapsed = uiInitialized ? sidebarCollapsed : false;

  useEffect(() => {
    initializeUI();
  }, [initializeUI]);

  useEffect(() => {
    if (authInitialized) {
      if (!token) {
        router.push('/login');
        return;
      }
      if (role !== 'ADMIN') {
        router.push('/dashboard');
        showToast('Access restricted to administrators.', 'shield_alert', 'error');
      }
    }
  }, [authInitialized, token, role, router, showToast]);

  const tabs = [
    { id: 'advocates', label: 'Advocate Registry', icon: <Users size={13} /> },
    { id: 'pipeline', label: 'Pipeline Config', icon: <Settings size={13} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={13} /> },
    { id: 'index', label: 'Search & Index', icon: <Database size={13} /> },
  ];

  if (!authInitialized || role !== 'ADMIN' || !token) return null;

  return (
    <>
      <header className={`fixed top-0 right-0 h-16 z-40 bg-surface border-b border-outline-variant flex justify-between items-center px-gutter shadow-sm transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm">
          <button
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs truncate">
            Court settings
          </h2>
        </div>
        <div className="flex items-center gap-md">
          <HeaderStopwatch />
          <div className="flex items-center gap-sm border-l border-outline-variant pl-md">
            <NotificationMenu />
            <ProfileMenu />
          </div>
        </div>
      </header>

      <main className={`mt-16 p-gutter h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        {/* Tab Header bar */}
        <div className="flex gap-xs mb-md border-b border-outline-variant pb-2 overflow-x-auto">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition bg-transparent border-none cursor-pointer ${activeTab === t.id ? 'bg-[#031635]/[0.06] text-[#031635]' : 'text-slate-500 hover:text-slate-800'}`}>
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content renders */}
        {activeTab === 'advocates' && <AdvocateRegistryTab showToast={showToast} token={token} />}
        {activeTab === 'pipeline' && <PipelineConfigurationTab showToast={showToast} token={token} />}
        {activeTab === 'notifications' && <NotificationSettingsTab showToast={showToast} token={token} />}
        {activeTab === 'index' && <SearchIndexTab showToast={showToast} token={token} />}
      </main>
    </>
  );
}
