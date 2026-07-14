"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { apiFetch } from '@/lib/apiFetch';
import { 
  Plus, Search, LayoutTemplate, Trash2, X,
  Settings, Loader2, Copy, Sparkles
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const CATEGORIES = ["NDA", "MSA", "SLA", "EmploymentAgreement", "ServiceAgreement", "VendorAgreement", "LeaseAgreement", "Custom"];

export default function TemplateLibrary() {
  const router = useRouter();
  const { token } = useAuthStore();
  const { sidebarCollapsed } = useUIStore();
  const [mounted, setMounted] = useState(false);
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isCollapsed = mounted ? sidebarCollapsed : false;

  
  // Search & Filter
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  // Slide-over Form Panel
  const [panelOpen, setPanelOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<any | null>(null);
  const [form, setForm] = useState<any>({
    name: "",
    category: "NDA",
    description: "",
    variables: [],
    body_markdown: ""
  });

  const fetchTemplates = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (categoryFilter) params.append("category", categoryFilter);
    if (search) params.append("search", search);
    const { data, error: err } = await apiFetch(`/drafting/templates/?${params.toString()}`, { token: token ?? undefined });
    if (err) setError(err);
    else setTemplates(data ?? []);
    setLoading(false);
  }, [token, categoryFilter, search]);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  const handleOpenCreate = () => {
    setEditingTemplate(null);
    setForm({ name: "", category: "NDA", description: "", variables: [], body_markdown: "" });
    setPanelOpen(true);
  };

  const handleOpenEdit = (tpl: any) => {
    setEditingTemplate(tpl);
    setForm({
      name: tpl.name,
      category: tpl.category,
      description: tpl.description || "",
      variables: tpl.variables || [],
      body_markdown: tpl.body_markdown || ""
    });
    setPanelOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !token) return;
    const url = editingTemplate ? `/drafting/templates/${editingTemplate.id}` : `/drafting/templates/`;
    const method = editingTemplate ? "PATCH" : "POST";
    const { error: err } = await apiFetch(url, {
      method,
      token: token ?? undefined,
      body: JSON.stringify(form)
    });
    if (err) { setError(err); return; }
    setPanelOpen(false);
    fetchTemplates();
  };

  const handleClone = async (tplId: string) => {
    if (!token) return;
    await apiFetch(`/drafting/templates/${tplId}/clone`, { method: "POST", token: token ?? undefined });
    fetchTemplates();
  };

  const addVariable = () => {
    setForm((prev: any) => ({
      ...prev,
      variables: [...prev.variables, { token_name: "", display_label: "", field_type: "ShortText", is_required: true, placeholder_text: "" }]
    }));
  };

  const removeVariable = (idx: number) => {
    setForm((prev: any) => ({
      ...prev,
      variables: prev.variables.filter((_: any, i: number) => i !== idx)
    }));
  };

  return (
    <div className={`flex-1 min-h-0 overflow-y-auto bg-[#fbf8fc] p-6 md:p-8 flex flex-col gap-5 relative transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
      {/* Header */}
      <div className="flex justify-between items-center border-b border-[#e4e2e5] pb-5 shrink-0 select-none">
        <div>
          <h1 className="text-xl font-bold text-[#031635] tracking-tight flex items-center gap-2">
            <LayoutTemplate className="text-[#bd8a12]" size={22} />
            Template Library
          </h1>
          <p className="text-slate-500 text-xs mt-1">Manage, clone, and configure standardized draft templates.</p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="bg-[#031635] hover:bg-[#031635]/90 text-white font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-1.5 transition shadow-sm"
        >
          <Plus size={14} /> Add Template
        </button>
      </div>

      {/* FILTER ROW */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white border border-[#e4e2e5] p-4 rounded-xl shrink-0 select-none">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search templates..."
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
        </div>
      </div>

      {/* GRID */}
      {loading ? (
        <div className="flex-1 flex justify-center items-center py-20">
          <Loader2 className="text-[#031635] animate-spin" size={32} />
        </div>
      ) : templates.length === 0 ? (
        <div className="flex-1 border border-[#e4e2e5] rounded-2xl flex flex-col justify-center items-center py-24 text-slate-400 gap-2 shrink-0">
          <LayoutTemplate size={28} className="text-slate-300" />
          <p className="text-sm font-semibold text-[#031635]">No templates found</p>
          <p className="text-[10px] text-slate-505">Add a template or adjust search filters to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {templates.map(tpl => (
            <div
              key={tpl.id}
              className="bg-white border border-[#e4e2e5] rounded-2xl p-5 flex flex-col justify-between hover:shadow-md transition relative group select-none"
            >
              <div>
                <div className="flex justify-between items-start">
                  <span className="text-[9px] bg-slate-100 border border-[#e4e2e5] text-slate-600 font-bold tracking-wider px-2 py-0.5 rounded-full uppercase">{tpl.category}</span>
                  {tpl.is_firm_standard && (
                    <span className="text-[10px] text-[#bd8a12] font-bold">★ Standard</span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-[#031635] mt-3 truncate">{tpl.name}</h3>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed line-clamp-2">{tpl.description || "Pre-defined contract drafting variables wrapper."}</p>
              </div>

              <div className="mt-5 pt-4 border-t border-[#e4e2e5] flex justify-between items-center text-[10px] font-bold text-slate-500">
                <span>{tpl.variable_count} variables</span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => handleClone(tpl.id)}
                    className="text-slate-500 hover:text-[#bd8a12] flex items-center gap-1 transition"
                    title="Clone Template"
                  >
                    <Copy size={12} /> Clone
                  </button>
                  <button
                    onClick={() => handleOpenEdit(tpl)}
                    className="text-slate-500 hover:text-blue-755 flex items-center gap-1 transition"
                    title="Edit Template"
                  >
                    <Settings size={12} /> Edit
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ─── SLIDE-OUT PANEL ─── */}
      {panelOpen && (
        <div className="fixed inset-0 bg-[#000000]/40 backdrop-blur-sm z-[100] flex justify-end">
          <div className="bg-white border-l border-[#e4e2e5] w-full max-w-2xl h-full flex flex-col justify-between shadow-2xl">
            {/* Header */}
            <header className="px-6 py-4 border-b border-[#e4e2e5] flex justify-between items-center select-none bg-white">
              <h2 className="text-sm font-bold text-[#031635] flex items-center gap-2">
                <Sparkles size={16} className="text-[#bd8a12]" />
                {editingTemplate ? "Edit Template Structure" : "Create New Template"}
              </h2>
              <button onClick={() => setPanelOpen(false)} className="text-slate-400 hover:text-slate-655">
                <X size={16} />
              </button>
            </header>

            {/* Form body */}
            <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5 custom-scrollbar bg-[#fbf8fc]">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Template Name</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="bg-white border border-[#e4e2e5] rounded-lg p-2.5 text-xs text-[#1b1b1e] focus:outline-none"
                    placeholder="e.g. Mutual NDA"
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
                <label className="text-[10px] font-bold text-slate-500 uppercase">Description</label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="bg-white border border-[#e4e2e5] rounded-lg p-2.5 text-xs text-[#1b1b1e] focus:outline-none"
                  placeholder="Summary of template usage"
                />
              </div>

              {/* Variable Builder */}
              <div className="flex flex-col gap-4 border-t border-[#e4e2e5] pt-5">
                <div className="flex justify-between items-center select-none">
                  <h3 className="text-xs font-bold text-[#031635]">Variables Builder</h3>
                  <button
                    onClick={addVariable}
                    className="text-[10px] text-[#bd8a12] hover:underline flex items-center gap-1 font-bold"
                  >
                    <Plus size={12} /> Add Token
                  </button>
                </div>

                <div className="flex flex-col gap-3">
                  {form.variables.map((v: any, idx: number) => (
                    <div key={idx} className="bg-white border border-[#e4e2e5] rounded-xl p-3 flex flex-col gap-2 relative shadow-sm">
                      <button
                        onClick={() => removeVariable(idx)}
                        className="absolute top-3 right-3 text-slate-400 hover:text-rose-600 transition"
                      >
                        <Trash2 size={14} />
                      </button>
                      <div className="grid grid-cols-2 gap-2 text-[10px] font-semibold">
                        <input
                          type="text"
                          placeholder="TOKEN_NAME"
                          value={v.token_name}
                          onChange={(e) => {
                            const updated = [...form.variables];
                            updated[idx].token_name = e.target.value.toUpperCase().replace(" ", "_");
                            setForm({ ...form, variables: updated });
                          }}
                          className="bg-slate-50 border border-[#e4e2e5] rounded-lg p-2 text-[#1b1b1e]"
                        />
                        <input
                          type="text"
                          placeholder="Display Label"
                          value={v.display_label}
                          onChange={(e) => {
                            const updated = [...form.variables];
                            updated[idx].display_label = e.target.value;
                            setForm({ ...form, variables: updated });
                          }}
                          className="bg-slate-50 border border-[#e4e2e5] rounded-lg p-2 text-[#1b1b1e]"
                        />
                        <select
                          value={v.field_type}
                          onChange={(e) => {
                            const updated = [...form.variables];
                            updated[idx].field_type = e.target.value;
                            setForm({ ...form, variables: updated });
                          }}
                          className="bg-slate-50 border border-[#e4e2e5] rounded-lg p-2 text-slate-700 col-span-2"
                        >
                          <option value="ShortText">ShortText</option>
                          <option value="Date">Date</option>
                          <option value="Number">Number</option>
                          <option value="Dropdown">Dropdown</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Template editor */}
              <div className="flex flex-col gap-2 border-t border-[#e4e2e5] pt-5">
                <label className="text-[10px] font-bold text-slate-500 uppercase">Contract Body Markdown</label>
                <textarea
                  rows={10}
                  value={form.body_markdown}
                  onChange={(e) => setForm({ ...form, body_markdown: e.target.value })}
                  placeholder="Write contract terms in markdown format, wrapping variable tokens in double brackets, e.g. {{PARTY_A_NAME}}."
                  className="bg-white border border-[#e4e2e5] rounded-xl p-4 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none focus:border-[#e4e2e5] shadow-sm resize-none custom-scrollbar"
                />
              </div>
            </div>

            {/* Footer */}
            <footer className="px-6 py-4 border-t border-[#e4e2e5] flex justify-end gap-3 bg-slate-50 rounded-b-2xl select-none">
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
                Save Template
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
