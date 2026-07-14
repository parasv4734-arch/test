import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  FileText, ArrowRight, ArrowLeft, Loader2, Download, 
  Send, CheckCircle, HelpCircle, FileCheck, Layers, BookOpen
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

// Pre-seeded matters for selection dropdown (high fidelity, avoids empty inputs)
const SEEDED_MATTERS = [
  { id: "case-0892", name: "Lexington vs. Allied Tech (Civil Litigation)" },
  { id: "case-1102", name: "State of NY vs. Harrison (Criminal Defense)" },
  { id: "case-0441", name: "Matter of G&S Merger (Corporate M&A)" }
];

export default function DraftWizard() {
  const [step, setStep] = useState(1);
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [templateFields, setTemplateFields] = useState([]);
  
  // Contract general details form
  const [contractDetails, setContractDetails] = useState({
    title: "",
    matter_id: SEEDED_MATTERS[0].id,
    counterparty_name: "",
    counterparty_email: ""
  });

  // Dynamic variables form state
  const [variablesForm, setVariablesForm] = useState({});
  const [formErrors, setFormErrors] = useState({});

  const [loading, setLoading] = useState(false);
  const [draftingContract, setDraftingContract] = useState(null);
  const [submittedForApproval, setSubmittedForApproval] = useState(false);
  const [error, setError] = useState(null);

  // States for custom template saving
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [newTemplateDesc, setNewTemplateDesc] = useState("");
  const [saveTemplateLoading, setSaveTemplateLoading] = useState(false);
  const [saveTemplateSuccess, setSaveTemplateSuccess] = useState(false);

  const [selectedClauses, setSelectedClauses] = useState([]);
  const [availableClauses, setAvailableClauses] = useState([]);

  // Fetch templates on mount
  useEffect(() => {
    async function fetchTemplates() {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/templates/`, {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });
        if (!res.ok) throw new Error("Failed to load templates.");
        const data = await res.json();
        setTemplates(data);
      } catch (err) {
        setError(err.message);
      }
    }
    async function fetchClauses() {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/drafting/clauses/`, {
          headers: {
            "Authorization": `Bearer ${token}`
          }
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) setAvailableClauses(data);
        }
      } catch (e) {
        console.error(e);
      }
    }
    fetchTemplates();
    fetchClauses();
  }, []);

  // Handle template card selection
  const handleSelectTemplate = async (template) => {
    setSelectedTemplate(template);
    if (template.id === 'custom') {
      setTemplateFields([]);
      setVariablesForm({ _template_body_override: "" });
      setStep(2);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/templates/${template.id}/fields`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error("Failed to load variable fields for template.");
      const data = await res.json();
      setTemplateFields(data);
      
      // Initialize variables form with defaults
      const initialVars = {};
      data.forEach(f => {
        initialVars[f.token_name] = f.default_value || "";
      });
      setVariablesForm(initialVars);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Handle input changes
  const handleDetailsChange = (e) => {
    const { name, value } = e.target;
    setContractDetails(prev => ({ ...prev, [name]: value }));
  };

  const handleVariableChange = (tokenName, value) => {
    setVariablesForm(prev => ({ ...prev, [tokenName]: value }));
    if (formErrors[tokenName]) {
      setFormErrors(prev => ({ ...prev, [tokenName]: null }));
    }
  };

  // Validate Step 2 Form
  const validateForm = () => {
    const errors = {};
    
    // Validate general contract fields
    if (!contractDetails.title.trim()) errors.title = "Contract title is required";
    if (!contractDetails.counterparty_name.trim()) errors.counterparty_name = "Counterparty name is required";
    if (!contractDetails.counterparty_email.trim()) {
      errors.counterparty_email = "Counterparty email is required";
    } else if (!/\S+@\S+\.\S+/.test(contractDetails.counterparty_email)) {
      errors.counterparty_email = "Invalid email format";
    }

    // Validate dynamic variable fields
    if (selectedTemplate.id === 'custom') {
      if (!String(variablesForm._template_body_override || "").trim()) {
        errors._template_body_override = "Contract body text is required for a custom draft";
      }
    } else {
      templateFields.forEach(field => {
        if (field.is_required && !String(variablesForm[field.token_name] || "").trim()) {
          errors[field.token_name] = `${field.display_label} is required`;
        }
      });
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Submit and Generate Draft (POST /contracts/)
  const handleGenerateDraft = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setLoading(true);
    setError(null);

    const token = localStorage.getItem("lexdocx_token");
    const payload = {
      template_id: selectedTemplate.id === 'custom' ? null : selectedTemplate.id,
      matter_id: contractDetails.matter_id,
      title: contractDetails.title,
      counterparty_name: contractDetails.counterparty_name,
      counterparty_email: contractDetails.counterparty_email,
      variables: variablesForm,
      clause_ids: selectedClauses
    };

    try {
      const response = await fetch(`${API_BASE}/contracts/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "Draft generation failed.");
      }

      const data = await response.json();
      setDraftingContract(data);
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Submit for Approval (POST /contracts/{id}/submit)
  const handleSubmitApproval = async () => {
    if (!draftingContract) return;

    setLoading(true);
    setError(null);
    const token = localStorage.getItem("lexdocx_token");

    try {
      const response = await fetch(`${API_BASE}/contracts/${draftingContract.id}/submit`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "Approval submission failed.");
      }

      setSubmittedForApproval(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Save custom draft as a template
  const handleSaveAsTemplate = async (e) => {
    e.preventDefault();
    if (!newTemplateName.trim()) return;

    setSaveTemplateLoading(true);
    setError(null);

    const token = localStorage.getItem("lexdocx_token");
    const payload = {
      name: newTemplateName,
      description: newTemplateDesc || "Custom template created from wizard.",
      body_template: variablesForm._template_body_override || "",
      category: "Custom",
      variables: []
    };

    try {
      const response = await fetch(`${API_BASE}/templates/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "Failed to save template.");
      }

      const newTpl = await response.json();
      setTemplates(prev => [
        {
          id: newTpl.id,
          name: newTemplateName,
          description: newTemplateDesc || "Custom template created from wizard.",
          category: "Custom",
          is_active: true,
          variables: []
        },
        ...prev
      ]);

      setSaveTemplateSuccess(true);
      setTimeout(() => {
        setShowSaveTemplateModal(false);
        setSaveTemplateSuccess(false);
        setNewTemplateName("");
        setNewTemplateDesc("");
      }, 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaveTemplateLoading(false);
    }
  };

  // Stepper Component
  const renderStepper = () => {
    const steps = [
      { num: 1, label: "Template Selection" },
      { num: 2, label: "Variable Form" },
      { num: 3, label: "Generate & Review" }
    ];

    return (
      <div className="flex items-center justify-between max-w-3xl mx-auto mb-10">
        {steps.map((s, idx) => (
          <React.Fragment key={s.num}>
            <div className="flex items-center gap-3">
              <div 
                className={`w-10 h-10 rounded-full flex items-center justify-center font-bold border transition ${
                  step === s.num 
                    ? "bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-900/40" 
                    : step > s.num 
                      ? "bg-slate-800 border-slate-700 text-green-400" 
                      : "bg-slate-950 border-slate-800 text-slate-500"
                }`}
              >
                {step > s.num ? "✓" : s.num}
              </div>
              <span className={`text-sm font-semibold hidden sm:inline ${
                step === s.num ? "text-slate-100" : "text-slate-500"
              }`}>
                {s.label}
              </span>
            </div>
            {idx < steps.length - 1 && (
              <div className={`flex-1 h-[2px] mx-4 ${
                step > s.num ? "bg-slate-800" : "bg-slate-900"
              }`} />
            )}
          </React.Fragment>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#070b13] text-[#e2e8f0] p-6 md:p-10 font-sans">
      
      {/* Header */}
      <div className="max-w-5xl mx-auto border-b border-slate-800 pb-6 mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 tracking-tight">
            Contract Drafting Wizard
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Generate customized compliance-approved legal drafts in minutes.
          </p>
        </div>
        <HelpCircle className="text-slate-500 cursor-pointer hover:text-slate-400 transition" />
      </div>

      {error && (
        <div className="max-w-5xl mx-auto bg-red-950/40 border border-red-900 text-red-300 p-4 rounded-xl mb-6">
          {error}
        </div>
      )}

      {/* Stepper Header */}
      {renderStepper()}

      {/* STEP 1: TEMPLATE SELECTION */}
      {step === 1 && (
        <div className="max-w-5xl mx-auto flex flex-col gap-6">
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <Layers className="text-blue-400" />
            Select a Contract Template
          </h2>
          
          {loading ? (
            <div className="flex justify-center items-center py-20">
              <Loader2 className="text-blue-500 animate-spin" size={40} />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {/* Custom Draft Card (Start from scratch) */}
              <div 
                onClick={() => handleSelectTemplate({
                  id: 'custom',
                  name: 'Custom Draft',
                  description: 'Create a custom contract completely from scratch without using a pre-defined template.'
                })}
                className="bg-slate-900/40 border border-slate-800 hover:border-indigo-500 hover:bg-slate-800/10 cursor-pointer rounded-2xl p-6 transition flex flex-col justify-between hover:shadow-xl group"
              >
                <div>
                  <div className="flex justify-between items-start mb-4">
                    <span className="bg-slate-800 group-hover:bg-indigo-900/30 text-slate-400 group-hover:text-indigo-300 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider">
                      Custom
                    </span>
                    <Layers className="text-slate-600 group-hover:text-indigo-400 transition" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-100 mb-2">Custom Draft</h3>
                  <p className="text-slate-400 text-sm leading-relaxed">Start from scratch and write a custom contract text tailored to your exact needs.</p>
                </div>
                
                <div className="flex items-center gap-1.5 text-indigo-400 text-sm font-semibold mt-6 group-hover:translate-x-1 transition-transform self-start">
                  Start Custom Draft <ArrowRight size={16} />
                </div>
              </div>

              {templates.length > 0 && (
                templates.map((tpl) => (
                  <div 
                    key={tpl.id}
                    onClick={() => handleSelectTemplate(tpl)}
                    className="bg-slate-900/40 border border-slate-800 hover:border-blue-500 hover:bg-slate-800/10 cursor-pointer rounded-2xl p-6 transition flex flex-col justify-between hover:shadow-xl group"
                  >
                    <div>
                      <div className="flex justify-between items-start mb-4">
                        <span className="bg-slate-800 group-hover:bg-blue-900/30 text-slate-400 group-hover:text-blue-300 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider">
                          {tpl.category}
                        </span>
                        <FileText className="text-slate-600 group-hover:text-blue-400 transition" />
                      </div>
                      <h3 className="text-lg font-bold text-slate-100 mb-2">{tpl.name}</h3>
                      <p className="text-slate-400 text-sm leading-relaxed">{tpl.description || "No description provided."}</p>
                    </div>
                    
                    <div className="flex items-center gap-1.5 text-blue-400 text-sm font-semibold mt-6 group-hover:translate-x-1 transition-transform self-start">
                      Select Template <ArrowRight size={16} />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* STEP 2: VARIABLE FORM */}
      {step === 2 && selectedTemplate && (
        <div className="max-w-3xl mx-auto bg-slate-900/40 border border-slate-800 rounded-2xl p-8 backdrop-blur-xl">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4 mb-6">
            <button 
              onClick={() => setStep(1)} 
              className="p-2 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h2 className="text-xl font-bold text-slate-100">{selectedTemplate.name}</h2>
              <p className="text-xs text-slate-500">Drafting variables & compliance settings</p>
            </div>
          </div>

          <form onSubmit={handleGenerateDraft} className="flex flex-col gap-6">
            
            {/* General Contract Fields */}
            <div className="bg-slate-950/40 p-5 rounded-xl border border-slate-800 flex flex-col gap-4">
              <h3 className="text-xs uppercase font-bold text-slate-400 tracking-wider">1. Contract General Details</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Contract Title <span className="text-red-500">*</span>
                  </label>
                  <input 
                    type="text" 
                    name="title"
                    value={contractDetails.title}
                    onChange={handleDetailsChange}
                    placeholder="e.g. Lexington Consulting SLA"
                    className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                  />
                  {formErrors.title && <span className="text-xs text-red-500">{formErrors.title}</span>}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Linked Practice Matter <span className="text-red-500">*</span>
                  </label>
                  <select 
                    name="matter_id"
                    value={contractDetails.matter_id}
                    onChange={handleDetailsChange}
                    className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                  >
                    {SEEDED_MATTERS.map(m => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Counterparty Signer Name <span className="text-red-500">*</span>
                  </label>
                  <input 
                    type="text" 
                    name="counterparty_name"
                    value={contractDetails.counterparty_name}
                    onChange={handleDetailsChange}
                    placeholder="e.g. Arthur Harrison"
                    className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                  />
                  {formErrors.counterparty_name && <span className="text-xs text-red-500">{formErrors.counterparty_name}</span>}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Counterparty Email <span className="text-red-500">*</span>
                  </label>
                  <input 
                    type="email" 
                    name="counterparty_email"
                    value={contractDetails.counterparty_email}
                    onChange={handleDetailsChange}
                    placeholder="e.g. arthur.harrison@gmail.com"
                    className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                  />
                  {formErrors.counterparty_email && <span className="text-xs text-red-500">{formErrors.counterparty_email}</span>}
                </div>
              </div>
            </div>

            {/* Custom Draft or Variable Fields */}
            {selectedTemplate.id === 'custom' ? (
              <div className="bg-slate-950/40 p-5 rounded-xl border border-slate-800 flex flex-col gap-4">
                <h3 className="text-xs uppercase font-bold text-slate-400 tracking-wider">2. Custom Contract Content</h3>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Contract Body Text <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={12}
                    value={variablesForm._template_body_override || ""}
                    onChange={(e) => handleVariableChange("_template_body_override", e.target.value)}
                    placeholder="Enter the full text of your custom contract here..."
                    className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 font-mono leading-relaxed resize-y min-h-[250px]"
                  />
                  {formErrors._template_body_override && (
                    <span className="text-xs text-red-500">{formErrors._template_body_override}</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-slate-950/40 p-5 rounded-xl border border-slate-800 flex flex-col gap-4">
                <h3 className="text-xs uppercase font-bold text-slate-400 tracking-wider">2. Template Variables</h3>
                
                {templateFields.length > 0 ? (
                  <div className="grid grid-cols-1 gap-4">
                    {templateFields.map(field => {
                      const isRequired = field.is_required;
                      return (
                        <div key={field.id} className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold text-slate-300">
                            {field.display_label} {isRequired && <span className="text-red-500">*</span>}
                          </label>
                          
                          {/* Dynamic Field Inputs */}
                          {field.field_type === 'select' ? (
                            <select
                              value={variablesForm[field.token_name] || ""}
                              onChange={(e) => handleVariableChange(field.token_name, e.target.value)}
                              className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                            >
                              <option value="">Select option...</option>
                              {field.options_json && field.options_json.options && field.options_json.options.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : (
                            <input 
                              type={field.field_type} 
                              value={variablesForm[field.token_name] || ""}
                              onChange={(e) => handleVariableChange(field.token_name, e.target.value)}
                              placeholder={`Enter ${field.display_label.toLowerCase()}`}
                              className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
                            />
                          )}

                          {formErrors[field.token_name] && (
                            <span className="text-xs text-red-500">{formErrors[field.token_name]}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No custom token parameters required for this draft template.</p>
                )}
              </div>
            )}

            {/* Clause Library Additions */}
            <div className="bg-slate-950/40 p-5 rounded-xl border border-slate-800 flex flex-col gap-4">
              <h3 className="text-xs uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1.5">
                <BookOpen size={14} className="text-[#bd8a12]" /> 3. Clause Library Additions
              </h3>
              <p className="text-[10px] text-slate-500">Select any library standard clauses to append to this contract.</p>
              {availableClauses.length === 0 ? (
                <p className="text-xs text-slate-500 italic">No standard clauses available in library.</p>
              ) : (
                <div className="max-h-40 overflow-y-auto flex flex-col gap-2 bg-slate-900/40 p-3 rounded-lg border border-slate-900 pr-1 custom-scrollbar">
                  {availableClauses.map((c) => {
                    const isChecked = selectedClauses.includes(c.id);
                    return (
                      <label key={c.id} className="flex items-start gap-2.5 bg-slate-900 border border-slate-850 hover:border-slate-700 p-2.5 rounded-lg cursor-pointer transition text-xs text-left">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            if (isChecked) {
                              setSelectedClauses(selectedClauses.filter(id => id !== c.id));
                            } else {
                              setSelectedClauses([...selectedClauses, c.id]);
                            }
                          }}
                          className="mt-0.5 rounded text-blue-500 w-3.5 h-3.5"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-slate-200 truncate">{c.title}</p>
                          <p className="text-[9px] text-slate-500 uppercase font-semibold mt-0.5">{c.category}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-50 shadow-lg shadow-blue-900/30 mt-4"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Generating Draft...
                </>
              ) : (
                <>
                  Generate Draft
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* STEP 3: GENERATE & REVIEW */}
      {step === 3 && draftingContract && (
        <div className="max-w-3xl mx-auto bg-slate-900/40 border border-slate-800 rounded-2xl p-8 backdrop-blur-xl flex flex-col gap-8">
          
          <div className="border-b border-slate-800 pb-4">
            <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
              <FileCheck className="text-green-400" />
              Draft Document Generated
            </h2>
            <p className="text-sm text-slate-400 mt-1">Review the metadata profile and file generated by the CLM engine.</p>
          </div>

          {submittedForApproval ? (
            <div className="bg-green-950/20 border border-green-800 text-green-200 p-6 rounded-xl flex items-start gap-4">
              <CheckCircle size={24} className="text-green-400 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-lg mb-1">Draft Locked & Dispatched</h3>
                <p className="text-sm text-green-300 leading-relaxed">
                  The generated contract draft has been locked against modifications and dispatched to the Lead Partner for formal review and signing approval.
                </p>
                <div className="mt-4 flex gap-4">
                  <Link 
                    to="/" 
                    className="bg-green-700 hover:bg-green-600 text-white text-xs font-semibold py-2 px-4 rounded border border-green-600 transition"
                  >
                    Go to Dashboard
                  </Link>
                  <button 
                    onClick={() => {
                      setStep(1);
                      setSubmittedForApproval(false);
                      setDraftingContract(null);
                      setContractDetails({
                        title: "",
                        matter_id: SEEDED_MATTERS[0].id,
                        counterparty_name: "",
                        counterparty_email: ""
                      });
                    }}
                    className="text-xs text-green-400 hover:text-green-300 transition"
                  >
                    Draft Another Document
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Contract Metadata Preview */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-950/40 border border-slate-800 p-6 rounded-xl">
                <div>
                  <h3 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-3">Matter Details</h3>
                  <div className="flex flex-col gap-2">
                    <div>
                      <p className="text-xs text-slate-400">Document Title</p>
                      <p className="text-sm font-semibold text-slate-200">{draftingContract.title}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Linked Case / Matter ID</p>
                      <p className="text-sm font-semibold text-slate-200">{contractDetails.matter_id}</p>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-3">Counterparty Signer</h3>
                  <div className="flex flex-col gap-2">
                    <div>
                      <p className="text-xs text-slate-400">Name</p>
                      <p className="text-sm font-semibold text-slate-200">{draftingContract.counterparty_name || contractDetails.counterparty_name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Email Address</p>
                      <p className="text-sm font-semibold text-slate-200">{draftingContract.counterparty_email || contractDetails.counterparty_email}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-4 border-t border-slate-800 pt-6">
                <a 
                  href={`${API_BASE}/contracts/${draftingContract.id}/download?token=${localStorage.getItem("lexdocx_token")}`}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition"
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download size={18} />
                  Download Generated .docx
                </a>

                {selectedTemplate.id === 'custom' && (
                  <button
                    onClick={() => setShowSaveTemplateModal(true)}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition shadow-lg shadow-indigo-900/30"
                  >
                    <Layers size={18} />
                    Save as Template
                  </button>
                )}

                <button
                  onClick={handleSubmitApproval}
                  disabled={loading}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 px-6 rounded-xl flex-1 flex items-center justify-center gap-2 transition disabled:opacity-50 shadow-lg shadow-blue-900/30"
                >
                  {loading ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <>
                      <Send size={18} />
                      Submit for Approval
                    </>
                  )}
                </button>
              </div>
            </>
          )}

        </div>
      )}

      {/* Save Template Modal */}
      {showSaveTemplateModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50 transition-opacity animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md shadow-2xl flex flex-col gap-4">
            <div>
              <h3 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                <Layers className="text-indigo-400" />
                Save Draft as Template
              </h3>
              <p className="text-slate-400 text-xs mt-1">
                Save your custom draft body text as a template for future use.
              </p>
            </div>

            {saveTemplateSuccess ? (
              <div className="bg-green-950/20 border border-green-800 text-green-300 p-4 rounded-xl flex items-center gap-2.5">
                <CheckCircle className="text-green-400 flex-shrink-0" />
                <span className="text-sm font-semibold">Template saved successfully!</span>
              </div>
            ) : (
              <form onSubmit={handleSaveAsTemplate} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Template Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newTemplateName}
                    onChange={(e) => setNewTemplateName(e.target.value)}
                    placeholder="e.g. Standard Consultant Agreement"
                    className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={newTemplateDesc}
                    onChange={(e) => setNewTemplateDesc(e.target.value)}
                    placeholder="e.g. Basic SLA with custom pricing structure details."
                    className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition resize-none"
                  />
                </div>

                <div className="flex justify-end gap-3 border-t border-slate-800 pt-4 mt-2">
                  <button
                    type="button"
                    onClick={() => setShowSaveTemplateModal(false)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold py-2 px-4 rounded-xl text-sm transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saveTemplateLoading || !newTemplateName.trim()}
                    className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold py-2 px-4 rounded-xl text-sm flex items-center gap-1.5 transition"
                  >
                    {saveTemplateLoading ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Saving...
                      </>
                    ) : (
                      "Save Template"
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
