import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import { 
  Sparkles, FileCode2, UploadCloud, Plus, Trash2, ArrowRight, ArrowLeft,
  Loader2, CheckCircle2, ShieldAlert, Cpu, Info, Check, HelpCircle
} from 'lucide-react';

const getApiBase = () => {
  if (typeof window !== "undefined") {
    let host = window.location.hostname || "127.0.0.1";
    if (host === "localhost") {
      host = "127.0.0.1";
    }
    return `http://${host}:8000`;
  }
  return "http://127.0.0.1:8000";
};

const API_BASE = getApiBase();

const CATEGORIES = [
  { id: "NDA", name: "Non-Disclosure Agreement (NDA)", desc: "Confidentiality and non-disclosure obligations" },
  { id: "MSA", name: "Master Services Agreement (MSA)", desc: "Framework agreement for ongoing service deliveries" },
  { id: "SLA", name: "Service Level Agreement (SLA)", desc: "Service standards, uptime targets, and remedies" },
  { id: "EmploymentAgreement", name: "Employment Agreement", desc: "Terms and conditions of employee hiring" },
  { id: "ServiceAgreement", name: "Service Agreement", desc: "Specific project or consulting service engagement terms" },
  { id: "VendorAgreement", name: "Vendor Agreement", desc: "Supply of goods or products from external provider" },
  { id: "LeaseAgreement", name: "Lease Agreement", desc: "Commercial or residential property leasing" },
  { id: "LoanAgreement", name: "Loan Agreement", desc: "Debt terms, repayment schedules, and interest rates" },
  { id: "ShareholdersAgreement", name: "Shareholders Agreement", desc: "Share governance, voting rights, and transfer rules" },
  { id: "JointVenture", name: "Joint Venture (JV)", desc: "Partnership terms for a shared business venture" },
  { id: "RetainerAgreement", name: "Retainer Agreement", desc: "Ongoing consulting retainer engagement terms" },
  { id: "SettlementAgreement", name: "Settlement Agreement", desc: "Dispute resolution and release of liability agreement" },
  { id: "MOU", name: "MOU", desc: "Memorandum of Understanding framework" },
  { id: "LOI", name: "LOI", desc: "Letter of Intent preliminary terms" },
  { id: "Custom", name: "Custom Agreement", desc: "General custom agreement template" }
];

export default function DraftingWizard() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [method, setMethod] = useState(null); // 'ai' | 'template' | 'upload'
  
  // Common states
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState("");

  // Method 1: AI States
  const [aiCategory, setAiCategory] = useState("NDA");
  const [parties, setParties] = useState([
    { name: "First Party Limited", role: "Discloser", entity_type: "Company", email: "discloser@firstparty.com", address: "Mumbai, India", authorized_signatory: "Marcus Thorne", signatory_designation: "Managing Director" },
    { name: "Second Party Corp", role: "Recipient", entity_type: "Company", email: "recipient@secondparty.com", address: "Bangalore, India", authorized_signatory: "Arthur Harrison", signatory_designation: "CEO" }
  ]);
  const [keyTerms, setKeyTerms] = useState({
    NDA: { duration: "3 Years", scope: "Technical IP & Source Code", exclusions: "Publicly available data", return_days: "30 Days" },
    EmploymentAgreement: { role: "Senior Legal Counsel", compensation: "2,400,000 INR per annum", notice_period: "60 Days", non_compete: "12 Months", esop: "5,000 Options" },
    Custom: { jurisdiction: "India", terms: "General business terms and conditions" }
  });

  // Method 2: Template States
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [variables, setVariables] = useState({});
  const [previewText, setPreviewText] = useState("");

  // Method 3: Upload States
  const [uploadedFile, setUploadedFile] = useState(null);
  const [uploadMetadata, setUploadMetadata] = useState({
    title: "",
    category: "NDA",
    parties: [
      { name: "", role: "Party A", entity_type: "Company", email: "" },
      { name: "", role: "Party B", entity_type: "Company", email: "" }
    ],
    governing_law: "Indian Contract Act 1872",
    jurisdiction: "India"
  });

  const [draftingPreferences, setDraftingPreferences] = useState({
    posture: "Neutral (Balanced)",
    tone: "Plain English (Modern, Clear)",
    dispute_resolution: "Arbitration (Standard)"
  });

  const [selectedClauses, setSelectedClauses] = useState([]);
  const [availableClauses, setAvailableClauses] = useState([]);

  // Fetch available clauses on mount
  useEffect(() => {
    const fetchClauses = async () => {
      try {
        const token = localStorage.getItem("lexdocx_token");
        const res = await fetch(`${API_BASE}/drafting/clauses/`, {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) setAvailableClauses(data);
        }
      } catch (err) {
        console.error("Clauses fetch failed", err);
      }
    };
    fetchClauses();
  }, []);

  // Fetch templates for Method 2
  useEffect(() => {
    if (method === 'template') {
      const fetchTemplates = async () => {
        try {
          const token = localStorage.getItem("lexdocx_token");
          const res = await fetch(`${API_BASE}/drafting/templates/`, {
            headers: { "Authorization": `Bearer ${token}` }
          });
          if (res.ok) {
            const data = await res.json();
            setTemplates(data);
          }
        } catch (err) {
          console.error("Templates fetch failed", err);
        }
      };
      fetchTemplates();
    }
  }, [method]);

  // Handle template selection
  const handleSelectTemplate = async (tpl) => {
    try {
      const token = localStorage.getItem("lexdocx_token");
      const res = await fetch(`${API_BASE}/drafting/templates/${tpl.id}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (res.ok) {
        const fullTpl = await res.json();
        setSelectedTemplate(fullTpl);
        const initialVars = {};
        if (fullTpl.variables) {
          fullTpl.variables.forEach(v => {
            initialVars[v.token_name] = v.default_value || "";
          });
        }
        setVariables(initialVars);
        setPreviewText(fullTpl.body_markdown || "");
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Live variable preview
  useEffect(() => {
    if (selectedTemplate) {
      let preview = selectedTemplate.body_markdown || "";
      Object.keys(variables).forEach(k => {
        const val = variables[k] || `{{${k}}}`;
        preview = preview.replaceAll(`{{${k}}}`, val);
      });
      setPreviewText(preview);
    }
  }, [variables, selectedTemplate]);

  // AI draft stream runner
  const handleAIDraft = async () => {
    setLoading(true);
    setError(null);
    setLoadingText("Initializing AI Drafting Engine...");

    const loadingStages = [
      "Analyzing drafting requirements...",
      "Drafting Definitions & Interpretation...",
      "Generating Operative Clauses...",
      "Adding Indian Law Compliance Protections...",
      "Compiling Indemnification & Liability limitations...",
      "Finalizing Execution Blocks & Placeholders..."
    ];
    let stageIdx = 0;
    const stageInterval = setInterval(() => {
      if (stageIdx < loadingStages.length - 1) {
        stageIdx++;
        setLoadingText(loadingStages[stageIdx]);
      }
    }, 4000);

    try {
      const token = localStorage.getItem("lexdocx_token");
      const terms = keyTerms[aiCategory] || keyTerms["Custom"];
      
      const response = await fetch(`${API_BASE}/drafting/contracts/ai-draft`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          contract_type: aiCategory,
          parties: parties,
          key_terms: terms,
          clause_ids: selectedClauses,
          drafting_preferences: draftingPreferences
        })
      });

      if (!response.ok) {
        throw new Error("Failed to start AI drafting stream");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let done = false;
      let finalData = null;

      while (!done) {
        const { value, done: doneReading } = await reader.read();
        done = doneReading;
        const chunk = decoder.decode(value);
        const lines = chunk.split("\n");
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const parsed = JSON.parse(line.substring(6));
              if (parsed.error) {
                throw new Error(parsed.error);
              }
              if (parsed.contract_id) {
                finalData = parsed;
              }
            } catch (jsonErr) {
              // Ignore incomplete chunks
            }
          }
        }
      }

      clearInterval(stageInterval);
      if (finalData && finalData.contract_id) {
        navigate(`/drafting/contracts/${finalData.contract_id}`);
      } else {
        throw new Error("Failed to receive contract creation details from stream.");
      }
    } catch (err) {
      clearInterval(stageInterval);
      setError(err.message);
      setLoading(false);
    }
  };

  // Template creation runner
  const handleTemplateDraft = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const payload = {
        template_id: selectedTemplate.id,
        title: `${selectedTemplate.name} Draft`,
        category: selectedTemplate.category,
        contract_type: "Internal",
        parties: [
          { name: variables["PARTY_A_NAME"] || "First Party", role: "Discloser" },
          { name: variables["PARTY_B_NAME"] || "Second Party", role: "Recipient" }
        ],
        variables: variables
      };
      
      const res = await fetch(`${API_BASE}/drafting/contracts/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error("Failed to create contract from template");
      const data = await res.json();
      navigate(`/drafting/contracts/${data.contract_id}`);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const renderClauseLibraryAdditions = () => {
    return (
      <div className="w-full bg-[#0b0f19] border border-slate-800 rounded-xl p-5 mt-6 text-left flex flex-col gap-3">
        <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider border-b border-slate-850 pb-2 flex items-center gap-2">
          <BookOpen size={14} className="text-amber-500" /> Clause Library Additions
        </h3>
        <p className="text-[10px] text-slate-400 mb-1">Select any library standard clauses to append to this contract.</p>
        {availableClauses.length === 0 ? (
          <p className="text-[10px] text-slate-505 italic">No standard clauses available in library.</p>
        ) : (
          <div className="max-h-40 overflow-y-auto flex flex-col gap-2.5 custom-scrollbar pr-1">
            {availableClauses.map((c) => {
              const isChecked = selectedClauses.includes(c.id);
              return (
                <label key={c.id} className="flex items-start gap-2.5 bg-slate-900/60 border border-slate-800 hover:border-slate-700 p-2.5 rounded-lg cursor-pointer transition text-xs">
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
                    className="mt-0.5 rounded text-blue-600 bg-slate-950 border-slate-800 w-3.5 h-3.5"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-250 truncate">{c.title}</p>
                    <p className="text-[9px] text-slate-500 uppercase font-semibold mt-0.5">{c.category}</p>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // Dropzone file upload hooks
  const onDrop = (acceptedFiles) => {
    setUploadedFile(acceptedFiles[0]);
    setUploadMetadata(prev => ({
      ...prev,
      title: acceptedFiles[0].name.replace(/\.[^/.]+$/, "")
    }));
  };
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'application/pdf': ['.pdf']
    },
    multiple: false
  });

  const handleUploadDraft = async () => {
    if (!uploadedFile) return;
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("lexdocx_token");
      const formData = new FormData();
      formData.append("file", uploadedFile);
      formData.append("title", uploadMetadata.title);
      formData.append("category", uploadMetadata.category);
      formData.append("contract_type", "Incoming");
      formData.append("governing_law", uploadMetadata.governing_law || "Indian Contract Act 1872");
      formData.append("jurisdiction", uploadMetadata.jurisdiction || "India");
      if (selectedClauses.length > 0) {
        formData.append("clause_ids", JSON.stringify(selectedClauses));
      }

      const res = await fetch(`${API_BASE}/drafting/contracts/upload-import`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`
        },
        body: formData
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Upload and text extraction failed.");
      }

      const data = await res.json();
      navigate(`/drafting/contracts/${data.contract_id}`);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070b13] text-[#e2e8f0] p-6 md:p-10 flex flex-col items-center">
      {/* Loading Overlay */}
      {loading && (
        <div className="fixed inset-0 bg-[#05070c]/90 backdrop-blur-md z-[100] flex flex-col justify-center items-center gap-6 p-8">
          <div className="relative">
            <div className="w-16 h-16 rounded-full border-t-2 border-r-2 border-blue-500 animate-spin" />
            <Cpu className="absolute inset-0 m-auto text-blue-400" size={24} />
          </div>
          <h3 className="text-xl font-bold text-slate-100 animate-pulse">{loadingText || "Processing..."}</h3>
          <p className="text-sm text-slate-500 tracking-wider uppercase font-semibold">Generative AI Drafting Studio</p>
        </div>
      )}

      {/* Main Header */}
      <div className="w-full max-w-5xl border-b border-slate-900 pb-6 mb-8 flex justify-between items-center shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Sparkles className="text-blue-500" size={24} />
            Contract Creation Wizard
          </h1>
          <p className="text-slate-400 text-xs mt-1 leading-relaxed">
            Generate, customize, or upload compliant commercial agreements.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-slate-900/60 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-400">
          <Info size={14} />
          <span>Need help?</span>
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <div className="w-full max-w-5xl bg-red-950/40 border border-red-900/50 text-red-300 p-4 rounded-xl mb-6 flex items-center gap-3">
          <ShieldAlert className="text-red-400 shrink-0" />
          <span className="text-sm">{error}</span>
        </div>
      )}

      {/* Stepper Header */}
      <div className="w-full max-w-4xl flex items-center justify-between mb-10 text-xs font-semibold px-4 shrink-0">
        {[
          { num: 1, label: "Choose Method" },
          { num: 2, label: "Configure Details" },
          { num: 3, label: "Review & Confirm" }
        ].map((s, idx, arr) => (
          <React.Fragment key={s.num}>
            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold border transition ${
                step === s.num 
                  ? "bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-500/20" 
                  : step > s.num 
                    ? "bg-slate-900 border-slate-800 text-green-400" 
                    : "bg-slate-950 border-slate-900 text-slate-600"
              }`}>
                {step > s.num ? <Check size={14} /> : s.num}
              </div>
              <span className={step === s.num ? "text-slate-200" : "text-slate-500"}>{s.label}</span>
            </div>
            {idx < arr.length - 1 && (
              <div className={`flex-1 h-[1px] mx-4 ${step > s.num ? "bg-slate-800" : "bg-slate-900"}`} />
            )}
          </React.Fragment>
        ))}
      </div>

      {/* WIZARD CONTAINER */}
      <div className="w-full max-w-5xl bg-slate-950/60 border border-slate-900 rounded-2xl p-6 md:p-8 flex-1 flex flex-col justify-between hover:shadow-2xl hover:border-slate-850/50 transition">
        
        {/* STEP 1: METHOD SELECTION */}
        {step === 1 && (
          <div className="flex-1 flex flex-col gap-6">
            <h2 className="text-lg font-bold text-slate-100 px-1">Choose Creation Method</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  id: "ai",
                  title: "🤖 AI Draft from Scratch",
                  desc: "State your contract requirements. Our fine-tuned Groq AI drafts a legally sound, compliant agreement under Indian law.",
                  icon: <Sparkles className="text-blue-500" size={28} />
                },
                {
                  id: "template",
                  title: "📋 From Firm Template",
                  desc: "Instantiate one of the firm's approved standard contract templates and fill out its variable placeholders.",
                  icon: <FileCode2 className="text-blue-500" size={28} />
                },
                {
                  id: "upload",
                  title: "📄 Upload & Import",
                  desc: "Upload a pre-existing DOCX or PDF contract to convert it to markdown, review revisions, and run AI analysis.",
                  icon: <UploadCloud className="text-blue-500" size={28} />
                }
              ].map((m) => (
                <div
                  key={m.id}
                  onClick={() => setMethod(m.id)}
                  className={`border rounded-2xl p-6 flex flex-col gap-4 cursor-pointer transition select-none hover:bg-slate-900/20 ${
                    method === m.id 
                      ? "bg-slate-900/50 border-blue-500 shadow-xl shadow-blue-500/5" 
                      : "bg-slate-950 border-slate-900"
                  }`}
                >
                  <div className="bg-slate-900 border border-slate-850 p-3 rounded-xl w-fit">{m.icon}</div>
                  <h3 className="text-base font-bold text-slate-200">{m.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{m.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2A: AI DRAFT OPTION */}
        {step === 2 && method === 'ai' && (
          <div className="flex-1 flex flex-col gap-6 w-full max-w-5xl">
            <div className="flex flex-col md:flex-row gap-8">
              <div className="flex-1 flex flex-col gap-6">
                <h2 className="text-lg font-bold text-slate-100">Contract Type &amp; Parties</h2>
                
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-semibold text-slate-400">Select Agreement Category</label>
                  <select
                    value={aiCategory}
                    onChange={(e) => setAiCategory(e.target.value)}
                    className="bg-slate-900 border border-slate-850 rounded-xl p-3 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
                  >
                    {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>

                {/* Dynamic Parties Form */}
                <div className="flex flex-col gap-4 border-t border-slate-900 pt-5">
                  <div className="flex justify-between items-center">
                    <h3 className="text-sm font-bold text-slate-300">Contract Parties</h3>
                    <button
                      onClick={() => setParties([...parties, { name: "", role: "", entity_type: "Company", email: "" }])}
                      className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-semibold"
                    >
                      <Plus size={14} /> Add Party
                    </button>
                  </div>

                  {parties.map((p, idx) => (
                    <div key={idx} className="bg-slate-900/30 border border-slate-900 rounded-xl p-4 flex flex-col gap-3 relative">
                      <button
                        onClick={() => setParties(parties.filter((_, i) => i !== idx))}
                        disabled={parties.length <= 2}
                        className="absolute top-4 right-4 text-slate-500 hover:text-red-400 disabled:opacity-50 transition"
                      >
                        <Trash2 size={16} />
                      </button>
                      <h4 className="text-xs font-bold text-blue-500 uppercase tracking-wider">Party {idx + 1} ({idx === 0 ? 'A' : 'B'})</h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Company or Individual Name"
                          value={p.name}
                          onChange={(e) => {
                            const updated = [...parties];
                            updated[idx].name = e.target.value;
                            setParties(updated);
                          }}
                          className="bg-slate-950 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-200"
                        />
                        <input
                          type="text"
                          placeholder="Role (e.g. Discloser, Recipient, Employee)"
                          value={p.role}
                          onChange={(e) => {
                            const updated = [...parties];
                            updated[idx].role = e.target.value;
                            setParties(updated);
                          }}
                          className="bg-slate-950 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-200"
                        />
                        <input
                          type="email"
                          placeholder="Signer Email"
                          value={p.email}
                          onChange={(e) => {
                            const updated = [...parties];
                            updated[idx].email = e.target.value;
                            setParties(updated);
                          }}
                          className="bg-slate-950 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-200"
                        />
                        <select
                          value={p.entity_type}
                          onChange={(e) => {
                            const updated = [...parties];
                            updated[idx].entity_type = e.target.value;
                            setParties(updated);
                          }}
                          className="bg-slate-955 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-400"
                        >
                          <option value="Company">Company</option>
                          <option value="Individual">Individual</option>
                          <option value="LLP">LLP</option>
                          <option value="Partnership">Partnership</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right side: Key Drafting Terms */}
              <div className="w-full md:w-80 bg-slate-900/10 border border-slate-900 rounded-2xl p-6 flex flex-col gap-4">
                <h3 className="text-sm font-bold text-slate-300">Key Drafting Terms</h3>
                <p className="text-slate-500 text-[10px] leading-relaxed">Customize AI inputs to focus the terms on your specific commercial requirements.</p>

                {aiCategory === 'NDA' && (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Protection Duration</label>
                      <input
                        type="text"
                        value={keyTerms.NDA.duration}
                        onChange={(e) => setKeyTerms({ ...keyTerms, NDA: { ...keyTerms.NDA, duration: e.target.value } })}
                        className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Confidentiality Scope</label>
                      <input
                        type="text"
                        value={keyTerms.NDA.scope}
                        onChange={(e) => setKeyTerms({ ...keyTerms, NDA: { ...keyTerms.NDA, scope: e.target.value } })}
                        className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Exclusions</label>
                      <input
                        type="text"
                        value={keyTerms.NDA.exclusions}
                        onChange={(e) => setKeyTerms({ ...keyTerms, NDA: { ...keyTerms.NDA, exclusions: e.target.value } })}
                        className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Return Window</label>
                      <input
                        type="text"
                        value={keyTerms.NDA.return_days}
                        onChange={(e) => setKeyTerms({ ...keyTerms, NDA: { ...keyTerms.NDA, return_days: e.target.value } })}
                        className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                      />
                    </div>
                  </div>
                )}

                {aiCategory === 'EmploymentAgreement' && (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Employee Role</label>
                      <input
                        type="text"
                        value={keyTerms.EmploymentAgreement.role}
                        onChange={(e) => setKeyTerms({ ...keyTerms, EmploymentAgreement: { ...keyTerms.EmploymentAgreement, role: e.target.value } })}
                        className="bg-slate-955 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Compensation Package</label>
                      <input
                        type="text"
                        value={keyTerms.EmploymentAgreement.compensation}
                        onChange={(e) => setKeyTerms({ ...keyTerms, EmploymentAgreement: { ...keyTerms.EmploymentAgreement, compensation: e.target.value } })}
                        className="bg-slate-955 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Notice Period</label>
                      <input
                        type="text"
                        value={keyTerms.EmploymentAgreement.notice_period}
                        onChange={(e) => setKeyTerms({ ...keyTerms, EmploymentAgreement: { ...keyTerms.EmploymentAgreement, notice_period: e.target.value } })}
                        className="bg-slate-955 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                      />
                    </div>
                  </div>
                )}

                {aiCategory !== 'NDA' && aiCategory !== 'EmploymentAgreement' && (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Governing Law Jurisdiction</label>
                      <input
                        type="text"
                        value={keyTerms.Custom.jurisdiction}
                        onChange={(e) => setKeyTerms({ ...keyTerms, Custom: { ...keyTerms.Custom, jurisdiction: e.target.value } })}
                        className="bg-slate-955 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xxs font-bold text-slate-500 uppercase">Drafting Notes</label>
                      <textarea
                        rows={4}
                        value={keyTerms.Custom.terms}
                        onChange={(e) => setKeyTerms({ ...keyTerms, Custom: { ...keyTerms.Custom, terms: e.target.value } })}
                        className="bg-slate-955 border border-slate-850 rounded-lg p-2 text-xs text-slate-200 focus:outline-none resize-none"
                      />
                    </div>
                  </div>
                )}

                {/* Advanced Drafting Preferences */}
                <div className="border-t border-slate-900 pt-4 mt-4 flex flex-col gap-4">
                  <h4 className="text-xxs font-bold text-slate-400 uppercase tracking-wider">Drafting Options</h4>
                  
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xxs font-bold text-slate-500 uppercase">Postural Alignment</label>
                    <select
                      value={draftingPreferences.posture}
                      onChange={(e) => setDraftingPreferences({ ...draftingPreferences, posture: e.target.value })}
                      className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200 focus:outline-none"
                    >
                      <option value="Neutral (Balanced)">Neutral (Balanced)</option>
                      <option value="Pro-Seller / Pro-Discloser">Pro-Seller / Pro-Discloser</option>
                      <option value="Pro-Buyer / Pro-Recipient">Pro-Buyer / Pro-Recipient</option>
                      <option value="Aggressive (One-sided)">Aggressive (One-sided)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xxs font-bold text-slate-500 uppercase">Style &amp; Tone</label>
                    <select
                      value={draftingPreferences.tone}
                      onChange={(e) => setDraftingPreferences({ ...draftingPreferences, tone: e.target.value })}
                      className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200 focus:outline-none"
                    >
                      <option value="Plain English (Modern, Clear)">Plain English (Modern, Clear)</option>
                      <option value="Legalese (Traditional, Formal)">Legalese (Traditional, Formal)</option>
                      <option value="Highly Detailed (Strict, Extensive)">Highly Detailed (Strict, Extensive)</option>
                      <option value="Simplified Outline (Short, Basic)">Simplified Outline (Short, Basic)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xxs font-bold text-slate-500 uppercase">Dispute Resolution</label>
                    <select
                      value={draftingPreferences.dispute_resolution}
                      onChange={(e) => setDraftingPreferences({ ...draftingPreferences, dispute_resolution: e.target.value })}
                      className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200 focus:outline-none"
                    >
                      <option value="Arbitration (Standard)">Arbitration (Standard)</option>
                      <option value="Court Litigation (Exclusive Jurisdiction)">Court Litigation (Exclusive Jurisdiction)</option>
                      <option value="Mutual Escalation then Arbitration">Mutual Escalation then Arbitration</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
            {renderClauseLibraryAdditions()}
          </div>
        )}
           {/* STEP 2B: FROM TEMPLATE */}
        {step === 2 && method === 'template' && (
          <div className="flex-1 flex flex-col gap-6 w-full max-w-5xl">
            <div className="flex flex-col md:flex-row gap-8">
              {/* Left side: Templates Selection & Variables Form */}
              <div className="flex-1 flex flex-col gap-6">
                {!selectedTemplate ? (
                  <>
                    <h2 className="text-lg font-bold text-slate-100">Select Template</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[450px] overflow-y-auto pr-2">
                      {templates.map(tpl => (
                        <div
                          key={tpl.id}
                          onClick={() => handleSelectTemplate(tpl)}
                          className="bg-slate-900 border border-slate-850 rounded-xl p-4 cursor-pointer hover:border-blue-500 transition hover:bg-slate-900/50 flex flex-col justify-between"
                        >
                          <div>
                            <span className="text-[10px] bg-blue-900/40 text-blue-400 border border-blue-900/30 px-2 py-0.5 rounded-full uppercase font-bold tracking-wider">{tpl.category}</span>
                            <h3 className="text-sm font-bold text-slate-200 mt-2">{tpl.name}</h3>
                            <p className="text-xs text-slate-400 mt-1">{tpl.description || "Firm standard template."}</p>
                          </div>
                          <div className="flex justify-between items-center mt-4 border-t border-slate-900 pt-3">
                            <span className="text-xxs text-slate-500">Used {tpl.usage_count} times</span>
                            {tpl.is_firm_standard && (
                              <span className="text-[10px] text-amber-400 flex items-center gap-1 font-bold">★ Firm Standard</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between items-center">
                      <h2 className="text-lg font-bold text-slate-100">Instantiate Variable Form</h2>
                      <button
                        onClick={() => setSelectedTemplate(null)}
                        className="text-xs text-blue-505 hover:underline font-semibold"
                      >
                        Change Template
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[450px] overflow-y-auto pr-2">
                      {Object.keys(variables).map((varKey) => (
                        <div key={varKey} className="flex flex-col gap-1.5 bg-slate-900/20 border border-slate-900 p-3 rounded-xl">
                          <label className="text-xs font-bold text-slate-400">{varKey.replace("_", " ")}</label>
                          <input
                            type="text"
                            value={variables[varKey]}
                            onChange={(e) => setVariables({ ...variables, [varKey]: e.target.value })}
                            className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Right side: Live Preview panel */}
              <div className="w-full md:w-96 bg-slate-900/30 border border-slate-900 rounded-2xl p-6 flex flex-col">
                <h3 className="text-sm font-bold text-slate-200 mb-2">Live Template Preview</h3>
                <div className="flex-1 bg-slate-955 border border-slate-905 rounded-xl p-4 overflow-y-auto max-h-[380px] text-xxs font-mono text-slate-400 leading-relaxed whitespace-pre-wrap">
                  {previewText || "Select a template on the left to see live preview."}
                </div>
              </div>
            </div>
            {selectedTemplate && renderClauseLibraryAdditions()}
          </div>
        )}

        {/* STEP 2C: UPLOAD & EDIT */}
        {step === 2 && method === 'upload' && (
          <div className="flex-1 flex flex-col gap-6 w-full max-w-5xl">
            <h2 className="text-lg font-bold text-slate-100">Upload Existing Document</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Drag and Drop */}
              <div 
                {...getRootProps()} 
                className={`border-2 border-dashed rounded-2xl p-10 flex flex-col justify-center items-center gap-4 cursor-pointer transition select-none ${
                  isDragActive ? "border-blue-500 bg-blue-900/5" : "border-slate-850 bg-slate-950 hover:bg-slate-900/20"
                }`}
              >
                <input {...getInputProps()} />
                <UploadCloud size={40} className="text-blue-500" />
                {uploadedFile ? (
                  <div className="text-center">
                    <p className="text-sm font-bold text-slate-200">{uploadedFile.name}</p>
                    <p className="text-xxs text-slate-500">{(uploadedFile.size / 1024).toFixed(1)} KB</p>
                  </div>
                ) : (
                  <div className="text-center">
                    <p className="text-sm font-semibold text-slate-200">Drag and drop file here, or click to browse</p>
                    <p className="text-xxs text-slate-500 mt-1">Supports DOCX and PDF extensions</p>
                  </div>
                )}
              </div>

              {/* Metadata Form */}
              <div className="flex flex-col gap-4 bg-slate-900/10 border border-slate-900 p-5 rounded-2xl">
                <h3 className="text-sm font-bold text-slate-200 border-b border-slate-900 pb-2">Contract Metadata</h3>
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-xxs font-bold text-slate-500 uppercase">Document Title</label>
                    <input
                      type="text"
                      value={uploadMetadata.title}
                      onChange={(e) => setUploadMetadata({ ...uploadMetadata, title: e.target.value })}
                      placeholder="e.g. Sales Consultant SLA"
                      className="bg-slate-955 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xxs font-bold text-slate-500 uppercase">Agreement Type</label>
                    <select
                      value={uploadMetadata.category}
                      onChange={(e) => setUploadMetadata({ ...uploadMetadata, category: e.target.value })}
                      className="bg-slate-955 border border-slate-850 rounded-lg p-2 text-xs text-slate-300"
                    >
                      {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xxs font-bold text-slate-500 uppercase">Governing Law Jurisdiction</label>
                    <input
                      type="text"
                      value={uploadMetadata.governing_law}
                      onChange={(e) => setUploadMetadata({ ...uploadMetadata, governing_law: e.target.value })}
                      className="bg-slate-955 border border-slate-850 rounded-lg p-2 text-xs text-slate-200"
                    />
                  </div>
                </div>
              </div>
            </div>
            {uploadedFile && renderClauseLibraryAdditions()}
          </div>
        )}

        {/* STEP 3: CONFIRM & SUBMIT */}
        {step === 3 && (
          <div className="flex-1 flex flex-col gap-6 justify-center items-center py-10 max-w-lg mx-auto text-center">
            <div className="w-16 h-16 rounded-full bg-blue-600/10 border border-blue-500/30 flex items-center justify-center mb-2">
              <CheckCircle2 className="text-blue-400" size={32} />
            </div>
            <h2 className="text-xl font-bold text-slate-100">Review &amp; Confirm Creation</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Verify your setup and click generate below. The agreement draft will open in the Drafting Studio for fine-grained edits and review.
            </p>

            <div className="w-full bg-slate-900/30 border border-slate-900 rounded-xl p-5 mt-4 text-left flex flex-col gap-3 font-semibold text-xs text-slate-300">
              <div className="flex justify-between border-b border-slate-900 pb-2">
                <span className="text-slate-500">Method:</span>
                <span>{method === 'ai' ? "🤖 AI Draft" : method === 'template' ? "📋 Firm Template" : "📄 File Upload"}</span>
              </div>
              {method === 'ai' && (
                <>
                  <div className="flex justify-between border-b border-slate-900 pb-2">
                    <span className="text-slate-500">Type:</span>
                    <span>{aiCategory}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-900 pb-2">
                    <span className="text-slate-500">Signers Count:</span>
                    <span>{parties.length} Parties</span>
                  </div>
                </>
              )}
              {method === 'template' && (
                <>
                  <div className="flex justify-between border-b border-slate-900 pb-2">
                    <span className="text-slate-500">Template name:</span>
                    <span>{selectedTemplate?.name}</span>
                  </div>
                </>
              )}
              {method === 'upload' && (
                <>
                  <div className="flex justify-between border-b border-slate-900 pb-2">
                    <span className="text-slate-500">File uploaded:</span>
                    <span>{uploadedFile?.name}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* STEP BUTTONS */}
        <div className="mt-8 border-t border-slate-900 pt-6 flex justify-between shrink-0">
          <button
            onClick={() => {
              if (step > 1) setStep(step - 1);
            }}
            disabled={step === 1}
            className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 border border-slate-850 hover:bg-slate-800 disabled:opacity-30 rounded-xl text-xs font-semibold transition"
          >
            <ArrowLeft size={14} /> Back
          </button>
          
          <button
            onClick={() => {
              if (step < 3) {
                // Perform validation
                if (step === 1 && !method) {
                  setError("Please select a method to continue.");
                  return;
                }
                if (step === 2 && method === 'template' && !selectedTemplate) {
                  setError("Please select a template to instantiate.");
                  return;
                }
                if (step === 2 && method === 'upload' && !uploadedFile) {
                  setError("Please drag-and-drop a file to upload.");
                  return;
                }
                setError(null);
                setStep(step + 1);
              } else {
                // Final submission
                if (method === 'ai') handleAIDraft();
                else if (method === 'template') handleTemplateDraft();
                else if (method === 'upload') handleUploadDraft();
              }
            }}
            className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-blue-500/10"
          >
            {step === 3 ? "Create Contract" : "Next"} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
