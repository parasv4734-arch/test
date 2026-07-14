import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { 
  FileText, CheckSquare, Square, Edit3, Image, Award, Loader2, 
  CheckCircle2, AlertTriangle, ShieldCheck, Mail, ShieldAlert, Sparkles 
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function SigningPortal() {
  const { token } = useParams();

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  
  // Agreement Check
  const [agreed, setAgreed] = useState(false);

  // Tabs: 'type' | 'draw' | 'upload'
  const [sigTab, setSigTab] = useState("type");
  
  // Tab 1: Type
  const [typedName, setTypedName] = useState("");
  const [fontStyle, setFontStyle] = useState("font-serif font-semibold italic text-3xl");

  // Tab 2: Draw
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Tab 3: Upload
  const [uploadedB64, setUploadedB64] = useState("");

  const fetchSigningDetails = async () => {
    try {
      const res = await fetch(`${API_BASE}/drafting/public/sign/${token}`);
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Invalid or expired signing token.");
      }
      const data = await res.json();
      setDetails(data);
      setTypedName(data.signer_name);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSigningDetails();
  }, [token]);

  // HTML5 Drawing Canvas Pads Handlers
  useEffect(() => {
    if (sigTab === 'draw' && canvasRef.current) {
      const canvas = canvasRef.current;
      // Clear scale issues by matching width/height attributes to style size
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
      const ctx = canvas.getContext("2d");
      ctx.strokeStyle = "#3b82f6";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
    }
  }, [sigTab]);

  const getCoordinates = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { offsetX: 0, offsetY: 0 };
    const rect = canvas.getBoundingClientRect();
    if (e.touches && e.touches[0]) {
      return {
        offsetX: e.touches[0].clientX - rect.left,
        offsetY: e.touches[0].clientY - rect.top
      };
    }
    return {
      offsetX: e.nativeEvent.clientX - rect.left,
      offsetY: e.nativeEvent.clientY - rect.top
    };
  };

  const startDrawing = (e) => {
    e.preventDefault();
    const { offsetX, offsetY } = getCoordinates(e);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.beginPath();
    ctx.moveTo(offsetX, offsetY);
    setIsDrawing(true);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const { offsetX, offsetY } = getCoordinates(e);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.lineTo(offsetX, offsetY);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  // Upload handler
  const handleUploadImage = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (uploadEvent) => {
        setUploadedB64(uploadEvent.target.result);
      };
      reader.readAsDataURL(file);
    }
  };

  // Submit Signature
  const handleSubmit = async () => {
    if (!agreed) {
      alert("You must consent to the electronic signature agreement.");
      return;
    }

    setSubmitting(true);
    setError(null);

    let finalSigB64 = "";

    if (sigTab === 'type') {
      // Draw typed text onto a canvas to pass as base64
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 100;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = "italic 32px Georgia";
      ctx.fillStyle = "#031635";
      ctx.fillText(typedName, 20, 60);
      finalSigB64 = canvas.toDataURL("image/png");
    } else if (sigTab === 'draw') {
      const canvas = canvasRef.current;
      if (canvas) {
        finalSigB64 = canvas.toDataURL("image/png");
      }
    } else {
      finalSigB64 = uploadedB64;
    }

    try {
      const res = await fetch(`${API_BASE}/drafting/public/sign/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signature_type: sigTab === 'type' ? "Typed" : sigTab === 'draw' ? "Drawn" : "Uploaded",
          signature_image_b64: finalSigB64,
          agreed: true
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to submit signature.");
      }
      setSuccess(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070b13] flex justify-center items-center py-40">
        <Loader2 className="text-blue-500 animate-spin" size={40} />
      </div>
    );
  }

  if (error && !details) {
    return (
      <div className="min-h-screen bg-[#070b13] flex flex-col justify-center items-center p-6 text-center select-none">
        <div className="bg-red-950/20 border border-red-900/40 p-8 rounded-2xl max-w-md flex flex-col items-center gap-4">
          <ShieldAlert className="text-red-400" size={40} />
          <h2 className="text-lg font-bold text-slate-100">Portal Link Invalid</h2>
          <p className="text-xs text-slate-400 leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="min-h-screen bg-[#070b13] flex flex-col justify-center items-center p-6 text-center select-none">
        <div className="bg-slate-950 border border-slate-900 p-8 rounded-2xl max-w-lg flex flex-col items-center gap-5 hover:shadow-2xl transition">
          <div className="w-16 h-16 rounded-full bg-green-950/20 border border-green-500/30 flex items-center justify-center mb-2">
            <CheckCircle2 className="text-green-400" size={36} />
          </div>
          <h2 className="text-xl font-bold text-slate-100">Document Successfully Executed</h2>
          <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
            Thank you, <b>{details.signer_name}</b>. Your signature has been securely appended. The finalized PDF copy and audit trailing trail logs have been emailed to all parties.
          </p>

          <div className="w-full bg-[#05070c] border border-slate-900 p-4 rounded-xl flex items-center gap-3 text-left">
            <Mail className="text-blue-400 shrink-0" size={18} />
            <div className="min-w-0">
              <p className="text-xxs font-bold text-slate-500 uppercase">Enclosed Recipient Copy</p>
              <p className="text-xs text-slate-350 truncate mt-0.5">{details.signer_email}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070b13] text-[#e2e8f0] flex flex-col h-screen overflow-hidden">
      {/* Top logo header */}
      <header className="h-14 bg-slate-950 border-b border-slate-900 px-6 flex justify-between items-center shrink-0 select-none">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-blue-600 flex items-center justify-center font-bold text-white text-xs">L</div>
          <span className="font-bold text-sm text-slate-200">LEXDOCX <span className="text-blue-500 text-xs">Signer Portal</span></span>
        </div>
        <div className="flex items-center gap-1.5 text-xxs font-bold text-slate-500 uppercase bg-slate-900 border border-slate-850 px-2.5 py-1 rounded-full">
          <Award size={12} className="text-amber-400" /> Secure e-Signature
        </div>
      </header>

      {/* Main Container split */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Side: Document Preview */}
        <div className="flex-1 bg-[#05070c] p-6 flex flex-col overflow-hidden">
          <div className="flex items-center gap-2 mb-3 select-none">
            <FileText className="text-slate-500" size={16} />
            <h2 className="text-sm font-bold text-slate-200 truncate">{details.contract_title}</h2>
          </div>

          <div className="flex-1 bg-slate-950 border border-slate-900 rounded-2xl p-6 overflow-y-auto custom-scrollbar font-sans text-xs leading-relaxed text-slate-350 whitespace-pre-wrap">
            {details.body_markdown}
          </div>
        </div>

        {/* Right Side: Signing Console */}
        <div className="w-full md:w-96 border-t md:border-t-0 md:border-l border-slate-900 bg-slate-950 p-6 flex flex-col justify-between overflow-y-auto custom-scrollbar shrink-0 select-none">
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Signer Identity</h3>
              <p className="text-sm font-bold text-slate-200 mt-1">{details.signer_name}</p>
              <p className="text-xxs text-slate-500 mt-0.5">{details.signer_email} • {details.signer_role}</p>
            </div>

            {/* Electronic signature consent */}
            <div 
              onClick={() => setAgreed(!agreed)}
              className={`border rounded-xl p-3.5 flex items-start gap-3 cursor-pointer transition ${
                agreed ? "bg-blue-900/10 border-blue-900/40" : "bg-slate-900/20 border-slate-900"
              }`}
            >
              {agreed ? (
                <CheckSquare size={16} className="text-blue-400 shrink-0 mt-0.5" />
              ) : (
                <Square size={16} className="text-slate-600 shrink-0 mt-0.5" />
              )}
              <p className="text-[10px] text-slate-400 leading-normal font-semibold">
                I consent to conduct this transaction electronically. My signature will be binding on this agreement.
              </p>
            </div>

            {/* Signature input tabs */}
            <div className="flex flex-col gap-3">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Signature Method</span>
              <div className="flex bg-slate-900 p-1 rounded-xl text-xxs font-bold text-slate-500">
                <button
                  onClick={() => setSigTab("type")}
                  className={`flex-1 py-1.5 rounded-lg transition ${sigTab === 'type' ? "bg-slate-950 text-slate-200" : "hover:text-slate-350"}`}
                >
                  Type
                </button>
                <button
                  onClick={() => setSigTab("draw")}
                  className={`flex-1 py-1.5 rounded-lg transition ${sigTab === 'draw' ? "bg-slate-950 text-slate-200" : "hover:text-slate-350"}`}
                >
                  Draw
                </button>
                <button
                  onClick={() => setSigTab("upload")}
                  className={`flex-1 py-1.5 rounded-lg transition ${sigTab === 'upload' ? "bg-slate-950 text-slate-200" : "hover:text-slate-350"}`}
                >
                  Upload
                </button>
              </div>

              {/* Tab 1 Content: Type */}
              {sigTab === 'type' && (
                <div className="flex flex-col gap-3">
                  <input
                    type="text"
                    value={typedName}
                    onChange={(e) => setTypedName(e.target.value)}
                    className="bg-slate-900 border border-slate-850 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none"
                    placeholder="Enter your name"
                  />
                  
                  {/* Style buttons */}
                  <div className="flex gap-2">
                    {[
                      { id: 1, style: "font-serif italic font-semibold text-3xl font-fancy1" },
                      { id: 2, style: "font-sans uppercase tracking-widest font-black text-2xl" },
                      { id: 3, style: "font-mono font-bold text-2xl" }
                    ].map(st => (
                      <button
                        key={st.id}
                        onClick={() => setFontStyle(st.style)}
                        className={`flex-1 border p-2 rounded-lg text-slate-400 text-xxs font-semibold bg-slate-900/30 ${
                          fontStyle === st.style ? "border-blue-500 bg-slate-900" : "border-slate-900"
                        }`}
                      >
                        Style {st.id}
                      </button>
                    ))}
                  </div>

                  {/* Render preview */}
                  <div className="bg-white border border-slate-200 p-6 rounded-xl flex items-center justify-center min-h-[100px] shadow-sm select-none">
                    <span style={{ fontFamily: 'Dancing Script, cursive' }} className={`text-slate-950 ${fontStyle}`}>
                      {typedName || "Enter Name"}
                    </span>
                  </div>
                </div>
              )}

              {/* Tab 2 Content: Draw */}
              {sigTab === 'draw' && (
                <div className="flex flex-col gap-2">
                  <div className="relative border border-slate-900 bg-white rounded-xl h-40 overflow-hidden cursor-crosshair">
                    <canvas
                      ref={canvasRef}
                      onMouseDown={startDrawing}
                      onMouseMove={draw}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                      onTouchStart={startDrawing}
                      onTouchMove={draw}
                      onTouchEnd={stopDrawing}
                      className="absolute inset-0 w-full h-full"
                    />
                  </div>
                  <button
                    onClick={clearCanvas}
                    className="text-right text-xxs text-blue-500 hover:underline font-semibold"
                  >
                    Clear Board
                  </button>
                </div>
              )}

              {/* Tab 3 Content: Upload */}
              {sigTab === 'upload' && (
                <div className="flex flex-col gap-3">
                  <div className="border border-dashed border-slate-900 rounded-xl p-6 flex flex-col items-center justify-center gap-2 bg-[#05070c] relative cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadImage}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <Image className="text-slate-500" size={24} />
                    <span className="text-xxs text-slate-500">Select signature image png/jpg</span>
                  </div>
                  {uploadedB64 && (
                    <div className="bg-white p-4 rounded-xl border border-slate-200 flex justify-center items-center max-h-[80px]">
                      <img src={uploadedB64} alt="Signature Preview" className="max-h-[60px] object-contain" />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Action button */}
          <div className="mt-8 border-t border-slate-900 pt-5 flex flex-col gap-3">
            {error && (
              <div className="bg-red-950/20 border border-red-900/30 p-2.5 rounded-lg text-xxs text-red-400 flex items-center gap-1.5">
                <AlertTriangle size={12} /> {error}
              </div>
            )}
            <button
              onClick={handleSubmit}
              disabled={submitting || !agreed}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-xl py-3 text-xs font-bold transition flex justify-center items-center gap-1.5 shadow-lg shadow-blue-500/10"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Executing...
                </>
              ) : (
                <>
                  <ShieldCheck size={14} />
                  Execute Document
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
