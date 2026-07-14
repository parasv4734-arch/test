import React, { useState, useEffect } from 'react';
import {
  Loader2, Plus, Edit2, Trash2, X, AlertTriangle,
  CheckCircle, Clock, Mail, Globe, Users,
  Settings, Database, Bell, ChevronDown, ChevronUp,
  Activity, Play, Wifi, WifiOff, RefreshCw
} from 'lucide-react';

const API_BASE = 'http://127.0.0.1:8000';

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('lexdocx_token');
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
/* TAB: ADVOCATE REGISTRY (existing — lifted from CauseListConfig) */
/* ────────────────────────────────────────────────────────── */
function AdvocateRegistry({ showToast }) {
  const [advocates, setAdvocates] = useState([]);
  const [courts, setCourts] = useState([]);
  const [associates, setAssociates] = useState([]);
  const [loadingAdvs, setLoadingAdvs] = useState(true);
  const [loadingCourts, setLoadingCourts] = useState(true);
  const [emailTriggerTime, setEmailTriggerTime] = useState('17:00');
  const [additionalRecipients, setAdditionalRecipients] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [isAdvModalOpen, setIsAdvModalOpen] = useState(false);
  const [editingAdvocate, setEditingAdvocate] = useState(null);
  const [fullName, setFullName] = useState('');
  const [stateName, setStateName] = useState('Delhi');
  const [selectedCourts, setSelectedCourts] = useState([]);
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

  useEffect(() => {
    fetchAdvocates();
    fetchCourts();
    fetchAssociates();
    fetchSettings();
  }, []);

  const fetchAdvocates = async () => {
    setLoadingAdvs(true);
    try {
      const res = await authFetch('/advocates/');
      if (res.ok) setAdvocates(await res.json());
    } catch {} finally { setLoadingAdvs(false); }
  };

  const fetchCourts = async () => {
    setLoadingCourts(true);
    try {
      const res = await authFetch('/courts/');
      if (res.ok) setCourts(await res.json());
    } catch {} finally { setLoadingCourts(false); }
  };

  const fetchAssociates = async () => {
    try {
      const res = await authFetch('/associates/');
      if (res.ok) setAssociates(await res.json());
    } catch {}
  };

  const fetchSettings = async () => {
    try {
      const res = await authFetch('/court-settings');
      if (res.ok) {
        const d = await res.json();
        setEmailTriggerTime(d.email_trigger_time || '17:00');
        setAdditionalRecipients(d.additional_recipients || '');
      }
    } catch {}
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await authFetch('/court-settings', {
        method: 'PATCH',
        body: JSON.stringify({ email_trigger_time: emailTriggerTime, additional_recipients: additionalRecipients }),
      });
      if (!res.ok) throw new Error('Failed to save settings');
      showToast('Settings saved successfully.');
    } catch (err) { showToast(err.message, 'error'); }
    finally { setSavingSettings(false); }
  };

  const handleToggleAdvocate = async (adv) => {
    const next = !adv.is_active;
    setAdvocates(p => p.map(a => a.id === adv.id ? { ...a, is_active: next } : a));
    try {
      const res = await authFetch(`/advocates/${adv.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: next }) });
      if (!res.ok) throw new Error();
      showToast(`Advocate ${adv.full_legal_name} is now ${next ? 'Active' : 'Inactive'}.`);
    } catch {
      setAdvocates(p => p.map(a => a.id === adv.id ? { ...a, is_active: adv.is_active } : a));
      showToast('Failed to update advocate.', 'error');
    }
  };

  const handleDeleteAdvocate = async (adv) => {
    if (!window.confirm(`Delete advocate ${adv.full_legal_name}?`)) return;
    const prev = [...advocates];
    setAdvocates(p => p.filter(a => a.id !== adv.id));
    try {
      const res = await authFetch(`/advocates/${adv.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 404) throw new Error();
      showToast(`Advocate ${adv.full_legal_name} deleted.`);
    } catch {
      setAdvocates(prev);
      showToast('Failed to delete advocate.', 'error');
    }
  };

  const openAdvModal = (adv = null) => {
    setEditingAdvocate(adv);
    setAdvFormError('');
    setFullName(adv ? adv.full_legal_name : '');
    setStateName(adv ? adv.state_name || 'Delhi' : 'Delhi');
    setSelectedCourts(adv ? adv.court_complexes || [] : []);
    setMappedAssociateId(adv ? adv.mapped_associate_id || '' : '');
    setIsAdvModalOpen(true);
  };

  const handleCheckboxChange = (code) => {
    setSelectedCourts(p => p.includes(code) ? p.filter(c => c !== code) : [...p, code]);
  };

  const handleSubmitAdvocate = async (e) => {
    e.preventDefault();
    if (!fullName.trim()) { setAdvFormError('Full name required.'); return; }
    setSubmittingAdv(true);
    try {
      const payload = { full_legal_name: fullName, state_name: stateName, court_complexes: selectedCourts, mapped_associate_id: mappedAssociateId || null };
      const url = editingAdvocate ? `/advocates/${editingAdvocate.id}` : '/advocates/';
      const method = editingAdvocate ? 'PATCH' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      if (!res.ok) throw new Error('Save failed');
      showToast(editingAdvocate ? 'Advocate updated.' : 'Advocate registered.');
      setIsAdvModalOpen(false);
      fetchAdvocates();
    } catch (err) { setAdvFormError(err.message); }
    finally { setSubmittingAdv(false); }
  };

  const handleToggleCourt = async (court) => {
    const next = !court.is_supported;
    setCourts(p => p.map(c => c.id === court.id ? { ...c, is_supported: next } : c));
    try {
      const res = await authFetch(`/courts/${court.court_code}`, { method: 'PATCH', body: JSON.stringify({ is_supported: next }) });
      if (!res.ok) throw new Error();
      showToast(`${court.court_name} updated.`);
    } catch {
      setCourts(p => p.map(c => c.id === court.id ? { ...c, is_supported: court.is_supported } : c));
      showToast('Failed to update court.', 'error');
    }
  };

  const handleSubmitCourt = async (e) => {
    e.preventDefault();
    if (!courtName || !courtCode || !scrapeUrl) { setCourtFormError('All fields required.'); return; }
    setSubmittingCourt(true);
    try {
      const res = await authFetch('/courts/', { method: 'POST', body: JSON.stringify({ court_name: courtName, court_code: courtCode.toUpperCase(), scrape_fallback_url: scrapeUrl, state: courtState }) });
      if (!res.ok) throw new Error('Failed to add court.');
      showToast('Court added.');
      setIsCourtModalOpen(false);
      fetchCourts();
    } catch (err) { setCourtFormError(err.message); }
    finally { setSubmittingCourt(false); }
  };

  return (
    <div className="space-y-6">
      {/* Scheduler settings */}
      <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
        <h3 className="text-sm font-bold text-slate-200 mb-4 flex items-center gap-2"><Clock size={15} className="text-blue-400" />Daily Scheduler & Email</h3>
        <form onSubmit={handleSaveSettings} className="flex flex-wrap gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xxs font-bold uppercase tracking-widest text-slate-500">Trigger Time</label>
            <input type="time" value={emailTriggerTime} onChange={e => setEmailTriggerTime(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition" />
          </div>
          <div className="flex flex-col gap-1.5 flex-1 min-w-48">
            <label className="text-xxs font-bold uppercase tracking-widest text-slate-500">Additional Recipients (comma-separated)</label>
            <input type="text" value={additionalRecipients} onChange={e => setAdditionalRecipients(e.target.value)}
              placeholder="partner@firm.com, associate@firm.com"
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-600 transition" />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={savingSettings}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition">
              {savingSettings && <Loader2 size={13} className="animate-spin" />} Save Settings
            </button>
          </div>
        </form>
      </div>

      {/* Advocates */}
      <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2"><Users size={15} className="text-blue-400" />Firm Advocate Registry</h3>
          <button onClick={() => openAdvModal()} className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition">
            <Plus size={13} /> Add Advocate
          </button>
        </div>
        {loadingAdvs ? <Loader2 className="animate-spin text-blue-500 mx-auto" size={20} /> : advocates.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-4">No advocates registered</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800">
                  {['Name', 'State', 'Courts', 'Associate', 'Active', 'Actions'].map(h => (
                    <th key={h} className="text-left px-3 py-2 text-xxs font-bold uppercase tracking-widest text-slate-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {advocates.map(adv => (
                  <tr key={adv.id} className="border-b border-slate-800/40 hover:bg-slate-900/40 transition">
                    <td className="px-3 py-3 font-bold text-slate-200">{adv.full_legal_name}</td>
                    <td className="px-3 py-3 text-slate-400">{adv.state_name}</td>
                    <td className="px-3 py-3 text-slate-400">{(adv.court_complexes || []).join(', ') || '—'}</td>
                    <td className="px-3 py-3 text-slate-400">{associates.find(a => a.id === adv.mapped_associate_id)?.full_name || '—'}</td>
                    <td className="px-3 py-3">
                      <button onClick={() => handleToggleAdvocate(adv)}
                        className={`w-10 h-5 rounded-full relative transition-colors ${adv.is_active ? 'bg-green-600' : 'bg-slate-700'}`}>
                        <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${adv.is_active ? 'right-0.5' : 'left-0.5'}`} />
                      </button>
                    </td>
                    <td className="px-3 py-3 flex gap-2">
                      <button onClick={() => openAdvModal(adv)} className="p-1.5 text-slate-400 hover:text-blue-400 transition"><Edit2 size={13} /></button>
                      <button onClick={() => handleDeleteAdvocate(adv)} className="p-1.5 text-slate-400 hover:text-red-400 transition"><Trash2 size={13} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Courts */}
      <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2"><Globe size={15} className="text-blue-400" />Supported Courts</h3>
          <button onClick={() => setIsCourtModalOpen(true)} className="flex items-center gap-2 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition">
            <Plus size={13} /> Add Court
          </button>
        </div>
        {loadingCourts ? <Loader2 className="animate-spin text-blue-500 mx-auto" size={20} /> : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {courts.map(c => (
              <div key={c.id} className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-xl px-4 py-3">
                <div>
                  <p className="text-sm font-bold text-slate-200">{c.court_name}</p>
                  <p className="text-xxs text-slate-500 mt-0.5">{c.court_code} · {c.state}</p>
                </div>
                <button onClick={() => handleToggleCourt(c)}
                  className={`w-10 h-5 rounded-full relative transition-colors ${c.is_supported ? 'bg-green-600' : 'bg-slate-700'}`}>
                  <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${c.is_supported ? 'right-0.5' : 'left-0.5'}`} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ADVOCATE MODAL */}
      {isAdvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl w-full max-w-lg p-6 relative shadow-2xl">
            <button onClick={() => setIsAdvModalOpen(false)} className="absolute top-4 right-4 text-slate-500 hover:text-slate-300 transition"><X size={18} /></button>
            <h3 className="text-lg font-bold text-slate-100 mb-4">{editingAdvocate ? 'Edit Advocate' : 'Register Advocate'}</h3>
            {advFormError && <div className="bg-red-950/30 border border-red-900/60 text-red-300 text-xs p-3 rounded-xl mb-4">{advFormError}</div>}
            <form onSubmit={handleSubmitAdvocate} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-400">Full Legal Name *</label>
                <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Adv. Priya Sharma"
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-600 transition" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-400">State</label>
                <select value={stateName} onChange={e => setStateName(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition">
                  {allStates.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-400">Court Complexes</label>
                <div className="border border-slate-700 bg-slate-900/50 rounded-xl p-3 max-h-32 overflow-y-auto flex flex-col gap-2">
                  {courts.map(c => (
                    <label key={c.court_code} className="flex items-center gap-3 cursor-pointer py-0.5">
                      <input type="checkbox" checked={selectedCourts.includes(c.court_code)} onChange={() => handleCheckboxChange(c.court_code)}
                        className="rounded border-slate-700 text-blue-600 bg-slate-950 w-4 h-4" />
                      <span className="text-xs text-slate-300">{c.court_name} ({c.court_code})</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-400">Mapped Associate</label>
                <select value={mappedAssociateId} onChange={e => setMappedAssociateId(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition">
                  <option value="">— None —</option>
                  {associates.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                </select>
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-800 pt-4">
                <button type="button" onClick={() => setIsAdvModalOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-200 transition">Cancel</button>
                <button type="submit" disabled={submittingAdv} className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition">
                  {submittingAdv && <Loader2 size={12} className="animate-spin" />} {editingAdvocate ? 'Save Changes' : 'Register'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COURT MODAL */}
      {isCourtModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl w-full max-w-md p-6 relative shadow-2xl">
            <button onClick={() => setIsCourtModalOpen(false)} className="absolute top-4 right-4 text-slate-500 hover:text-slate-300 transition"><X size={18} /></button>
            <h3 className="text-lg font-bold text-slate-100 mb-4">Add Court Integration</h3>
            {courtFormError && <div className="bg-red-950/30 border border-red-900/60 text-red-300 text-xs p-3 rounded-xl mb-4">{courtFormError}</div>}
            <form onSubmit={handleSubmitCourt} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5"><label className="text-xs font-bold text-slate-400">Court Name *</label><input value={courtName} onChange={e => setCourtName(e.target.value)} placeholder="Bombay High Court" className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-600 transition" /></div>
              <div className="flex flex-col gap-1.5"><label className="text-xs font-bold text-slate-400">Court Code *</label><input value={courtCode} onChange={e => setCourtCode(e.target.value)} placeholder="BHC" className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-200 uppercase placeholder-slate-600 focus:outline-none focus:border-blue-600 transition" /></div>
              <div className="flex flex-col gap-1.5"><label className="text-xs font-bold text-slate-400">Website URL *</label><input type="url" value={scrapeUrl} onChange={e => setScrapeUrl(e.target.value)} placeholder="https://bombayhighcourt.nic.in" className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-600 transition" /></div>
              <div className="flex flex-col gap-1.5"><label className="text-xs font-bold text-slate-400">State</label><select value={courtState} onChange={e => setCourtState(e.target.value)} className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition">{allStates.map(s => <option key={s}>{s}</option>)}</select></div>
              <div className="flex justify-end gap-3 border-t border-slate-800 pt-4">
                <button type="button" onClick={() => setIsCourtModalOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-200 transition">Cancel</button>
                <button type="submit" disabled={submittingCourt} className="flex items-center gap-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition">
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
/* TAB: PIPELINE CONFIGURATION                              */
/* ────────────────────────────────────────────────────────── */
function PipelineConfiguration({ showToast }) {
  const [adapters, setAdapters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});
  const [testing, setTesting] = useState({});
  const [testLogs, setTestLogs] = useState({});

  useEffect(() => {
    authFetch('/court-intelligence/adapters')
      .then(r => r.ok ? r.json() : [])
      .then(d => setAdapters(Array.isArray(d) ? d : []))
      .catch(() => setAdapters([]))
      .finally(() => setLoading(false));
  }, []);

  const handleTest = async (courtCode) => {
    setTesting(t => ({ ...t, [courtCode]: true }));
    setTestLogs(l => ({ ...l, [courtCode]: ['Launching browser...', 'Connecting to court portal...'] }));
    try {
      const res = await authFetch(`/court-intelligence/sync/court/${courtCode}`, { method: 'POST', body: JSON.stringify({ test: true }) });
      const d = await res.json().catch(() => ({}));
      setTestLogs(l => ({ ...l, [courtCode]: [...(l[courtCode] || []), res.ok ? `✓ Test passed — ${d.urls_dispatched ?? 0} URLs found` : `✗ Test failed: ${d.detail || 'Unknown error'}`] }));
    } catch (e) {
      setTestLogs(l => ({ ...l, [courtCode]: [...(l[courtCode] || []), `✗ Error: ${e.message}`] }));
    } finally {
      setTesting(t => ({ ...t, [courtCode]: false }));
    }
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-blue-500" /></div>;

  if (adapters.length === 0) return (
    <div className="text-center py-12 text-slate-500">
      <Wifi size={36} className="mx-auto mb-3 opacity-30" />
      <p className="font-semibold text-sm">No adapters configured</p>
      <p className="text-xs mt-1">Configure courts in the Advocate Registry tab first</p>
    </div>
  );

  return (
    <div className="space-y-4">
      {adapters.map(adapter => (
        <div key={adapter.court_code} className="bg-slate-900/50 border border-slate-800/60 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-blue-950/60 border border-blue-800/40 flex items-center justify-center">
              <Scale size={18} className="text-blue-400" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="font-bold text-slate-200 text-sm">{adapter.court_name || adapter.court_code}</p>
                <span className="text-xxs px-2 py-0.5 bg-green-950/50 border border-green-800/50 text-green-300 rounded-lg font-bold">
                  {adapter.is_active ? '✓ Active' : '✗ Inactive'}
                </span>
              </div>
              <div className="flex flex-wrap gap-3 mt-1 text-xxs text-slate-500">
                {adapter.last_success_at && <span>Last Success: {new Date(adapter.last_success_at).toLocaleString('en-IN')}</span>}
                {adapter.consecutive_failures > 0 && <span className="text-red-400">Failures: {adapter.consecutive_failures}</span>}
                {adapter.scrape_method && <span>Method: {adapter.scrape_method}</span>}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => handleTest(adapter.court_code)} disabled={testing[adapter.court_code]}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition">
                {testing[adapter.court_code] ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                Test Now
              </button>
              <button onClick={() => setExpanded(e => ({ ...e, [adapter.court_code]: !e[adapter.court_code] }))}
                className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 rounded-xl transition">
                {expanded[adapter.court_code] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>
          </div>

          {/* Test logs */}
          {testLogs[adapter.court_code] && (
            <div className="px-5 pb-3 bg-slate-950/50 border-t border-slate-800/40">
              <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 pt-3 mb-2">Test Output</p>
              <div className="font-mono text-xs space-y-1">
                {testLogs[adapter.court_code].map((log, i) => (
                  <p key={i} className={log.startsWith('✓') ? 'text-green-400' : log.startsWith('✗') ? 'text-red-400' : 'text-slate-400'}>{log}</p>
                ))}
                {testing[adapter.court_code] && <p className="text-slate-500 animate-pulse">Running…</p>}
              </div>
            </div>
          )}

          {/* Capabilities + expanded settings */}
          {expanded[adapter.court_code] && (
            <div className="px-5 py-4 border-t border-slate-800/40 space-y-4">
              <div>
                <p className="text-xxs font-bold uppercase tracking-widest text-slate-500 mb-2">Capabilities</p>
                <div className="flex flex-wrap gap-3 text-xs">
                  {[['Cause List Download', adapter.can_download_cause_list], ['Case Search', adapter.can_search_cases], ['Order Download', adapter.can_download_orders]].map(([cap, enabled]) => (
                    <span key={cap} className={`flex items-center gap-1.5 ${enabled ? 'text-green-400' : 'text-slate-600'}`}>
                      {enabled ? '✓' : '✗'} {cap}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xxs font-bold uppercase tracking-widest text-slate-500">Rate Limit (seconds between requests): {adapter.rate_limit_seconds || 2}s</label>
                <input type="range" min="0.5" max="10" step="0.5" defaultValue={adapter.rate_limit_seconds || 2}
                  className="w-full accent-blue-500 bg-slate-800 rounded-full h-1" />
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/* TAB: NOTIFICATION SETTINGS                               */
/* ────────────────────────────────────────────────────────── */
function NotificationSettings({ showToast }) {
  const [settings, setSettings] = useState({ daily_digest_time: '17:00', additional_recipients: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    authFetch('/court-settings')
      .then(r => r.ok ? r.json() : {})
      .then(d => {
        setSettings({
          daily_digest_time: d.email_trigger_time || '17:00',
          additional_recipients: d.additional_recipients || ''
        });
      })
      .catch(() => {});
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await authFetch('/court-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          email_trigger_time: settings.daily_digest_time,
          additional_recipients: settings.additional_recipients
        })
      });
      if (!res.ok) throw new Error();
      showToast('Notification settings saved.');
    } catch { showToast('Failed to save.', 'error'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-5 max-w-lg">
      <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2"><Bell size={15} className="text-blue-400" />Email Settings</h3>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-slate-400">Daily Digest Time</label>
          <input type="time" value={settings.daily_digest_time} onChange={e => setSettings(s => ({ ...s, daily_digest_time: e.target.value }))}
            className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition w-36" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-slate-400">Additional Recipients (comma separated emails)</label>
          <input type="text" value={settings.additional_recipients} onChange={e => setSettings(s => ({ ...s, additional_recipients: e.target.value }))}
            placeholder="e.g. partner@firm.com, admin@firm.com"
            className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-600 transition w-full" />
        </div>
        <button onClick={save} disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition">
          {saving && <Loader2 size={13} className="animate-spin" />} Save
        </button>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/* TAB: SEARCH & INDEX (admin only)                         */
/* ────────────────────────────────────────────────────────── */
function SearchIndex({ showToast }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reindexing, setReindexing] = useState(false);

  useEffect(() => {
    authFetch('/court-intelligence/analytics')
      .then(r => r.ok ? r.json() : {})
      .then(d => setStats(d.stats || {}))
      .catch(() => setStats({}))
      .finally(() => setLoading(false));
  }, []);

  const handleReindex = async () => {
    if (!window.confirm('This will rebuild all search indices. This is a heavy operation. Continue?')) return;
    setReindexing(true);
    try {
      const res = await authFetch('/court-intelligence/search/reindex', { method: 'POST', body: '{}' });
      if (!res.ok) throw new Error('Reindex failed');
      showToast('Reindex started in background.');
    } catch (e) { showToast(e.message, 'error'); }
    finally { setReindexing(false); }
  };

  return (
    <div className="space-y-5 max-w-xl">
      <div className="bg-slate-900/50 border border-slate-800/60 rounded-2xl p-5">
        <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2 mb-4"><Database size={15} className="text-blue-400" />Index Statistics</h3>
        {loading ? <Loader2 size={20} className="animate-spin text-blue-500 mx-auto" /> : (
          <div className="grid grid-cols-2 gap-3 text-xs mb-4">
            {[['Total Cases', stats?.total_cases ?? '—'], ['Hearings Indexed', stats?.total_hearings ?? '—'], ['Orders Indexed', stats?.orders_processed ?? '—']].map(([k, v]) => (
              <div key={k} className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                <p className="text-slate-500 text-xxs font-bold uppercase tracking-widest">{k}</p>
                <p className="text-lg font-bold text-white mt-1">{v}</p>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-3">
          <button onClick={handleReindex} disabled={reindexing}
            className="flex items-center gap-2 px-4 py-2 bg-red-950/50 border border-red-800/50 hover:bg-red-950/80 disabled:opacity-50 text-red-300 rounded-xl text-sm font-bold transition">
            {reindexing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Reindex All
          </button>
          <button className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-bold transition">
            <Activity size={13} /> Rebuild Search Vectors
          </button>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/* MAIN CourtSettings PAGE                                  */
/* ────────────────────────────────────────────────────────── */
export default function CourtSettings() {
  const [activeTab, setActiveTab] = useState('advocates');
  const [toast, setToast] = useState(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  const tabs = [
    { id: 'advocates', label: 'Advocate Registry', icon: <Users size={14} /> },
    { id: 'pipeline', label: 'Pipeline Config', icon: <Settings size={14} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={14} /> },
    { id: 'index', label: 'Search & Index', icon: <Database size={14} /> },
  ];

  return (
    <div className="flex-1 bg-[#070b13] p-6 md:p-8 overflow-y-auto max-h-screen text-slate-100">

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] border px-4 py-3 rounded-xl shadow-2xl text-sm font-semibold flex items-center gap-2 ${
          toast.type === 'success' ? 'bg-green-950/90 border-green-700 text-green-200' : 'bg-red-950/90 border-red-700 text-red-200'
        }`}>
          {toast.type === 'success' ? <CheckCircle size={15} className="text-green-400" /> : <AlertTriangle size={15} className="text-red-400" />}
          {toast.message}
        </div>
      )}

      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400">
          Court Intelligence Settings
        </h1>
        <p className="text-xs text-slate-500 mt-1">Configure advocates, pipeline adapters, notifications and search indices</p>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 mb-6 bg-slate-900/60 border border-slate-800 rounded-2xl p-1.5 flex-wrap">
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${activeTab === tab.id ? 'bg-blue-600/20 text-blue-300 border border-blue-800/50' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'}`}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'advocates' && <AdvocateRegistry showToast={showToast} />}
      {activeTab === 'pipeline' && <PipelineConfiguration showToast={showToast} />}
      {activeTab === 'notifications' && <NotificationSettings showToast={showToast} />}
      {activeTab === 'index' && <SearchIndex showToast={showToast} />}
    </div>
  );
}
