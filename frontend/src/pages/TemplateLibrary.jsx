import React, { useState, useEffect } from 'react';
import { 
  Plus, Search, LayoutTemplate, Sliders, Play, Trash2, X, Save, 
  Settings, Loader2, ArrowUpRight, Copy, Check, Sparkles, HelpCircle 
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const CATEGORIES = ["NDA", "MSA", "SLA", "EmploymentAgreement", "ServiceAgreement", "VendorAgreement", "LeaseAgreement", "Custom"];

export default function TemplateLibrary() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Filtering
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  // Slide-out panel state
  const [panelOpen, setPanelOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null); // null means "Create New"
  const [form, setForm] = useState({
    name: "",
    description: "",
    category: "NDA",
    body_markdown: "",
    is_firm_standard: true,
    variables: []
  });

  const [copiedId, setCopiedId] = useState(null);

  const fetchTemplates = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const params = new URLSearchParams();
      if (categoryFilter) params.append("category", categoryFilter);
      
      const res = await fetch(`${API_BASE}/drafting/templates/?${params.toString()}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Failed to load templates.");
      const data = await res.json();
      
      // Filter locally for search query
      const filtered = data.filter(t => 
        t.name.toLowerCase().includes(search.toLowerCase()) || 
        (t.description && t.description.toLowerCase().includes(search.toLowerCase()))
      );
      setTemplates(filtered);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, [categoryFilter, search]);

  const handleOpenCreate = () => {
    setEditingTemplate(null);
    setForm({
      name: "",
      description: "",
      category: "NDA",
      body_markdown: "# Title of Agreement\n\nThis agreement is made between {{PARTY_A_NAME}} and {{PARTY_B_NAME}}.",
      is_firm_standard: true,
      variables: [
        { token_name: "PARTY_A_NAME", display_label: "First Party (Discloser) Name", field_type: "ShortText", is_required: true, placeholder_text: "Company name Ltd", help_text: "Name of Disclosing Entity" },
        { token_name: "PARTY_B_NAME", display_label: "Second Party (Recipient) Name", field_type: "ShortText", is_required: true, placeholder_text: "Corporate Corp", help_text: "Name of Receiving Entity" }
      ]
    });
    setPanelOpen(true);
  };

  const handleOpenEdit = async (tpl) => {
    setEditingTemplate(tpl);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/templates/${tpl.id}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const fullTpl = await res.json();
        setForm({
          name: fullTpl.name,
          description: fullTpl.description || "",
          category: fullTpl.category,
          body_markdown: fullTpl.body_markdown,
          is_firm_standard: fullTpl.is_firm_standard,
          variables: fullTpl.variables || []
        });
        setPanelOpen(true);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    try {
      const token = localStorage.getItem("lexdocx_token");
      const isNew = !editingTemplate;
      const url = isNew ? `${API_BASE}/drafting/templates/` : `${API_BASE}/drafting/templates/${editingTemplate.id}`;
      const method = isNew ? "POST" : "PUT"; // Note: router implements create at POST `/templates/`

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(form)
      });

      if (res.ok) {
        setPanelOpen(false);
        fetchTemplates();
      } else {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to save template.");
      }
    } catch (err) {
      alert(err.message);
    }
  };

  const handleClone = async (tplId) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/templates/${tplId}/clone`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        fetchTemplates();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const addVariable = () => {
    setForm(prev => ({
      ...prev,
      variables: [...prev.variables, { token_name: "", display_label: "", field_type: "ShortText", is_required: true, placeholder_text: "" }]
    }));
  };

  const removeVariable = (idx) => {
    setForm(prev => ({
      ...prev,
      variables: prev.variables.filter((_, i) => i !== idx)
    }));
  };

  return (
    <div className="flex-1 bg-[#070b13] p-6 md:p-10 flex flex-col gap-6 max-w-full relative overflow-hidden">
      {/* Header */}
      <div className="flex justify-between items-center border-b border-slate-900 pb-5 shrink-0 select-none">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <LayoutTemplate className="text-blue-500" size={22} />
            Template Library
          </h1>
          <p className="text-slate-500 text-xs mt-1">Manage, clone, and configure standardized draft templates.</p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-1.5 transition shadow-lg shadow-blue-500/10"
        >
          <Plus size={14} /> Add Template
        </button>
      </div>

      {/* FILTER ROW */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-950/40 border border-slate-900 p-4 rounded-xl shrink-0 select-none">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Search */}
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
            <input
              type="text"
              placeholder="Search templates..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-slate-900 border border-slate-850 rounded-xl pl-9 pr-4 py-2 w-full text-xs text-slate-200 focus:outline-none focus:border-blue-500 transition"
            />
          </div>

          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-900 border border-slate-850 rounded-xl px-3 py-2 text-xs text-slate-350 focus:outline-none"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {/* GRID */}
      {loading ? (
        <div className="flex-1 flex justify-center items-center py-20">
          <Loader2 className="text-blue-500 animate-spin" size={32} />
        </div>
      ) : templates.length === 0 ? (
        <div className="flex-1 border border-slate-900 rounded-2xl flex flex-col justify-center items-center py-24 text-slate-500 gap-2 shrink-0">
          <LayoutTemplate size={28} className="text-slate-650" />
          <p className="text-sm font-semibold">No templates found</p>
          <p className="text-xxs text-slate-600">Add a template or adjust search filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 overflow-y-auto pr-1">
          {templates.map(tpl => (
            <div
              key={tpl.id}
              className="bg-slate-950 border border-slate-900 hover:border-slate-800 rounded-2xl p-5 flex flex-col justify-between hover:shadow-xl transition relative group select-none"
            >
              <div>
                <div className="flex justify-between items-start">
                  <span className="text-[9px] bg-slate-900 border border-slate-850 text-slate-400 font-bold tracking-wider px-2 py-0.5 rounded-full uppercase">{tpl.category}</span>
                  {tpl.is_firm_standard && (
                    <span className="text-[10px] text-amber-400 font-bold">★ Standard</span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-200 mt-3 truncate">{tpl.name}</h3>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed line-clamp-2">{tpl.description || "Pre-defined contract drafting variables wrapper."}</p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-900 flex justify-between items-center text-xxs font-bold text-slate-500">
                <span>{tpl.variable_count} variables</span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => handleClone(tpl.id)}
                    className="text-slate-550 hover:text-slate-250 flex items-center gap-1 transition"
                    title="Clone Template"
                  >
                    <Copy size={12} /> Clone
                  </button>
                  <button
                    onClick={() => handleOpenEdit(tpl)}
                    className="text-slate-550 hover:text-blue-400 flex items-center gap-1 transition"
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
        <div className="fixed inset-0 bg-[#05070c]/85 backdrop-blur-sm z-[100] flex justify-end">
          <div className="bg-slate-950 border-l border-slate-900 w-full max-w-2xl h-full flex flex-col justify-between shadow-2xl animate-slide-in">
            {/* Header */}
            <header className="px-6 py-4 border-b border-slate-900 flex justify-between items-center select-none bg-slate-950">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Sparkles size={16} className="text-blue-500" />
                {editingTemplate ? "Edit Template Structure" : "Create New Template"}
              </h2>
              <button onClick={() => setPanelOpen(false)} className="text-slate-500 hover:text-slate-350">
                <X size={16} />
              </button>
            </header>

            {/* Scrollable Form */}
            <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5 custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xxs font-bold text-slate-550 uppercase">Template Name</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none"
                    placeholder="e.g. Mutual Confidentiality (NDA)"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xxs font-bold text-slate-550 uppercase">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-300 focus:outline-none"
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xxs font-bold text-slate-550 uppercase">Description</label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none"
                  placeholder="Summary of template usage"
                />
              </div>

              {/* Variable Builder */}
              <div className="flex flex-col gap-4 border-t border-slate-900 pt-5">
                <div className="flex justify-between items-center select-none">
                  <h3 className="text-xs font-bold text-slate-300">Variables Builder</h3>
                  <button
                    onClick={addVariable}
                    className="text-xxs text-blue-400 hover:underline flex items-center gap-1 font-bold"
                  >
                    <Plus size={12} /> Add Token
                  </button>
                </div>

                <div className="flex flex-col gap-3">
                  {form.variables.map((v, idx) => (
                    <div key={idx} className="bg-slate-900/30 border border-slate-900 rounded-xl p-3 flex flex-col gap-2 relative">
                      <button
                        onClick={() => removeVariable(idx)}
                        className="absolute top-3 right-3 text-slate-550 hover:text-red-400 transition"
                      >
                        <Trash2 size={14} />
                      </button>
                      <div className="grid grid-cols-2 gap-2 text-xxs font-semibold">
                        <input
                          type="text"
                          placeholder="TOKEN_NAME"
                          value={v.token_name}
                          onChange={(e) => {
                            const updated = [...form.variables];
                            updated[idx].token_name = e.target.value.toUpperCase().replace(" ", "_");
                            setForm({ ...form, variables: updated });
                          }}
                          className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-slate-200"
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
                          className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-slate-200"
                        />
                        <select
                          value={v.field_type}
                          onChange={(e) => {
                            const updated = [...form.variables];
                            updated[idx].field_type = e.target.value;
                            setForm({ ...form, variables: updated });
                          }}
                          className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-slate-300 col-span-2"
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

              {/* Template Markdown editor */}
              <div className="flex flex-col gap-2 border-t border-slate-900 pt-5">
                <label className="text-xxs font-bold text-slate-550 uppercase">Contract Body Markdown</label>
                <textarea
                  rows={10}
                  value={form.body_markdown}
                  onChange={(e) => setForm({ ...form, body_markdown: e.target.value })}
                  placeholder="Write contract terms in markdown format, wrapping variable tokens in double brackets, e.g. {{PARTY_A_NAME}}."
                  className="bg-slate-950 border border-slate-900 rounded-xl p-4 font-mono text-xs leading-relaxed text-slate-350 focus:outline-none focus:border-slate-850 transition resize-none custom-scrollbar"
                />
              </div>
            </div>

            {/* Footer Actions */}
            <footer className="px-6 py-4 border-t border-slate-900 flex justify-end gap-3 shrink-0 select-none bg-slate-950">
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
                Save Template
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
