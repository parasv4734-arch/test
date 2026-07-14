"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/lib/store/authStore';
import { apiFetch } from '@/lib/apiFetch';
import { 
  Plus, Search, BookOpen, ChevronDown, ChevronUp, Trash2, X,
  Loader2, Sparkles
} from 'lucide-react';



import { useUIStore } from '@/lib/store/uiStore';

const CATEGORIES = ["Indemnity", "LimitationOfLiability", "Confidentiality", "TermAndTermination", "DisputeResolution", "GoverningLaw", "IntellectualProperty", "RepresentationsAndWarranties", "ForceMajeure", "Miscellaneous"];

const CATEGORY_MAP_TO_BACKEND: Record<string, string> = {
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

const CATEGORY_MAP_FROM_BACKEND: Record<string, string> = {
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
  const { token } = useAuthStore();
  const { sidebarCollapsed } = useUIStore();
  const [mounted, setMounted] = useState(false);
  const [clauses, setClauses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isCollapsed = mounted ? sidebarCollapsed : false;


  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [riskFilter, setRiskFilter] = useState("");

  // Expansions
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Create Clause slide panel
  const [panelOpen, setPanelOpen] = useState(false);
  const [form, setForm] = useState<any>({
    title: "",
    category: "Confidentiality",
    standard_text: "",
    is_firm_standard: true,
    jurisdiction: "India",
    risk_level: "Low",
    tags: [],
    fallbacks: []
  });

  const fetchClauses = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (categoryFilter) params.append("category", CATEGORY_MAP_TO_BACKEND[categoryFilter] || categoryFilter);
    if (riskFilter) params.append("risk_level", riskFilter);
    if (search) params.append("search", search);
    const { data, error: err } = await apiFetch(`/drafting/clauses/?${params.toString()}`, { token: token ?? undefined });
    if (err) setError(err);
    else setClauses(data ?? []);
    setLoading(false);
  }, [token, categoryFilter, riskFilter, search]);

  useEffect(() => { fetchClauses(); }, [fetchClauses]);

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
    if (!form.title.trim() || !form.standard_text.trim() || !token) return;
    const mappedForm = {
      ...form,
      category: CATEGORY_MAP_TO_BACKEND[form.category] || form.category
    };
    const { error: err } = await apiFetch(`/drafting/clauses/`, {
      method: "POST",
      token: token ?? undefined,
      body: JSON.stringify(mappedForm)
    });
    if (err) { setError(err); return; }
    setPanelOpen(false);
    fetchClauses();
  };

  const addFallback = () => {
    setForm((prev: any) => ({
      ...prev,
      fallbacks: [...prev.fallbacks, { position: "Defensive", risk_level: "Medium", fallback_text: "", use_case: "" }]
    }));
  };

  const removeFallback = (idx: number) => {
    setForm((prev: any) => ({
      ...prev,
      fallbacks: prev.fallbacks.filter((_: any, i: number) => i !== idx)
    }));
  };

  return (
    <div className={`flex-1 min-h-0 overflow-y-auto bg-[#fbf8fc] p-6 md:p-8 flex flex-col gap-5 relative transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
      {/* Header */}
      <div className="flex justify-between items-center border-b border-[#e4e2e5] pb-5 shrink-0">
        <div>
          <h1 className="text-xl font-bold text-[#031635] tracking-tight flex items-center gap-2">
            <BookOpen className="text-[#bd8a12]" size={22} />
            Clause Library Bank
          </h1>
          <p className="text-slate-550 text-xs mt-1">Review standard definitions, liabilities, and fallback position clauses.</p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="bg-[#031635] hover:bg-[#031635]/90 text-white font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-1.5 transition shadow-sm"
        >
          <Plus size={14} /> Add Clause
        </button>
      </div>

      {/* FILTER ROW */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white border border-[#e4e2e5] p-4 rounded-xl shrink-0">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search clause standard text..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-white border border-[#e4e2e5] rounded-xl pl-9 pr-4 py-2 w-full text-xs text-[#1b1b1e] focus:outline-none focus:border-[#031635] transition"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-white border border-[#e4e2e5] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>

          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="bg-white border border-[#e4e2e5] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none"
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
          <Loader2 className="text-[#031635] animate-spin" size={32} />
        </div>
      ) : clauses.length === 0 ? (
        <div className="flex-1 border border-[#e4e2e5] rounded-2xl flex flex-col justify-center items-center py-24 text-slate-400 gap-2 shrink-0">
          <BookOpen size={28} className="text-slate-300" />
          <p className="text-sm font-semibold text-[#031635]">No clauses cataloged</p>
          <p className="text-[10px] text-slate-505">Add a standard clause position to catalog.</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col gap-4 overflow-y-auto pr-1">
          {clauses.map(clause => {
            const isExp = expandedId === clause.id;
            return (
              <div 
                key={clause.id}
                className="bg-white border border-[#e4e2e5] rounded-2xl overflow-hidden hover:shadow-sm transition"
              >
                <button
                  onClick={() => setExpandedId(isExp ? null : clause.id)}
                  className="w-full flex justify-between items-center p-5 text-left bg-white transition hover:bg-slate-50/50"
                >
                  <div className="flex-1 min-w-0 pr-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[9px] bg-slate-100 border border-[#e4e2e5] text-slate-650 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">{CATEGORY_MAP_FROM_BACKEND[clause.category] || clause.category}</span>
                      <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                        clause.risk_level === 'High' ? "bg-rose-50 text-rose-700 border-rose-200" : "bg-green-50 text-green-700 border-green-200"
                      }`}>
                        {clause.risk_level} Risk
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#031635] mt-2 truncate">{clause.title}</h3>
                  </div>
                  {isExp ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                </button>

                {isExp && (
                  <div className="p-5 border-t border-[#e4e2e5] bg-slate-50/40 flex flex-col gap-5">
                    <div className="flex flex-col gap-2 bg-white p-4 border border-[#e4e2e5] rounded-xl shadow-sm">
                      <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wide">Firm Standard Wording</span>
                      <p className="text-xs text-slate-700 leading-relaxed font-mono whitespace-pre-wrap">{clause.standard_text}</p>
                    </div>

                    {clause.fallbacks && clause.fallbacks.length > 0 && (
                      <div className="flex flex-col gap-3">
                        <span className="text-[10px] font-bold text-[#bd8a12] uppercase tracking-wide">Approved Fallback Alternatives</span>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {clause.fallbacks.map((fb: any, idx: number) => (
                            <div key={idx} className="bg-white border border-[#e4e2e5] rounded-xl p-4 flex flex-col gap-2.5 shadow-sm">
                              <div className="flex justify-between items-center text-[10px] font-bold">
                                <span className="text-[#031635]">{fb.position} Position</span>
                                <span className={`px-2 py-0.5 border rounded ${
                                  fb.risk_level === 'High' ? 'bg-rose-50 text-rose-750 border-rose-200' : 'bg-slate-50 text-slate-500 border-slate-200'
                                }`}>{fb.risk_level} Risk</span>
                              </div>
                              <p className="text-xs text-slate-700 font-mono leading-relaxed bg-slate-50 p-2.5 rounded border border-[#e4e2e5]">{fb.fallback_text}</p>
                              {fb.use_case && (
                                <p className="text-[10px] text-slate-455 leading-normal"><b>Guidance:</b> {fb.use_case}</p>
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
        <div className="fixed inset-0 bg-[#000000]/40 backdrop-blur-sm z-[100] flex justify-end">
          <div className="bg-white border-l border-[#e4e2e5] w-full max-w-2xl h-full flex flex-col justify-between shadow-2xl">
            {/* Header */}
            <header className="px-6 py-4 border-b border-[#e4e2e5] flex justify-between items-center bg-white">
              <h2 className="text-sm font-bold text-[#031635] flex items-center gap-2">
                <Sparkles size={16} className="text-[#bd8a12]" />
                Add Library Clause
              </h2>
              <button onClick={() => setPanelOpen(false)} className="text-slate-400 hover:text-slate-655">
                <X size={16} />
              </button>
            </header>

            {/* Form body */}
            <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5 custom-scrollbar bg-[#fbf8fc]">
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Clause Title</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="bg-white border border-[#e4e2e5] rounded-lg p-2.5 text-xs text-[#1b1b1e] focus:outline-none"
                    placeholder="e.g. Indemnity Limitations"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="bg-white border border-[#e4e2e5] rounded-lg p-2.5 text-xs text-slate-700 focus:outline-none"
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase">Standard Wording</label>
                <textarea
                  rows={4}
                  value={form.standard_text}
                  onChange={(e) => setForm({ ...form, standard_text: e.target.value })}
                  placeholder="Insert standard clause body..."
                  className="bg-white border border-[#e4e2e5] rounded-xl p-4 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none focus:border-[#e4e2e5] shadow-sm resize-none custom-scrollbar"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Risk Level</label>
                  <select
                    value={form.risk_level}
                    onChange={(e) => setForm({ ...form, risk_level: e.target.value })}
                    className="bg-white border border-[#e4e2e5] rounded-lg p-2.5 text-xs text-slate-700 focus:outline-none"
                  >
                    <option value="Low">Low Risk</option>
                    <option value="Medium">Medium Risk</option>
                    <option value="High">High Risk</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Jurisdiction</label>
                  <input
                    type="text"
                    value={form.jurisdiction}
                    onChange={(e) => setForm({ ...form, jurisdiction: e.target.value })}
                    className="bg-white border border-[#e4e2e5] rounded-lg p-2.5 text-xs text-[#1b1b1e] focus:outline-none"
                  />
                </div>
              </div>

              {/* Fallbacks */}
              <div className="flex flex-col gap-4 border-t border-[#e4e2e5] pt-5">
                <div className="flex justify-between items-center">
                  <h3 className="text-xs font-bold text-[#031635]">Alternative Positions</h3>
                  <button
                    onClick={addFallback}
                    className="text-[10px] text-[#bd8a12] hover:underline flex items-center gap-1 font-bold"
                  >
                    <Plus size={12} /> Add Position
                  </button>
                </div>

                <div className="flex flex-col gap-3">
                  {form.fallbacks.map((fb: any, idx: number) => (
                    <div key={idx} className="bg-white border border-[#e4e2e5] rounded-xl p-3 flex flex-col gap-2 relative shadow-sm">
                      <button
                        onClick={() => removeFallback(idx)}
                        className="absolute top-3 right-3 text-slate-400 hover:text-rose-600 transition"
                      >
                        <Trash2 size={14} />
                      </button>
                      
                      <div className="grid grid-cols-2 gap-2 text-[10px] font-semibold">
                        <select
                          value={fb.position}
                          onChange={(e) => {
                            const updated = [...form.fallbacks];
                            updated[idx].position = e.target.value;
                            setForm({ ...form, fallbacks: updated });
                          }}
                          className="bg-slate-50 border border-[#e4e2e5] rounded-lg p-2 text-slate-705"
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
                          className="bg-slate-50 border border-[#e4e2e5] rounded-lg p-2 text-slate-705"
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
                        className="bg-slate-50 border border-[#e4e2e5] rounded-lg p-2 text-xs text-[#1b1b1e] mt-1 focus:outline-none resize-none"
                      />

                      <input
                        type="text"
                        placeholder="Guidance use-case..."
                        value={fb.use_case}
                        onChange={(e) => {
                          const updated = [...form.fallbacks];
                          updated[idx].use_case = e.target.value;
                          setForm({ ...form, fallbacks: updated });
                        }}
                        className="bg-slate-50 border border-[#e4e2e5] rounded-lg p-2 text-[10px] text-slate-700"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <footer className="px-6 py-4 border-t border-[#e4e2e5] flex justify-end gap-3 bg-slate-55 rounded-b-2xl">
              <button
                onClick={() => setPanelOpen(false)}
                className="px-4 py-2 bg-white border border-[#e4e2e5] text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="px-5 py-2 bg-[#031635] hover:bg-[#031635]/90 text-white rounded-xl text-xs font-bold transition shadow-sm"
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
