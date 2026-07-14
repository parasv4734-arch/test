import React, { useState, useEffect } from 'react';
import { 
  Plus, Search, BookOpen, Sliders, ChevronDown, ChevronUp, Trash2, X,
  Save, Loader2, Sparkles, AlertTriangle, ShieldCheck, Tag 
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const CATEGORIES = ["Indemnity", "LimitationOfLiability", "Confidentiality", "TermAndTermination", "DisputeResolution", "GoverningLaw", "IntellectualProperty", "RepresentationsAndWarranties", "ForceMajeure", "Miscellaneous"];

const CATEGORY_MAP_TO_BACKEND = {
  "Confidentiality": "Confidentiality",
  "LimitationOfLiability": "Liability",
  "Indemnity": "Indemnity",
  "TermAndTermination": "Termination",
  "DisputeResolution": "Dispute",
  "GoverningLaw": "Governing",
  "IntellectualProperty": "IP",
  "RepresentationsAndWarranties": "Representation",
  "ForceMajeure": "Force_Majeure",
  "Miscellaneous": "Custom"
};

const CATEGORY_MAP_FROM_BACKEND = {
  "Confidentiality": "Confidentiality",
  "Liability": "LimitationOfLiability",
  "Indemnity": "Indemnity",
  "Termination": "TermAndTermination",
  "Dispute": "DisputeResolution",
  "Governing": "GoverningLaw",
  "IP": "IntellectualProperty",
  "Representation": "RepresentationsAndWarranties",
  "Force_Majeure": "ForceMajeure",
  "Custom": "Miscellaneous"
};

export default function ClauseLibraryPage() {
  const [clauses, setClauses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [riskFilter, setRiskFilter] = useState("");

  // Expansions
  const [expandedId, setExpandedId] = useState(null);

  // Create Clause slide panel
  const [panelOpen, setPanelOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    category: "Confidentiality",
    standard_text: "",
    is_firm_standard: true,
    jurisdiction: "India",
    risk_level: "Low",
    tags: [],
    fallbacks: []
  });

  const fetchClauses = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const params = new URLSearchParams();
      if (categoryFilter) params.append("category", CATEGORY_MAP_TO_BACKEND[categoryFilter] || categoryFilter);
      if (riskFilter) params.append("risk_level", riskFilter);
      if (search) params.append("search", search);

      const res = await fetch(`${API_BASE}/drafting/clauses/?${params.toString()}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load clauses.");
      const data = await res.json();
      setClauses(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClauses();
  }, [categoryFilter, riskFilter, search]);

  const handleOpenCreate = () => {
    setForm({
      title: "",
      category: "Confidentiality",
      standard_text: "",
      is_firm_standard: true,
      jurisdiction: "India",
      risk_level: "Low",
      tags: [],
      fallbacks: [
        { position: "Defensive", risk_level: "Medium", fallback_text: "", use_case: "When counterparty insists on bilateral terms." },
        { position: "Aggressive", risk_level: "High", fallback_text: "", use_case: "Vendor favorable terms." }
      ]
    });
    setPanelOpen(true);
  };

  const handleSave = async () => {
    if (!form.title.trim() || !form.standard_text.trim()) return;
    try {
      const token = localStorage.getItem("lexdocx_token");
      const mappedForm = {
        ...form,
        category: CATEGORY_MAP_TO_BACKEND[form.category] || form.category
      };
      const res = await fetch(`${API_BASE}/drafting/clauses/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(mappedForm)
      });
      if (res.ok) {
        setPanelOpen(false);
        fetchClauses();
      } else {
        throw new Error("Failed to create clause.");
      }
    } catch (err) {
      alert(err.message);
    }
  };

  const addFallback = () => {
    setForm(prev => ({
      ...prev,
      fallbacks: [...prev.fallbacks, { position: "Defensive", risk_level: "Medium", fallback_text: "", use_case: "" }]
    }));
  };

  const removeFallback = (idx) => {
    setForm(prev => ({
      ...prev,
      fallbacks: prev.fallbacks.filter((_, i) => i !== idx)
    }));
  };

  return (
    <div className="flex-1 bg-[#070b13] p-6 md:p-10 flex flex-col gap-6 max-w-full relative overflow-hidden select-none">
      {/* Header */}
      <div className="flex justify-between items-center border-b border-slate-900 pb-5 shrink-0">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <BookOpen className="text-blue-500" size={22} />
            Clause Library Bank
          </h1>
          <p className="text-slate-500 text-xs mt-1">Review standard definitions, liabilities, and fallback position clauses.</p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-1.5 transition shadow-lg shadow-blue-500/10"
        >
          <Plus size={14} /> Add Clause
        </button>
      </div>

      {/* FILTER ROW */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-950/40 border border-slate-900 p-4 rounded-xl shrink-0">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Search */}
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
            <input
              type="text"
              placeholder="Search clause standard text..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-slate-900 border border-slate-850 rounded-xl pl-9 pr-4 py-2 w-full text-xs text-slate-200 focus:outline-none focus:border-blue-500 transition"
            />
          </div>

          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-900 border border-slate-850 rounded-xl px-3 py-2 text-xs text-slate-355 focus:outline-none"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>

          {/* Risk Filter */}
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="bg-slate-900 border border-slate-850 rounded-xl px-3 py-2 text-xs text-slate-355 focus:outline-none"
          >
            <option value="">All Risks</option>
            <option value="Low">Low Risk</option>
            <option value="Medium">Medium Risk</option>
            <option value="High">High Risk</option>
          </select>
        </div>
      </div>

      {/* LIST / ACCORDION */}
      {loading ? (
        <div className="flex-1 flex justify-center items-center py-20">
          <Loader2 className="text-blue-500 animate-spin" size={32} />
        </div>
      ) : clauses.length === 0 ? (
        <div className="flex-1 border border-slate-900 rounded-2xl flex flex-col justify-center items-center py-24 text-slate-500 gap-2 shrink-0">
          <BookOpen size={28} className="text-slate-650" />
          <p className="text-sm font-semibold">No clauses cataloged</p>
          <p className="text-xxs text-slate-650">Add a standard clause position to catalog.</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col gap-4 overflow-y-auto pr-1">
          {clauses.map(clause => {
            const isExp = expandedId === clause.id;
            return (
              <div 
                key={clause.id}
                className="bg-slate-950 border border-slate-900 rounded-2xl overflow-hidden hover:border-slate-850 transition"
              >
                {/* Header Toggle */}
                <button
                  onClick={() => setExpandedId(isExp ? null : clause.id)}
                  className="w-full flex justify-between items-center p-5 text-left bg-slate-950/60 transition hover:bg-slate-900/10"
                >
                  <div className="flex-1 min-w-0 pr-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[9px] bg-slate-900 border border-slate-850 text-slate-400 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">{CATEGORY_MAP_FROM_BACKEND[clause.category] || clause.category}</span>
                      <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                        clause.risk_level === 'High' ? "bg-red-950/20 text-red-400 border-red-900/30" : "bg-green-950/20 text-green-400 border-green-900/30"
                      }`}>
                        {clause.risk_level} Risk
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-200 mt-2 truncate">{clause.title}</h3>
                  </div>
                  {isExp ? <ChevronUp size={16} className="text-slate-450" /> : <ChevronDown size={16} className="text-slate-450" />}
                </button>

                {/* Body Details */}
                {isExp && (
                  <div className="p-5 border-t border-slate-900 bg-[#05070c] flex flex-col gap-5">
                    {/* Standard text */}
                    <div className="flex flex-col gap-2 bg-slate-950 p-4 border border-slate-900 rounded-xl">
                      <span className="text-[10px] font-bold text-blue-500 uppercase tracking-wide">Firm Standard Wording</span>
                      <p className="text-xs text-slate-350 leading-relaxed font-mono whitespace-pre-wrap">{clause.standard_text}</p>
                    </div>

                    {/* Fallbacks */}
                    {clause.fallbacks && clause.fallbacks.length > 0 && (
                      <div className="flex flex-col gap-3">
                        <span className="text-[10px] font-bold text-amber-500 uppercase tracking-wide">Approved Fallback Alternatives</span>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {clause.fallbacks.map((fb, idx) => (
                            <div key={idx} className="bg-slate-900/40 border border-slate-900 rounded-xl p-4 flex flex-col gap-2.5">
                              <div className="flex justify-between items-center text-xxs font-bold">
                                <span className="text-slate-200">{fb.position} Position</span>
                                <span className={`px-2 py-0.5 border rounded ${
                                  fb.risk_level === 'High' ? 'bg-red-950/25 text-red-400 border-red-905/30' : 'bg-slate-950/60 text-slate-400 border-slate-800'
                                }`}>{fb.risk_level} Risk</span>
                              </div>
                              <p className="text-xs text-slate-400 font-mono leading-relaxed bg-slate-950/40 p-2.5 rounded border border-slate-900">{fb.fallback_text}</p>
                              {fb.use_case && (
                                <p className="text-[10px] text-slate-500 leading-normal"><b>Guidance:</b> {fb.use_case}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ─── SLIDE-OUT PANEL ─── */}
      {panelOpen && (
        <div className="fixed inset-0 bg-[#05070c]/85 backdrop-blur-sm z-[100] flex justify-end">
          <div className="bg-slate-950 border-l border-slate-900 w-full max-w-2xl h-full flex flex-col justify-between shadow-2xl animate-slide-in">
            {/* Header */}
            <header className="px-6 py-4 border-b border-slate-900 flex justify-between items-center bg-slate-950">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Sparkles size={16} className="text-blue-500" />
                Add Library Clause
              </h2>
              <button onClick={() => setPanelOpen(false)} className="text-slate-500 hover:text-slate-350">
                <X size={16} />
              </button>
            </header>

            {/* Form body */}
            <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5 custom-scrollbar">
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xxs font-bold text-slate-550 uppercase">Clause Title</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none"
                    placeholder="e.g. Indemnification Cap Limit"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xxs font-bold text-slate-550 uppercase">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-305 focus:outline-none"
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xxs font-bold text-slate-550 uppercase">Standard Wording</label>
                <textarea
                  rows={4}
                  value={form.standard_text}
                  onChange={(e) => setForm({ ...form, standard_text: e.target.value })}
                  placeholder="Insert standard clause body..."
                  className="bg-slate-950 border border-slate-900 rounded-xl p-4 font-mono text-xs leading-relaxed text-slate-350 focus:outline-none focus:border-slate-850 transition resize-none custom-scrollbar"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xxs font-bold text-slate-550 uppercase">Risk Level</label>
                  <select
                    value={form.risk_level}
                    onChange={(e) => setForm({ ...form, risk_level: e.target.value })}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-305 focus:outline-none"
                  >
                    <option value="Low">Low Risk</option>
                    <option value="Medium">Medium Risk</option>
                    <option value="High">High Risk</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xxs font-bold text-slate-550 uppercase">Jurisdiction</label>
                  <input
                    type="text"
                    value={form.jurisdiction}
                    onChange={(e) => setForm({ ...form, jurisdiction: e.target.value })}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none"
                  />
                </div>
              </div>

              {/* Fallbacks */}
              <div className="flex flex-col gap-4 border-t border-slate-900 pt-5">
                <div className="flex justify-between items-center">
                  <h3 className="text-xs font-bold text-slate-300">Alternative Positions</h3>
                  <button
                    onClick={addFallback}
                    className="text-xxs text-blue-400 hover:underline flex items-center gap-1 font-bold"
                  >
                    <Plus size={12} /> Add Position
                  </button>
                </div>

                <div className="flex flex-col gap-3">
                  {form.fallbacks.map((fb, idx) => (
                    <div key={idx} className="bg-slate-900/30 border border-slate-900 rounded-xl p-3 flex flex-col gap-2 relative">
                      <button
                        onClick={() => removeFallback(idx)}
                        className="absolute top-3 right-3 text-slate-550 hover:text-red-400 transition"
                      >
                        <Trash2 size={14} />
                      </button>
                      
                      <div className="grid grid-cols-2 gap-2 text-xxs font-semibold">
                        <select
                          value={fb.position}
                          onChange={(e) => {
                            const updated = [...form.fallbacks];
                            updated[idx].position = e.target.value;
                            setForm({ ...form, fallbacks: updated });
                          }}
                          className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-slate-305"
                        >
                          <option value="Standard">Standard</option>
                          <option value="Defensive">Defensive</option>
                          <option value="Aggressive">Aggressive</option>
                        </select>
                        <select
                          value={fb.risk_level}
                          onChange={(e) => {
                            const updated = [...form.fallbacks];
                            updated[idx].risk_level = e.target.value;
                            setForm({ ...form, fallbacks: updated });
                          }}
                          className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-slate-305"
                        >
                          <option value="Low">Low Risk</option>
                          <option value="Medium">Medium Risk</option>
                          <option value="High">High Risk</option>
                        </select>
                      </div>

                      <textarea
                        rows={2}
                        placeholder="Fallback text..."
                        value={fb.fallback_text}
                        onChange={(e) => {
                          const updated = [...form.fallbacks];
                          updated[idx].fallback_text = e.target.value;
                          setForm({ ...form, fallbacks: updated });
                        }}
                        className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200 mt-1 focus:outline-none resize-none"
                      />

                      <input
                        type="text"
                        placeholder="Approved use case / guidance..."
                        value={fb.use_case}
                        onChange={(e) => {
                          const updated = [...form.fallbacks];
                          updated[idx].use_case = e.target.value;
                          setForm({ ...form, fallbacks: updated });
                        }}
                        className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xxs text-slate-300"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <footer className="px-6 py-4 border-t border-slate-900 flex justify-end gap-3 bg-slate-950 shrink-0">
              <button
                onClick={() => setPanelOpen(false)}
                className="px-4 py-2 bg-slate-900 border border-slate-850 text-slate-350 rounded-xl text-xs font-bold hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-blue-500/10"
              >
                Save Clause
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
