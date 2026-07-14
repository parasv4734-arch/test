import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Key, Mail, Loader2 } from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ email, password })
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || "Authentication failed.");
      }

      const data = await response.json();
      localStorage.setItem("lexdocx_token", data.access_token);
      
      // Redirect to wizard or dashboard
      navigate("/firm/draft");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#05070c] flex flex-col justify-center items-center p-6 text-[#e2e8f0]">
      <div className="w-full max-w-md bg-slate-950/60 border border-slate-900 rounded-2xl p-8 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="bg-blue-600/10 p-3 rounded-2xl border border-blue-500/20 mb-4">
            <Shield className="text-blue-500" size={32} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">LEXDOCX CLM Portal</h1>
          <p className="text-xs text-slate-500 mt-1.5 uppercase tracking-widest">Enterprise Access</p>
        </div>

        {error && (
          <div className="bg-red-950/30 border border-red-900/60 text-red-300 text-xs p-3.5 rounded-lg mb-6">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
              <Mail size={14} className="text-slate-500" />
              Corporate Email Address
            </label>
            <input 
              type="email" 
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="m.thorne@lexdocx.com"
              className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
              <Key size={14} className="text-slate-500" />
              Security Password
            </label>
            <input 
              type="password" 
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 text-white font-semibold py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-50 mt-4 shadow-lg shadow-blue-500/15"
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Validating Credentials...
              </>
            ) : (
              "Access System"
            )}
          </button>
        </form>

        <div className="border-t border-slate-900/60 mt-8 pt-6 text-center text-[10px] text-slate-600 leading-relaxed">
          Default seed credentials:<br />
          Email: <span className="font-semibold text-slate-400">m.thorne@lexdocx.com</span> | Password: <span className="font-semibold text-slate-400">Password123!</span>
        </div>
      </div>
    </div>
  );
}
