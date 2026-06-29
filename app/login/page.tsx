"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store/authStore";
import { useToast } from "@/components/Toast";

export default function LoginPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const { setAuth, token, initialize, initialized } = useAuthStore();

  // Mode & Tabs
  const [authRole, setAuthRole] = useState<"firm" | "client">("firm");
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [loading, setLoading] = useState(false);

  // Login inputs
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  // Registration inputs
  const [regEmail, setRegEmail] = useState("");
  const [regFirstName, setRegFirstName] = useState("");
  const [regLastName, setRegLastName] = useState("");
  const [regCorporateUsername, setRegCorporateUsername] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regTitle, setRegTitle] = useState("Senior Partner");

  // Client Portal inputs
  const [clientEmail, setClientEmail] = useState("");
  const [clientPin, setClientPin] = useState("");

  // Password reset states
  const [isTempPasswordRequired, setIsTempPasswordRequired] = useState(false);
  const [tempToken, setTempToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    if (initialized && token && !isTempPasswordRequired) {
      router.push("/dashboard");
    }
  }, [initialized, token, isTempPasswordRequired, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      showToast("Please fill in all fields", "warning", "warning");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Login failed");
      }

      showToast("Authenticated successfully!", "verified", "success");

      if (data.user.isTemporaryPassword) {
        setIsTempPasswordRequired(true);
        setTempToken(data.token);
        showToast("First-time login: Password change required.", "lock_reset", "info");
      } else {
        setAuth(data.token, data.user.role, data.user);
        router.push("/dashboard");
      }
    } catch (err: any) {
      showToast(err.message || "Invalid credentials", "error", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !regEmail.trim() ||
      !regFirstName.trim() ||
      !regLastName.trim() ||
      !regCorporateUsername.trim() ||
      !regPassword.trim()
    ) {
      showToast("All fields are required to register.", "warning", "warning");
      return;
    }

    if (regPassword.length < 8) {
      showToast("Password must be at least 8 characters long", "warning", "warning");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: regEmail,
          firstName: regFirstName,
          lastName: regLastName,
          corporateUsername: regCorporateUsername,
          password: regPassword,
          title: regTitle
        })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Registration failed");
      }

      showToast("Admin account registered successfully! Please sign in.", "check_circle", "success");
      
      // Reset registration form & return to login view
      setUsername(regCorporateUsername);
      setIsRegisterMode(false);
      setRegEmail("");
      setRegFirstName("");
      setRegLastName("");
      setRegCorporateUsername("");
      setRegPassword("");
    } catch (err: any) {
      showToast(err.message || "Failed to register account", "error", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleClientLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientEmail.trim() || !clientPin.trim()) {
      showToast("Please enter client email and PIN.", "warning", "warning");
      return;
    }
    showToast("SSO/Client portal connection error. Please contact firm administrator.", "info", "info");
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast("Password must be at least 8 characters long", "warning", "warning");
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast("Passwords do not match", "error", "error");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tempToken}`
        },
        body: JSON.stringify({ newPassword })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Password update failed");
      }

      showToast("Password updated! Please sign in with your new password.", "check_circle", "success");
      setIsTempPasswordRequired(false);
      setPassword("");
      setTempToken("");
    } catch (err: any) {
      showToast(err.message || "Failed to update password", "error", "error");
    } finally {
      setLoading(false);
    }
  };

  if (!initialized) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#031635] text-white">
        <div className="flex flex-col items-center gap-4 animate-pulse">
          <span className="material-symbols-outlined text-[48px] text-[#d8e2ff] animate-spin">hourglass_empty</span>
          <p className="text-lg font-semibold tracking-wider">Initializing Session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row bg-[#fbf8fc] text-[#1b1b1e] font-sans">
      
      {/* Left Side: Authentication Interface */}
      <section className="w-full md:w-[45%] lg:w-[40%] bg-white flex flex-col px-8 py-12 md:px-12 md:py-16 justify-between overflow-y-auto min-h-screen">
        
        {/* Brand Identity */}
        <div className="flex items-center gap-2 mb-10 shrink-0">
          <span className="material-symbols-outlined text-[#031635] text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>
            balance
          </span>
          <h1 className="text-xl font-bold text-[#031635] tracking-tight">LexDocx</h1>
        </div>

        {/* Main Card Content */}
        <div className="max-w-[420px] w-full mx-auto flex flex-col justify-center flex-grow">
          
          {/* Header */}
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-[#1b1b1e] mb-1">
              {isTempPasswordRequired 
                ? "Secure Password Setup" 
                : isRegisterMode 
                ? "Firm Registration" 
                : authRole === "firm" 
                ? "Welcome Back" 
                : "Client Portal"}
            </h2>
            <p className="text-xs text-[#44474e]">
              {isTempPasswordRequired 
                ? "First-time security activation." 
                : isRegisterMode 
                ? "Register a new administrative account." 
                : authRole === "firm" 
                ? "Access your legal workspace with enterprise security." 
                : "Confidential document portal for clients."}
            </p>
          </div>

          {/* Form and Toggles */}
          {!isTempPasswordRequired ? (
            <>
              {/* Tab Switcher */}
              <div className="flex gap-6 border-b border-[#c5c6cf] mb-6">
                <button
                  type="button"
                  onClick={() => { setAuthRole("firm"); setIsRegisterMode(false); }}
                  className={`pb-2 text-xs font-bold uppercase tracking-wider transition-all border-none bg-transparent cursor-pointer ${
                    authRole === "firm" 
                      ? "border-b-2 border-[#031635] text-[#031635] font-extrabold" 
                      : "text-[#586377] hover:text-[#031635]"
                  }`}
                >
                  Firm Access
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthRole("client"); setIsRegisterMode(false); }}
                  className={`pb-2 text-xs font-bold uppercase tracking-wider transition-all border-none bg-transparent cursor-pointer ${
                    authRole === "client" 
                      ? "border-b-2 border-[#031635] text-[#031635] font-extrabold" 
                      : "text-[#586377] hover:text-[#031635]"
                  }`}
                >
                  Client Portal
                </button>
              </div>

              {/* Views */}
              {authRole === "firm" ? (
                !isRegisterMode ? (
                  /* Firm Login Form */
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="login-username" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                        EMAIL OR CORPORATE ID
                      </label>
                      <input
                        id="login-username"
                        type="text"
                        required
                        placeholder="e.g. m.thorne"
                        className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex justify-between items-center">
                        <label htmlFor="login-password" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                          PASSWORD
                        </label>
                        <a href="#" className="text-[10px] text-[#031635] font-semibold hover:underline">
                          FORGOT PASSWORD?
                        </a>
                      </div>
                      <input
                        id="login-password"
                        type="password"
                        required
                        placeholder="••••••••"
                        className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-12 bg-[#031635] hover:opacity-95 disabled:opacity-50 text-white font-bold rounded-lg text-sm transition-all active:scale-[0.98] cursor-pointer border-none flex items-center justify-center gap-2 mt-4"
                    >
                      {loading && <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>}
                      Sign In
                    </button>
                  </form>
                ) : (
                  /* Firm Register Form */
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="reg-firstname" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                          FIRST NAME
                        </label>
                        <input
                          id="reg-firstname"
                          type="text"
                          required
                          placeholder="e.g. Jane"
                          className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                          value={regFirstName}
                          onChange={(e) => setRegFirstName(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="reg-lastname" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                          LAST NAME
                        </label>
                        <input
                          id="reg-lastname"
                          type="text"
                          required
                          placeholder="e.g. Doe"
                          className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                          value={regLastName}
                          onChange={(e) => setRegLastName(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="reg-email" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                        EMAIL ADDRESS
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        required
                        placeholder="e.g. j.doe@lexdocx.com"
                        className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="reg-corporate-username" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                        CORPORATE USERNAME
                      </label>
                      <input
                        id="reg-corporate-username"
                        type="text"
                        required
                        placeholder="e.g. j.doe"
                        className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                        value={regCorporateUsername}
                        onChange={(e) => setRegCorporateUsername(e.target.value)}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="reg-password" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                        PASSWORD
                      </label>
                      <input
                        id="reg-password"
                        type="password"
                        required
                        placeholder="Min. 8 characters"
                        className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="reg-title" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                        ADMIN TITLE
                      </label>
                      <select
                        id="reg-title"
                        className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                        value={regTitle}
                        onChange={(e) => setRegTitle(e.target.value)}
                      >
                        <option value="Senior Partner">Senior Partner</option>
                        <option value="Junior Partner">Junior Partner</option>
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-12 bg-[#031635] hover:opacity-95 disabled:opacity-50 text-white font-bold rounded-lg text-sm transition-all active:scale-[0.98] cursor-pointer border-none flex items-center justify-center gap-2 mt-4"
                    >
                      {loading && <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>}
                      Register Account
                    </button>
                  </form>
                )
              ) : (
                /* Client Login Form */
                <form onSubmit={handleClientLogin} className="space-y-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="client-email" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                      CLIENT EMAIL
                    </label>
                    <input
                      id="client-email"
                      type="email"
                      required
                      placeholder="e.g. client@lexingtoncap.com"
                      className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="client-pin" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                      SECURE PIN / CODE
                    </label>
                    <input
                      id="client-pin"
                      type="password"
                      required
                      placeholder="••••"
                      maxLength={6}
                      className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                      value={clientPin}
                      onChange={(e) => setClientPin(e.target.value)}
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full h-12 bg-[#031635] hover:opacity-95 text-white font-bold rounded-lg text-sm transition-all active:scale-[0.98] cursor-pointer border-none"
                  >
                    Enter Client Portal
                  </button>
                </form>
              )}

              {/* Divider */}
              <div className="relative my-6 text-center shrink-0">
                <hr className="border-[#c5c6cf]" />
                <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-4 bg-white text-[10px] font-bold text-[#44474e] tracking-wider uppercase">
                  OR CONTINUE WITH
                </span>
              </div>

              {/* SSO Buttons */}
              <div className="grid grid-cols-2 gap-4 mb-6 shrink-0">
                <button
                  type="button"
                  onClick={() => showToast("Google SSO authentication is simulated.", "info", "info")}
                  className="h-12 border border-[#c5c6cf] flex items-center justify-center gap-2 hover:bg-[#f5f3f6] transition-all rounded-lg bg-transparent cursor-pointer active:scale-[0.98]"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"></path>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"></path>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"></path>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"></path>
                  </svg>
                  <span className="text-xs font-semibold text-[#1b1b1e]">Google</span>
                </button>
                <button
                  type="button"
                  onClick={() => showToast("Microsoft SSO authentication is simulated.", "info", "info")}
                  className="h-12 border border-[#c5c6cf] flex items-center justify-center gap-2 hover:bg-[#f5f3f6] transition-all rounded-lg bg-transparent cursor-pointer active:scale-[0.98]"
                >
                  <svg className="w-5 h-5" viewBox="0 0 23 23">
                    <path d="M0 0h23v23H0z" fill="#f3f3f3"></path>
                    <path d="M1 1h10v10H1z" fill="#f35325"></path>
                    <path d="M12 1h10v10H12z" fill="#81bc06"></path>
                    <path d="M1 12h10v10H1z" fill="#05a6f0"></path>
                    <path d="M12 12h10v10H12z" fill="#ffba08"></path>
                  </svg>
                  <span className="text-xs font-semibold text-[#1b1b1e]">Microsoft</span>
                </button>
              </div>

              {/* Mode Toggle Link */}
              {authRole === "firm" && (
                <p className="text-center text-xs text-[#44474e] mt-4 shrink-0">
                  {isRegisterMode ? "Already have an admin account? " : "Don't have an account? "}
                  <button
                    type="button"
                    onClick={() => setIsRegisterMode(!isRegisterMode)}
                    className="text-[#031635] font-bold hover:underline bg-transparent border-none cursor-pointer"
                  >
                    {isRegisterMode ? "Back to Login" : "Request Access"}
                  </button>
                </p>
              )}
            </>
          ) : (
            /* First-Time Password Reset Flow */
            <form onSubmit={handlePasswordReset} className="space-y-4">
              <div className="p-3 bg-[#e8f0fe] border border-blue-200 text-xs leading-relaxed text-blue-800 rounded-lg flex gap-2 items-start mb-4">
                <span className="material-symbols-outlined text-[18px] shrink-0">info</span>
                <span>You are logging in with a temporary password. You must set a new secure password to activate your account.</span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="reset-new-password" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                  NEW SECURE PASSWORD
                </label>
                <input
                  id="reset-new-password"
                  type="password"
                  required
                  placeholder="Min. 8 characters"
                  className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="reset-confirm-password" className="text-[10px] font-bold text-[#44474e] uppercase tracking-wider">
                  CONFIRM PASSWORD
                </label>
                <input
                  id="reset-confirm-password"
                  type="password"
                  required
                  placeholder="Re-enter password"
                  className="w-full h-12 px-4 bg-[#f5f3f6] border border-[#c5c6cf] focus:border-[#031635] rounded-lg text-sm outline-none transition-all"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 bg-[#031635] hover:opacity-95 disabled:opacity-50 text-white font-bold rounded-lg text-sm transition-all active:scale-[0.98] cursor-pointer border-none flex items-center justify-center gap-2 mt-4"
              >
                {loading && <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>}
                Update Password &amp; Activate
              </button>

              <button
                type="button"
                className="w-full text-center text-xs text-[#586377] hover:underline bg-transparent border-none cursor-pointer py-2"
                onClick={() => {
                  setIsTempPasswordRequired(false);
                  setTempToken("");
                }}
              >
                Back to Sign In
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <footer className="pt-4 border-t border-[#c5c6cf] flex justify-between items-center shrink-0">
          <p className="text-[10px] text-[#44474e]">© 2024 LexDocx Enterprise</p>
          <div className="flex gap-4">
            <a href="#" className="text-[10px] text-[#44474e] hover:text-[#031635]">Support</a>
            <a href="#" className="text-[10px] text-[#44474e] hover:text-[#031635]">Privacy</a>
          </div>
        </footer>

      </section>

      {/* Right Side: Brand Visual & Testimonial */}
      <section className="hidden md:flex flex-1 relative bg-[#1a2b4b] items-center justify-center overflow-hidden">
        
        {/* Background Image with Overlay */}
        <div className="absolute inset-0 z-0 opacity-40 grayscale mix-blend-overlay">
          <img
            alt="Executive Office"
            className="w-full h-full object-cover"
            src="https://lh3.googleusercontent.com/aida-public/AB6AXuDgQK9_3IzG8cRrjy9lSSvheK7s0k0HccDI1Nk2V-niKY4G5X-QopuydY0HNP5Z4_gQJyuCmuh4HhM4S9J6yTUU6ApxO3ZLYDfOCQXwM4HanI1O3poq5D92NPjZiLdT-es5_8araGL20RXB4Az3h0aaERVLAq4FWGrBpLR6yKfBPBpDEmjk9ojcKTAyGeBQ8PMW8qUwGe9a3KszVsyYhpUUBMInQkH2a60OUey8-N6SDnlyJdtU4v24IQa2VV8MmnbqGLCsran3YfIo"
          />
        </div>

        {/* Decorative Overlay */}
        <div className="absolute inset-0 bg-gradient-to-tr from-[#1a2b4b] via-transparent to-[#1a2b4b]/20 z-10"></div>
        
        {/* Content Container */}
        <div className="relative z-20 px-16 max-w-2xl text-left">
          
          <div className="mb-6 inline-block px-3 py-1 bg-[#d5e0f7]/20 backdrop-blur-sm rounded-lg border border-white/10">
            <span className="text-[10px] font-bold text-[#d8e2ff] tracking-[0.2em] uppercase">Enterprise Legal OS</span>
          </div>

          <h3 className="text-4xl font-extrabold text-white mb-6 leading-tight">
            Experience Administrative Zen.
          </h3>

          {/* Testimonial */}
          <div className="space-y-4">
            <p className="text-base text-[#bcc7dd] italic leading-relaxed">
              &quot;LexDocx didn&apos;t just digitize our firm; it restored the focus of our partners. We&apos;ve moved from managing paperwork to mastering legal strategy. It is, quite simply, the standard for elite practice management.&quot;
            </p>
            
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full border-2 border-[#b6c6ef] overflow-hidden">
                <img
                  alt="Managing Partner"
                  className="w-full h-full object-cover"
                  src="https://lh3.googleusercontent.com/aida-public/AB6AXuClzhlcrwP7zgNGjYR8XVutJDAD55DUNlASvFNqCBFoFEIz2HeCYE0GOlscBdhyLvWEqAsVJoxEdPzZ_JxXF6ozl1aB020PMB409YP_cWZQGjIkUyaDpfVrFGs5d7tiH96ad-BKVmmKRu6KpcBUh-Igq6yV_MPXIuBeGuNhnG8LntloSEW2NSdrfJP2-YKYBWUt9W5l1d7kci8LdTJtBp_BO1s6EFCgm_RHWKx8qZQ6xYwuCcnnJbszdssKZ6Fd394Kac55SWvFRK-r"
                />
              </div>
              <div>
                <p className="text-sm font-bold text-white">David J. Sterling</p>
                <p className="text-[10px] font-bold text-[#8293b8]">MANAGING PARTNER, STERLING &amp; ASSOCIATES</p>
              </div>
            </div>
          </div>

          {/* Bottom Stats */}
          <div className="mt-12 grid grid-cols-3 gap-8 border-t border-white/10 pt-6">
            <div>
              <p className="text-white font-bold text-lg">99.9%</p>
              <p className="text-[9px] font-bold text-[#8293b8] tracking-wider uppercase">UPTIME SLA</p>
            </div>
            <div>
              <p className="text-white font-bold text-lg">256-bit</p>
              <p className="text-[9px] font-bold text-[#8293b8] tracking-wider uppercase">ENCRYPTION</p>
            </div>
            <div>
              <p className="text-white font-bold text-lg">ISO</p>
              <p className="text-[9px] font-bold text-[#8293b8] tracking-wider uppercase">CERTIFIED</p>
            </div>
          </div>

        </div>

      </section>

    </div>
  );
}
