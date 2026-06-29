import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosInstance from '../api/axiosInstance';
import {
  BookOpen, Database, Zap, BarChart2, CheckCircle, XCircle, Edit3,
  Download, Play, RefreshCw, ChevronDown, ChevronUp, Filter, Search,
  AlertTriangle, Star, Tag, FileText, Shield, Cpu, Plus, X, Sparkles, Info, ArrowRight
} from 'lucide-react';

const TABS = ['Knowledge Base', 'Training', 'Prompts', 'Analytics'];
const TAB_ICONS = [BookOpen, Database, Zap, BarChart2];

export default function ResearchAdmin() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(0);

  // ── KB State ──
  const [kbStats, setKbStats] = useState({ total: 0, verified: 0, training_approved: 0, avg_quality_score: 0 });
  const [kbEntries, setKbEntries] = useState([]);
  const [kbSearch, setKbSearch] = useState('');
  const [kbFilters, setKbFilters] = useState({ is_verified: '', area_of_law: '', jurisdiction: '' });
  const [kbLoading, setKbLoading] = useState(false);
  const [expandedKb, setExpandedKb] = useState(null);
  const [kbView, setKbView] = useState('list'); // 'list' | 'outputs' | 'add'
  const [outputs, setOutputs] = useState([]);
  const [manualForm, setManualForm] = useState({ entry_type:'CaseLaw', title:'', citation:'', court:'', area_of_law:'', sub_topic:'', jurisdiction:'SupremeCourt', headnotes:'', ratio_decidendi:'', obiter_dicta:'', key_principles:'', statutory_provisions:'', tags:'' });
  const [manualSaving, setManualSaving] = useState(false);

  // ── Training State ──
  const [datasets, setDatasets] = useState([]);
  const [selectedDataset, setSelectedDataset] = useState(null);
  const [pairs, setPairs] = useState([]);
  const [trainingLoading, setTrainingLoading] = useState(false);
  const [newDatasetForm, setNewDatasetForm] = useState({ name: '', research_type: 'CaseLaw', description: '' });
  const [showNewDataset, setShowNewDataset] = useState(false);

  // ── Prompt State ──
  const [prompts, setPrompts] = useState([]);
  const [showNewPrompt, setShowNewPrompt] = useState(false);
  const [newPromptForm, setNewPromptForm] = useState({
    version_tag: '', research_type: 'CaseLaw', system_prompt: '', mode_prompts: '{}', changelog: '', performance_notes: ''
  });

  // ── Analytics State ──
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // ── Fetch helpers ──
  const fetchKB = useCallback(async () => {
    setKbLoading(true);
    try {
      const params = { search: kbSearch };
      if (kbFilters.is_verified !== '') params.is_verified = kbFilters.is_verified === 'true';
      if (kbFilters.area_of_law) params.area_of_law = kbFilters.area_of_law;
      if (kbFilters.jurisdiction) params.jurisdiction = kbFilters.jurisdiction;
      const { data } = await axiosInstance.get('/research/knowledge-base/', { params });
      setKbStats({ total: data.total, verified: data.verified, training_approved: data.training_approved, avg_quality_score: data.avg_quality_score });
      setKbEntries(data.entries);
    } catch (e) { console.error(e); }
    setKbLoading(false);
  }, [kbSearch, kbFilters]);

  const fetchOutputs = useCallback(async () => {
    try { const { data } = await axiosInstance.get('/research/outputs/'); setOutputs(data); } catch(e){ console.error(e); }
  }, []);

  const fetchDatasets = useCallback(async () => {
    try {
      const { data } = await axiosInstance.get('/research/training/datasets/');
      setDatasets(data);
    } catch (e) { console.error(e); }
  }, []);

  const fetchPairs = useCallback(async (datasetId) => {
    try {
      const { data } = await axiosInstance.get(`/research/training/datasets/${datasetId}/pairs`);
      setPairs(data);
    } catch (e) { console.error(e); }
  }, []);

  const fetchPrompts = useCallback(async () => {
    try {
      const { data } = await axiosInstance.get('/research/prompts/');
      setPrompts(data);
    } catch (e) { console.error(e); }
  }, []);

  const fetchAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const { data } = await axiosInstance.get('/research/analytics/');
      setAnalytics(data);
    } catch (e) { console.error(e); }
    setAnalyticsLoading(false);
  }, []);

  useEffect(() => {
    if (activeTab === 0) { fetchKB(); fetchOutputs(); }
    else if (activeTab === 1) fetchDatasets();
    else if (activeTab === 2) fetchPrompts();
    else if (activeTab === 3) fetchAnalytics();
  }, [activeTab, fetchKB, fetchDatasets, fetchPrompts, fetchAnalytics]);

  useEffect(() => {
    if (selectedDataset) fetchPairs(selectedDataset.id);
  }, [selectedDataset, fetchPairs]);

  // ── KB Actions ──
  const extractOutput = async (id) => {
    try { await axiosInstance.post('/research/outputs/' + id + '/extract-to-kb'); setTimeout(() => { fetchKB(); fetchOutputs(); }, 1500); } catch(e){ console.error(e); }
  };

  const saveManual = async () => {
    if (!manualForm.title.trim()) return alert('Title is required.');
    setManualSaving(true);
    try {
      const payload = { ...manualForm, key_principles: manualForm.key_principles.split(',').map(x=>x.trim()).filter(Boolean), statutory_provisions: manualForm.statutory_provisions.split(',').map(x=>x.trim()).filter(Boolean), tags: manualForm.tags.split(',').map(x=>x.trim()).filter(Boolean) };
      await axiosInstance.post('/research/knowledge-base/manual', payload);
      setManualForm({ entry_type:'CaseLaw', title:'', citation:'', court:'', area_of_law:'', sub_topic:'', jurisdiction:'SupremeCourt', headnotes:'', ratio_decidendi:'', obiter_dicta:'', key_principles:'', statutory_provisions:'', tags:'' });
      setKbView('list'); fetchKB();
    } catch(e){ console.error(e); }
    setManualSaving(false);
  };

  const verifyKbEntry = async (id) => {
    try {
      await axiosInstance.post(`/research/knowledge-base/${id}/verify`, { corrections: {} });
      fetchKB();
    } catch (e) { console.error(e); }
  };

  const approveKbForTraining = async (id) => {
    try {
      await axiosInstance.post(`/research/knowledge-base/${id}/approve-training`);
      fetchKB();
    } catch (e) { console.error(e); }
  };

  // ── Training Actions ──
  const createDataset = async () => {
    try {
      await axiosInstance.post('/research/training/datasets/', newDatasetForm);
      setShowNewDataset(false);
      setNewDatasetForm({ name: '', research_type: 'CaseLaw', description: '' });
      fetchDatasets();
    } catch (e) { console.error(e); }
  };

  const generateFromKB = async (datasetId) => {
    const aol = prompt('Enter area of law (e.g. Contract Law):');
    if (!aol) return;
    try {
      setTrainingLoading(true);
      const { data } = await axiosInstance.post(`/research/training/datasets/${datasetId}/generate-from-kb`, { area_of_law: aol });
      alert(`Generated ${data.generated} training pairs.`);
      fetchPairs(datasetId);
      fetchDatasets();
    } catch (e) { console.error(e); }
    setTrainingLoading(false);
  };

  const reviewPair = async (pairId, action, correction = null) => {
    try {
      await axiosInstance.patch(`/research/training/pairs/${pairId}/review`, { action, correction });
      if (selectedDataset) fetchPairs(selectedDataset.id);
    } catch (e) { console.error(e); }
  };

  const exportDataset = async (datasetId) => {
    const fmt = prompt('Export format: JSONL, Alpaca, ShareGPT', 'JSONL');
    if (!fmt) return;
    try {
      await axiosInstance.post(`/research/training/datasets/${datasetId}/export`, { export_format: fmt });
      const link = document.createElement('a');
      link.href = `/api/research/training/datasets/${datasetId}/download`;
      link.download = 'dataset.jsonl';
      link.click();
    } catch (e) { console.error(e); }
  };

  // ── Prompt Actions ──
  const activatePrompt = async (id) => {
    try {
      await axiosInstance.post(`/research/prompts/${id}/activate`);
      fetchPrompts();
    } catch (e) { console.error(e); }
  };

  const createPrompt = async () => {
    try {
      let parsed;
      try { parsed = JSON.parse(newPromptForm.mode_prompts); } catch { alert('mode_prompts must be valid JSON'); return; }
      await axiosInstance.post('/research/prompts/', { ...newPromptForm, mode_prompts: parsed });
      setShowNewPrompt(false);
      fetchPrompts();
    } catch (e) { console.error(e); }
  };

  // ── Quality badge ──
  const QualityBadge = ({ score }) => {
    const color = score >= 0.8 ? '#22c55e' : score >= 0.5 ? '#f59e0b' : '#ef4444';
    return <span style={{ background: color + '22', color, border: `1px solid ${color}44`, padding: '2px 8px', borderRadius: 12, fontSize: 12, fontWeight: 700 }}>{(score * 100).toFixed(0)}%</span>;
  };

  const StatusBadge = ({ label, color }) => (
    <span style={{ background: color + '22', color, border: `1px solid ${color}44`, padding: '2px 8px', borderRadius: 12, fontSize: 11, fontWeight: 600 }}>{label}</span>
  );

  return (
    <div style={{ background: '#0c0f1a', minHeight: '100vh', color: '#e2e8f0', fontFamily: 'Inter, sans-serif' }}>
      {/* Header */}
      <div style={{ background: 'linear-gradient(135deg, #1a1f35 0%, #0f1628 100%)', borderBottom: '1px solid #1e293b', padding: '20px 32px', display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ width: 40, height: 40, background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Shield size={20} color="#fff" />
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, background: 'linear-gradient(135deg, #a5b4fc, #c4b5fd)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            Research Admin Panel
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>Knowledge Base · Training Pipeline · Prompt Management · Analytics</p>
        </div>
        <button onClick={() => navigate('/legal-research')} style={{ marginLeft: 'auto', background: '#1e293b', border: '1px solid #334155', color: '#94a3b8', padding: '8px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 13 }}>
          ← Back to Research
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, padding: '16px 32px 0', borderBottom: '1px solid #1e293b' }}>
        {TABS.map((tab, i) => {
          const Icon = TAB_ICONS[i];
          return (
            <button key={tab} onClick={() => setActiveTab(i)} style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '10px 20px', border: 'none', borderRadius: '8px 8px 0 0', cursor: 'pointer', fontSize: 14, fontWeight: 600, transition: 'all 0.2s',
              background: activeTab === i ? '#1e293b' : 'transparent',
              color: activeTab === i ? '#a5b4fc' : '#64748b',
              borderBottom: activeTab === i ? '2px solid #6366f1' : '2px solid transparent'
            }}>
              <Icon size={15} /> {tab}
            </button>
          );
        })}
      </div>

      <div style={{ padding: '24px 32px' }}>

        {/* ══════════════ KNOWLEDGE BASE TAB ══════════════ */}
        {activeTab === 0 && (
          <div>
            {/* Stats */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
              {[
                { label: 'Total Entries', val: kbStats.total, icon: BookOpen, color: '#6366f1' },
                { label: 'Verified', val: kbStats.verified, icon: CheckCircle, color: '#22c55e' },
                { label: 'Training Ready', val: kbStats.training_approved, icon: Cpu, color: '#8b5cf6' },
                { label: 'Avg Quality', val: (kbStats.avg_quality_score * 100).toFixed(0) + '%', icon: Star, color: '#f59e0b' }
              ].map(s => (
                <div key={s.label} style={{ background: '#131929', border: '1px solid #1e293b', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ width: 40, height: 40, background: s.color + '22', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <s.icon size={18} color={s.color} />
                  </div>
                  <div>
                    <div style={{ fontSize: 24, fontWeight: 800, color: '#f8fafc' }}>{s.val}</div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>{s.label}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* How it works banner */}
            <div style={{ background: '#6366f111', border: '1px solid #6366f133', borderRadius: 10, padding: '11px 16px', marginBottom: 16, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <Info size={15} color="#818cf8" style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.6 }}>
                <strong style={{ color: '#a5b4fc' }}>How to populate the KB:</strong>
                {' '}Go to a research session → chat with AI → use <em>Compile Output</em> to create a summary/brief → come back here and click <strong style={{ color: '#e2e8f0' }}>Extract from Outputs</strong>. Or use <strong style={{ color: '#e2e8f0' }}>Add Manually</strong> to type a case/statute directly. Once added, Verify and Approve entries for training use.
              </div>
            </div>

            {/* Sub-nav */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 18, alignItems: 'center', flexWrap: 'wrap' }}>
              {[
                { k: 'list', l: `📚 KB Entries (${kbStats.total})` },
                { k: 'outputs', l: `📄 Extract from Outputs (${outputs.length})` },
                { k: 'add', l: '✏️ Add Manually' }
              ].map(v => (
                <button key={v.k} onClick={() => setKbView(v.k)} style={{ padding: '7px 14px', border: '1px solid', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, background: kbView === v.k ? '#6366f122' : 'transparent', borderColor: kbView === v.k ? '#6366f1' : '#1e293b', color: kbView === v.k ? '#a5b4fc' : '#64748b' }}>{v.l}</button>
              ))}
              {kbView === 'list' && (
                <>
                  <div style={{ flex: 1 }} />
                  <div style={{ position: 'relative' }}>
                    <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#475569' }} />
                    <input value={kbSearch} onChange={e => setKbSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && fetchKB()} placeholder="Search KB..." style={{ background: '#131929', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '8px 12px 8px 30px', fontSize: 13, width: 200 }} />
                  </div>
                  <button onClick={fetchKB} style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '8px 16px', cursor: 'pointer', fontSize: 13 }}>Search</button>
                </>
              )}
            </div>

            {/* ── View: KB List ── */}
            {kbView === 'list' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {kbEntries.length === 0 && !kbLoading && (
                  <div style={{ textAlign: 'center', padding: 48, background: '#131929', borderRadius: 12, border: '1px dashed #1e293b' }}>
                    <BookOpen size={36} color="#1e293b" style={{ marginBottom: 10 }} />
                    <div style={{ color: '#475569', marginBottom: 6 }}>Knowledge base is empty</div>
                    <div style={{ color: '#334155', fontSize: 12, marginBottom: 16 }}>Start by extracting from research outputs, or add entries manually.</div>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                      <button onClick={() => setKbView('outputs')} style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '9px 18px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>📄 Extract from Outputs</button>
                      <button onClick={() => setKbView('add')} style={{ background: '#1e293b', border: 'none', color: '#94a3b8', borderRadius: 8, padding: '9px 18px', cursor: 'pointer', fontSize: 13 }}>✏️ Add Manually</button>
                    </div>
                  </div>
                )}

              {kbEntries.map(entry => (
                <div key={entry.id} style={{ background: '#131929', border: '1px solid ' + (entry.is_verified ? '#22c55e44' : '#1e293b'), borderRadius: 12, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 20px', cursor: 'pointer' }} onClick={() => setExpandedKb(expandedKb === entry.id ? null : entry.id)}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#e2e8f0', marginBottom: 4 }}>{entry.title}</div>
                      <div style={{ fontSize: 12, color: '#64748b', display: 'flex', gap: 12 }}>
                        {entry.citation && <span>📋 {entry.citation}</span>}
                        {entry.court && <span>🏛 {entry.court}</span>}
                        {entry.area_of_law && <span>⚖️ {entry.area_of_law}</span>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      {entry.quality_score != null && <QualityBadge score={entry.quality_score} />}
                      {entry.is_verified ? <StatusBadge label="Verified" color="#22c55e" /> : <StatusBadge label="Unverified" color="#f59e0b" />}
                      {entry.training_approved && <StatusBadge label="Training ✓" color="#8b5cf6" />}
                      {expandedKb === entry.id ? <ChevronUp size={16} color="#64748b" /> : <ChevronDown size={16} color="#64748b" />}
                    </div>
                  </div>
                  {expandedKb === entry.id && (
                    <div style={{ borderTop: '1px solid #1e293b', padding: '16px 20px' }}>
                      {entry.headnotes && <div style={{ marginBottom: 12 }}><div style={{ fontSize: 11, color: '#6366f1', fontWeight: 700, textTransform: 'uppercase', marginBottom: 4 }}>Headnotes</div><div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.6 }}>{entry.headnotes}</div></div>}
                      {entry.ratio_decidendi && <div style={{ marginBottom: 12 }}><div style={{ fontSize: 11, color: '#22c55e', fontWeight: 700, textTransform: 'uppercase', marginBottom: 4 }}>Ratio Decidendi</div><div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.6 }}>{entry.ratio_decidendi}</div></div>}
                      {entry.key_principles?.length > 0 && <div style={{ marginBottom: 12 }}><div style={{ fontSize: 11, color: '#f59e0b', fontWeight: 700, textTransform: 'uppercase', marginBottom: 6 }}>Key Principles</div><div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{entry.key_principles.map((p, i) => <span key={i} style={{ background: '#f59e0b11', border: '1px solid #f59e0b33', color: '#fbbf24', padding: '3px 10px', borderRadius: 20, fontSize: 12 }}>{p}</span>)}</div></div>}
                      {entry.tags?.length > 0 && <div style={{ marginBottom: 16, display: 'flex', gap: 6, flexWrap: 'wrap' }}>{entry.tags.map((t, i) => <span key={i} style={{ background: '#6366f111', border: '1px solid #6366f133', color: '#a5b4fc', padding: '2px 8px', borderRadius: 20, fontSize: 11 }}>#{t}</span>)}</div>}
                      <div style={{ display: 'flex', gap: 10 }}>
                        {!entry.is_verified && (
                          <button onClick={() => verifyKbEntry(entry.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#22c55e22', border: '1px solid #22c55e44', color: '#22c55e', borderRadius: 8, padding: '7px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                            <CheckCircle size={14} /> Verify
                          </button>
                        )}
                        {entry.is_verified && !entry.training_approved && (
                          <button onClick={() => approveKbForTraining(entry.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#8b5cf622', border: '1px solid #8b5cf644', color: '#a78bfa', borderRadius: 8, padding: '7px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                            <Cpu size={14} /> Approve for Training
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

            {/* ── View: Extract from Outputs ── */}
            {kbView === 'outputs' && (
              <div>
                <div style={{ fontSize: 13, color: '#64748b', marginBottom: 14 }}>
                  These are compiled research outputs (summaries, memos, briefs) from your sessions. Click <strong style={{ color: '#e2e8f0' }}>Extract to KB</strong> to analyse and save legal precedents from them.
                </div>
                {outputs.length === 0 && (
                  <div style={{ textAlign: 'center', padding: 48, background: '#131929', borderRadius: 12, border: '1px dashed #1e293b' }}>
                    <FileText size={36} color="#1e293b" style={{ marginBottom: 10 }} />
                    <div style={{ color: '#475569', marginBottom: 6 }}>No research outputs yet</div>
                    <div style={{ color: '#334155', fontSize: 12, marginBottom: 14 }}>Go to a session → chat → use <strong>Compile Output</strong> to generate a summary or brief.</div>
                    <button onClick={() => navigate('/legal-research')} style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '9px 18px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>Go to Research →</button>
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {outputs.map(o => (
                    <div key={o.id} style={{ background: '#131929', border: '1px solid #1e293b', borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>{o.title || o.output_type}</div>
                        <div style={{ fontSize: 12, color: '#475569' }}>From: <span style={{ color: '#64748b' }}>{o.session_title}</span> · {new Date(o.created_at).toLocaleDateString()}</div>
                        {o.content_preview && <div style={{ fontSize: 12, color: '#334155', marginTop: 4, fontStyle: 'italic' }}>{o.content_preview}...</div>}
                      </div>
                      <div style={{ flexShrink: 0, display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ background: '#6366f118', color: '#6366f1', border: '1px solid #6366f133', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600 }}>{o.output_type}</span>
                        {o.kb_extracted
                          ? <span style={{ background: '#22c55e18', color: '#22c55e', border: '1px solid #22c55e33', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600 }}>✓ Extracted</span>
                          : <button onClick={() => extractOutput(o.id)} style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '7px 14px', cursor: 'pointer', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                              <Sparkles size={12} /> Extract
                            </button>
                        }
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── View: Manual Add Form ── */}
            {kbView === 'add' && (
              <div style={{ maxWidth: 680 }}>
                <div style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>Directly add a case, statute, or principle to the Knowledge Base.</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Entry Type</label>
                    <select value={manualForm.entry_type} onChange={e => setManualForm(f => ({ ...f, entry_type: e.target.value }))} style={{ background: '#0c0f1a', border: '1px solid #1e293b', color: '#94a3b8', borderRadius: 8, padding: '9px 12px', fontSize: 13, width: '100%' }}>
                      {['CaseLaw', 'Statute', 'Constitutional', 'Regulation', 'Commentary'].map(t => <option key={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Jurisdiction</label>
                    <select value={manualForm.jurisdiction} onChange={e => setManualForm(f => ({ ...f, jurisdiction: e.target.value }))} style={{ background: '#0c0f1a', border: '1px solid #1e293b', color: '#94a3b8', borderRadius: 8, padding: '9px 12px', fontSize: 13, width: '100%' }}>
                      {['SupremeCourt', 'HighCourt', 'DistrictCourt', 'NCLAT', 'NCLT', 'AllIndianCourts'].map(j => <option key={j}>{j}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Title *</label>
                  <input value={manualForm.title} onChange={e => setManualForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Maneka Gandhi v. Union of India" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Citation</label>
                    <input value={manualForm.citation} onChange={e => setManualForm(f => ({ ...f, citation: e.target.value }))} placeholder="AIR 1978 SC 597" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Court</label>
                    <input value={manualForm.court} onChange={e => setManualForm(f => ({ ...f, court: e.target.value }))} placeholder="Supreme Court of India" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Area of Law</label>
                    <input value={manualForm.area_of_law} onChange={e => setManualForm(f => ({ ...f, area_of_law: e.target.value }))} placeholder="Constitutional Law" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Sub-topic</label>
                    <input value={manualForm.sub_topic} onChange={e => setManualForm(f => ({ ...f, sub_topic: e.target.value }))} placeholder="Article 21" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Headnotes</label>
                  <textarea value={manualForm.headnotes} onChange={e => setManualForm(f => ({ ...f, headnotes: e.target.value }))} placeholder="Brief summary of what this case decided..." rows={3} style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, resize: 'vertical', boxSizing: 'border-box' }} />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Ratio Decidendi</label>
                  <textarea value={manualForm.ratio_decidendi} onChange={e => setManualForm(f => ({ ...f, ratio_decidendi: e.target.value }))} placeholder="The binding legal principle..." rows={3} style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, resize: 'vertical', boxSizing: 'border-box' }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Key Principles (comma sep.)</label>
                    <input value={manualForm.key_principles} onChange={e => setManualForm(f => ({ ...f, key_principles: e.target.value }))} placeholder="Due process, Natural justice" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Statutory Provisions</label>
                    <input value={manualForm.statutory_provisions} onChange={e => setManualForm(f => ({ ...f, statutory_provisions: e.target.value }))} placeholder="Article 21, Article 14" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Tags</label>
                    <input value={manualForm.tags} onChange={e => setManualForm(f => ({ ...f, tags: e.target.value }))} placeholder="fundamental-rights" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={saveManual} disabled={manualSaving} style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '9px 20px', cursor: 'pointer', fontSize: 13, fontWeight: 600, opacity: manualSaving ? 0.6 : 1 }}>
                    {manualSaving ? 'Saving...' : '+ Save to KB'}
                  </button>
                  <button onClick={() => setKbView('list')} style={{ background: '#1e293b', border: 'none', color: '#94a3b8', borderRadius: 8, padding: '9px 16px', cursor: 'pointer', fontSize: 13 }}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════════════ TRAINING TAB ══════════════ */}
        {activeTab === 1 && (
          <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 24 }}>
            {/* Dataset List */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0' }}>Datasets</div>
                <button onClick={() => setShowNewDataset(true)} style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '6px 14px', cursor: 'pointer', fontSize: 13 }}>
                  <Plus size={14} /> New
                </button>
              </div>
              {showNewDataset && (
                <div style={{ background: '#131929', border: '1px solid #334155', borderRadius: 12, padding: 16, marginBottom: 12 }}>
                  <input value={newDatasetForm.name} onChange={e => setNewDatasetForm(f => ({ ...f, name: e.target.value }))} placeholder="Dataset name" style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 6, padding: '8px 10px', fontSize: 13, marginBottom: 8, boxSizing: 'border-box' }} />
                  <select value={newDatasetForm.research_type} onChange={e => setNewDatasetForm(f => ({ ...f, research_type: e.target.value }))} style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#94a3b8', borderRadius: 6, padding: '8px 10px', fontSize: 13, marginBottom: 8 }}>
                    {['CaseLaw', 'Statutory', 'Constitutional', 'Compliance', 'ContractDrafting', 'DueDiligence'].map(t => <option key={t}>{t}</option>)}
                  </select>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={createDataset} style={{ flex: 1, background: '#6366f1', border: 'none', color: '#fff', borderRadius: 6, padding: '8px', cursor: 'pointer', fontSize: 13 }}>Create</button>
                    <button onClick={() => setShowNewDataset(false)} style={{ flex: 1, background: '#1e293b', border: 'none', color: '#94a3b8', borderRadius: 6, padding: '8px', cursor: 'pointer', fontSize: 13 }}>Cancel</button>
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {datasets.map(ds => (
                  <div key={ds.id} onClick={() => setSelectedDataset(ds)} style={{ background: selectedDataset?.id === ds.id ? '#1e293b' : '#131929', border: '1px solid ' + (selectedDataset?.id === ds.id ? '#6366f1' : '#1e293b'), borderRadius: 10, padding: '12px 14px', cursor: 'pointer', transition: 'all 0.2s' }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0', marginBottom: 4 }}>{ds.name}</div>
                    <div style={{ fontSize: 11, color: '#475569', marginBottom: 6 }}>{ds.research_type}</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <StatusBadge label={ds.status} color={ds.status === 'Ready' ? '#22c55e' : '#f59e0b'} />
                      <span style={{ fontSize: 11, color: '#64748b' }}>{ds.approved_pairs}/{ds.total_pairs} approved</span>
                    </div>
                  </div>
                ))}
                {datasets.length === 0 && <div style={{ color: '#475569', fontSize: 13, textAlign: 'center', padding: 20 }}>No datasets yet</div>}
              </div>
            </div>

            {/* Pairs Panel */}
            <div>
              {!selectedDataset ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 400, color: '#475569', gap: 12 }}>
                  <Database size={48} color="#1e293b" />
                  <div>Select a dataset to manage training pairs</div>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 16, fontWeight: 700, color: '#e2e8f0' }}>{selectedDataset.name}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{pairs.length} total pairs</div>
                    </div>
                    <button onClick={() => generateFromKB(selectedDataset.id)} disabled={trainingLoading} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#8b5cf622', border: '1px solid #8b5cf644', color: '#a78bfa', borderRadius: 8, padding: '8px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                      <Cpu size={14} /> Generate from KB
                    </button>
                    <button onClick={() => exportDataset(selectedDataset.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#0ea5e922', border: '1px solid #0ea5e944', color: '#38bdf8', borderRadius: 8, padding: '8px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                      <Download size={14} /> Export
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 'calc(100vh - 320px)', overflowY: 'auto' }}>
                    {pairs.map(pair => (
                      <div key={pair.id} style={{ background: '#131929', border: '1px solid ' + (pair.is_approved ? '#22c55e33' : pair.rejection_reason ? '#ef444433' : '#1e293b'), borderRadius: 10, padding: '14px 16px' }}>
                        <div style={{ fontSize: 12, color: '#6366f1', fontWeight: 700, marginBottom: 6 }}>INSTRUCTION</div>
                        <div style={{ fontSize: 13, color: '#e2e8f0', marginBottom: 10 }}>{pair.instruction}</div>
                        {pair.context && <><div style={{ fontSize: 12, color: '#f59e0b', fontWeight: 700, marginBottom: 4 }}>CONTEXT</div><div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 10 }}>{pair.context}</div></>}
                        <div style={{ fontSize: 12, color: '#22c55e', fontWeight: 700, marginBottom: 4 }}>RESPONSE</div>
                        <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.6, marginBottom: 12 }}>{pair.response.substring(0, 300)}{pair.response.length > 300 ? '...' : ''}</div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <QualityBadge score={pair.quality_label === 'Gold' ? 1 : pair.quality_label === 'Silver' ? 0.7 : pair.quality_label === 'Bronze' ? 0.5 : 0.3} />
                          {!pair.is_approved && !pair.rejection_reason && (
                            <>
                              <button onClick={() => reviewPair(pair.id, 'approve')} style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#22c55e22', border: '1px solid #22c55e44', color: '#22c55e', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontSize: 12 }}>
                                <CheckCircle size={12} /> Approve
                              </button>
                              <button onClick={() => { const reason = prompt('Rejection reason:'); if (reason) reviewPair(pair.id, 'reject', null); }} style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#ef444422', border: '1px solid #ef444444', color: '#f87171', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontSize: 12 }}>
                                <XCircle size={12} /> Reject
                              </button>
                            </>
                          )}
                          {pair.is_approved && <StatusBadge label="Approved" color="#22c55e" />}
                          {pair.rejection_reason && <StatusBadge label="Rejected" color="#ef4444" />}
                        </div>
                      </div>
                    ))}
                    {pairs.length === 0 && <div style={{ textAlign: 'center', color: '#475569', padding: 40 }}>No pairs yet — generate from KB or a session.</div>}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ══════════════ PROMPTS TAB ══════════════ */}
        {activeTab === 2 && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
              <button onClick={() => setShowNewPrompt(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '10px 20px', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                <Plus size={15} /> New Prompt Version
              </button>
            </div>
            {showNewPrompt && (
              <div style={{ background: '#131929', border: '1px solid #334155', borderRadius: 12, padding: 24, marginBottom: 24 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#e2e8f0', marginBottom: 16 }}>New Prompt Version</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <input value={newPromptForm.version_tag} onChange={e => setNewPromptForm(f => ({ ...f, version_tag: e.target.value }))} placeholder="Version tag (e.g. v1.2.0)" style={{ background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '10px', fontSize: 13, boxSizing: 'border-box' }} />
                  <select value={newPromptForm.research_type} onChange={e => setNewPromptForm(f => ({ ...f, research_type: e.target.value }))} style={{ background: '#0c0f1a', border: '1px solid #1e293b', color: '#94a3b8', borderRadius: 8, padding: '10px', fontSize: 13 }}>
                    {['CaseLaw', 'Statutory', 'Constitutional', 'Compliance', 'ContractDrafting', 'DueDiligence'].map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <textarea value={newPromptForm.system_prompt} onChange={e => setNewPromptForm(f => ({ ...f, system_prompt: e.target.value }))} placeholder="System prompt..." rows={8} style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '10px', fontSize: 13, resize: 'vertical', boxSizing: 'border-box', marginBottom: 12 }} />
                <textarea value={newPromptForm.mode_prompts} onChange={e => setNewPromptForm(f => ({ ...f, mode_prompts: e.target.value }))} placeholder='Mode prompts JSON (e.g. {"CaseLaw": "..."})'  rows={4} style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '10px', fontSize: 13, resize: 'vertical', boxSizing: 'border-box', marginBottom: 12, fontFamily: 'monospace' }} />
                <input value={newPromptForm.changelog} onChange={e => setNewPromptForm(f => ({ ...f, changelog: e.target.value }))} placeholder="Changelog notes..." style={{ width: '100%', background: '#0c0f1a', border: '1px solid #1e293b', color: '#e2e8f0', borderRadius: 8, padding: '10px', fontSize: 13, boxSizing: 'border-box', marginBottom: 12 }} />
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={createPrompt} style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '10px 24px', cursor: 'pointer', fontSize: 14 }}>Save Version</button>
                  <button onClick={() => setShowNewPrompt(false)} style={{ background: '#1e293b', border: 'none', color: '#94a3b8', borderRadius: 8, padding: '10px 24px', cursor: 'pointer', fontSize: 14 }}>Cancel</button>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {prompts.map(p => (
                <div key={p.id} style={{ background: '#131929', border: '1px solid ' + (p.is_active ? '#6366f155' : '#1e293b'), borderRadius: 12, padding: '18px 22px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#e2e8f0' }}>{p.version_tag}</div>
                    <StatusBadge label={p.research_type} color="#6366f1" />
                    {p.is_active && <StatusBadge label="ACTIVE" color="#22c55e" />}
                    <div style={{ marginLeft: 'auto', fontSize: 12, color: '#475569' }}>{new Date(p.created_at).toLocaleDateString()}</div>
                  </div>
                  <div style={{ fontSize: 13, color: '#94a3b8', marginBottom: 10, fontFamily: 'monospace', background: '#0c0f1a', borderRadius: 8, padding: '10px 14px', lineHeight: 1.6 }}>{p.system_prompt_preview}</div>
                  {p.changelog && <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>📝 {p.changelog}</div>}
                  {!p.is_active && (
                    <button onClick={() => activatePrompt(p.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#22c55e22', border: '1px solid #22c55e44', color: '#22c55e', borderRadius: 8, padding: '7px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                      <Play size={13} /> Activate
                    </button>
                  )}
                </div>
              ))}
              {prompts.length === 0 && <div style={{ textAlign: 'center', color: '#475569', padding: 40 }}>No prompt versions yet. The default system prompt is used.</div>}
            </div>
          </div>
        )}

        {/* ══════════════ ANALYTICS TAB ══════════════ */}
        {activeTab === 3 && (
          <div>
            {analyticsLoading && <div style={{ textAlign: 'center', color: '#475569', padding: 60 }}>Loading analytics...</div>}
            {analytics && (
              <>
                {/* Aggregated */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 28 }}>
                  {[
                    { label: 'Total Sessions', val: analytics.aggregated.total_sessions, color: '#6366f1' },
                    { label: 'Total Messages', val: analytics.aggregated.total_messages, color: '#8b5cf6' },
                    { label: 'Docs Processed', val: analytics.aggregated.total_documents_processed, color: '#06b6d4' },
                    { label: 'Avg Accuracy', val: analytics.aggregated.avg_accuracy_rating?.toFixed(2) + '/5', color: '#f59e0b' },
                    { label: 'Citations Flagged', val: analytics.aggregated.citations_flagged, color: '#ef4444' },
                    { label: 'KB Entries Added', val: analytics.aggregated.knowledge_base_entries_added, color: '#22c55e' }
                  ].map(s => (
                    <div key={s.label} style={{ background: '#131929', border: '1px solid #1e293b', borderRadius: 12, padding: '16px 20px' }}>
                      <div style={{ fontSize: 26, fontWeight: 800, color: s.color, marginBottom: 4 }}>{s.val}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{s.label}</div>
                    </div>
                  ))}
                </div>

                {/* Low Quality Outputs */}
                {analytics.low_quality_outputs.length > 0 && (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                      <AlertTriangle size={16} color="#f59e0b" />
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#e2e8f0' }}>Low Quality Outputs (Rating ≤ 2)</div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {analytics.low_quality_outputs.map((o, i) => (
                        <div key={i} style={{ background: '#131929', border: '1px solid #ef444422', borderRadius: 10, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>{o.session_title || 'Untitled Session'}</div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>{o.output_type} · {new Date(o.created_at).toLocaleDateString()}</div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            {Array.from({ length: 5 }).map((_, idx) => (
                              <Star key={idx} size={12} color={idx < o.accuracy_rating ? '#f59e0b' : '#1e293b'} fill={idx < o.accuracy_rating ? '#f59e0b' : 'none'} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {analytics.low_quality_outputs.length === 0 && analytics.aggregated.total_sessions > 0 && (
                  <div style={{ textAlign: 'center', color: '#22c55e', padding: 40, background: '#22c55e11', borderRadius: 12, border: '1px solid #22c55e22' }}>
                    ✅ No low quality outputs detected. Great performance!
                  </div>
                )}
                {analytics.aggregated.total_sessions === 0 && (
                  <div style={{ textAlign: 'center', color: '#475569', padding: 40 }}>No research sessions yet.</div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <style>{`
        .spin { animation: spin 1s linear infinite; }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        input::placeholder, textarea::placeholder { color: #334155; }
        ::-webkit-scrollbar { width: 4px; } ::-webkit-scrollbar-track { background: transparent; } ::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 4px; }
      `}</style>
    </div>
  );
}
