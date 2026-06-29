"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import Modal from "@/components/Modal";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import { jsPDF } from "jspdf";
import { useCases, useAssociates, useTimeLogs, useCalendarEvents, useClients } from "@/lib/hooks/useDatabase";
import { useAuthStore } from "@/lib/store/authStore";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import SearchOverlay from "@/components/SearchOverlay";
import { useUIStore } from "@/lib/store/uiStore";

interface DeadlineItem {
  id: string | number;
  label: string;
  matter: string;
  desc: string;
  status: string;
  bg: string;
}


interface ActivityItem {
  id: string;
  type: "EMAIL" | "AI" | "ALERT";
  time: string;
  text: string;
  desc: string;
}

interface AttorneyUtilization {
  name: string;
  role: string;
  billed: number;
  target: number;
}

interface PracticeRevenue {
  area: string;
  percentage: number;
  amount: number;
  color: string;
}

export default function MasterDashboard() {
  const router = useRouter();
  const { showToast } = useToast();
  const { role, user, initialized, clearAuth } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  // Sub-section Tab State (Summary and Analytics only)
  const [subSection, setSubSection] = useState<"summary" | "analytics">("summary");

  useEffect(() => {
    if (role === "ASSOCIATE") {
      setSubSection("summary");
    }
  }, [role]);

  // Overlays & Modals State
  const [showSearch, setShowSearch] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showNewMatter, setShowNewMatter] = useState(false);
  const [showSystemLogs, setShowSystemLogs] = useState(false);
  
  const searchInputRef = useRef<HTMLInputElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  // Search input state
  const [searchQuery, setSearchQuery] = useState("");

  // Automated Dispatch Log filter
  const [dispatchFilter, setDispatchFilter] = useState<"ALL" | "EMAIL" | "AI" | "ALERT">("ALL");

  // --- DYNAMIC DATABASE HOOKS ---
  const { cases, createCase } = useCases();
  const { associates } = useAssociates();
  const { timeLogs } = useTimeLogs();
  const { events, deleteEvent } = useCalendarEvents();
  const { clients } = useClients();

  const [systemActivities, setSystemActivities] = useState<ActivityItem[]>([
    { id: "s1", type: "EMAIL", time: "14:22", text: "Engagement Dispatch Completed", desc: "Engagement Letter for Matter of G&S Merger (#2024-0441) sent to c.henderson@email.com" },
    { id: "s2", type: "AI", time: "12:05", text: "Acquisition Agreement parsed", desc: "TechCorp asset agreement scanned. Flagged 3 medium-high liability clauses." },
    { id: "s3", type: "ALERT", time: "09:30", text: "Trust Account Check Complete", desc: "Trust ledger reconciled. Total Trust balances verified at $1,200,000." }
  ]);

  // Derive deadlinesList from calendar events
  const deadlinesList = events.map((evt) => {
    let bg = "bg-surface-container-high text-on-surface";
    if (evt.type === "discovery") bg = "bg-secondary-container text-on-secondary-container";
    else if (evt.type === "court") bg = "bg-error-container text-on-error-container";
    else if (evt.type === "consult") bg = "bg-tertiary-fixed text-on-tertiary-fixed-variant";
    
    return {
      id: evt.id,
      label: evt.title,
      matter: `Matter #${evt.matterId}`,
      desc: evt.title,
      status: evt.date,
      bg
    };
  });

  // Calculate dynamic accounts receivable aging based on logged time hours
  const currentReceivable = 100000 + timeLogs.reduce((acc, log) => acc + parseFloat(log.hours || "0") * log.rate, 0);
  const arMild = 9000;
  const arSevere = 3000;
  const totalReceivables = currentReceivable + arMild + arSevere;
  const accountsReceivable = [
    { label: "0 - 30 Days (Current)", amount: currentReceivable, percentage: totalReceivables > 0 ? Math.round((currentReceivable / totalReceivables) * 100) : 0, color: "bg-primary" },
    { label: "31 - 60 Days (Mild Overdue)", amount: arMild, percentage: totalReceivables > 0 ? Math.round((arMild / totalReceivables) * 100) : 0, color: "bg-secondary" },
    { label: "61+ Days (Action Required)", amount: arSevere, percentage: totalReceivables > 0 ? Math.round((arSevere / totalReceivables) * 100) : 0, color: "bg-error" }
  ];

  // Group cases by practice area and count them
  const practiceCounts = cases.reduce((acc, c) => {
    acc[c.practiceArea] = (acc[c.practiceArea] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const totalCases = cases.length;

  const practiceAreasList = Object.entries(practiceCounts).map(([area, count], idx) => {
    const percentage = totalCases > 0 ? Math.round((count / totalCases) * 100) : 0;
    const amount = count * 35000; 
    const colors = ["bg-primary", "bg-secondary", "bg-tertiary-fixed-dim", "bg-on-secondary-container"];
    const color = colors[idx % colors.length];

    return {
      area,
      percentage,
      amount,
      color
    };
  });

  const practiceAreas = practiceAreasList.length > 0 ? practiceAreasList : [
    { area: "Corporate M&A", percentage: 42, amount: 120000, color: "bg-primary" },
    { area: "Civil Litigation", percentage: 33, amount: 95000, color: "bg-secondary" },
    { area: "Criminal Defense", percentage: 15, amount: 42000, color: "bg-tertiary-fixed-dim" },
    { area: "Real Estate/Commercial Lease", percentage: 10, amount: 28000, color: "bg-on-secondary-container" }
  ];

  // Calculate dynamic attorney utilization based on associates in DB and logged time hours
  const attorneysList = associates
    .filter((a) => a.role === "Senior Partner" || a.role === "Associate")
    .map((assoc, idx) => {
      let billed = 0;
      if (associates.length > 0) {
        const totalBilled = timeLogs.reduce((acc, log) => acc + parseFloat(log.hours || "0"), 0);
        if (idx === 0) {
          billed = totalBilled * 0.6;
        } else if (idx === 1) {
          billed = totalBilled * 0.4;
        }
      }
      return {
        name: assoc.name,
        role: assoc.role,
        billed,
        target: assoc.role === "Senior Partner" ? 40 : 35
      };
    });

  const attorneys = attorneysList.length > 0 ? attorneysList : [
    { name: "Marcus Thorne", role: "Senior Partner", billed: 4.95, target: 40 },
    { name: "Elisa Vance", role: "Associate", billed: 3.60, target: 35 }
  ];

  // Case Pipeline stages derived from active cases in Case Manager
  const casePipeline = [
    { stage: "Ingestion & Scope Briefing", count: cases.filter(c => c.status === "Ingested" || c.status === "Pending").length, color: "bg-surface-container-highest" },
    { stage: "Active Discovery & Pleadings", count: cases.filter(c => c.status === "Active" || c.status === "Discovery").length, color: "bg-primary-container/20" },
    { stage: "Courtroom Trials & Motions", count: cases.filter(c => c.status === "In Court" || c.status === "Trial").length, color: "bg-error-container/30" },
    { stage: "Resolution & Asset Disbursements", count: cases.filter(c => c.status === "Resolved" || c.status === "Closed").length, color: "bg-secondary-container/30" }
  ];


  // Sync focus on search overlay
  useEffect(() => {
    if (showSearch && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [showSearch]);

  // ESC key handler
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowSearch(false);
        setShowNotifications(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Notifications click-outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);


  // --- ACTIONS HANDLERS ---
  const handleAddNewCase = async (name: string, client: string, type: string, priority: string) => {
    try {
      const newCase = await createCase({
        name,
        practiceArea: type,
        clientName: client,
        clientEmail: `${client.toLowerCase().replace(/[^a-z0-9]/g, "")}@example.com`,
        clientPhone: "+1 (555) 010-0000",
        clientAddress: "123 Main St, New York, NY 10001"
      });
      showToast(`New case file "${name}" created successfully with Case Number ${newCase.caseNumber}.`, "check_circle", "success");
    } catch (err) {
      showToast("Failed to create matter file.", "error", "error");
    }
  };

  const handleDeadlineAction = async (id: string | number, action: "complete" | "defer") => {
    if (action === "complete") {
      try {
        await deleteEvent(id.toString());
        showToast("Deadline completed successfully.", "check_circle", "success");
      } catch (err) {
        showToast("Failed to complete deadline.", "error", "error");
      }
    } else {
      showToast("Deadline deferred by 48 hours.", "update", "warning");
    }
  };


  // --- FIRM ANALYTICS PDF EXPORTER ---
  const handleDownloadFirmAnalyticsPDF = () => {
    try {
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const primary = [3, 22, 53];
      const text = [31, 41, 55];
      const gray = [107, 114, 128];

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(22);
      pdf.setTextColor(primary[0], primary[1], primary[2]);
      pdf.text("LexDocx Firm Performance Report", 20, 25);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(gray[0], gray[1], gray[2]);
      pdf.text(`Analysis Scope: Q4 Operational Audit`, 20, 32);
      pdf.text(`Audit Date: ${new Date().toLocaleDateString()}`, 20, 37);

      pdf.setLineWidth(0.5);
      pdf.setDrawColor(primary[0], primary[1], primary[2]);
      pdf.line(20, 42, 190, 42);

      let y = 52;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.setTextColor(primary[0], primary[1], primary[2]);
      pdf.text("1. Accounts Receivable Ledger Aging", 20, y);
      y += 8;

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(text[0], text[1], text[2]);
      accountsReceivable.forEach((ar) => {
        pdf.text(`${ar.label}: $${ar.amount.toLocaleString()} (${ar.percentage}%)`, 25, y);
        y += 6;
      });
      y += 6;

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.setTextColor(primary[0], primary[1], primary[2]);
      pdf.text("2. Department/Practice Area Performance Summary", 20, y);
      y += 8;

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(text[0], text[1], text[2]);
      practiceAreas.forEach((pa) => {
        pdf.text(`${pa.area}: $${pa.amount.toLocaleString()} (${pa.percentage}% Contribution)`, 25, y);
        y += 6;
      });
      y += 6;

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.setTextColor(primary[0], primary[1], primary[2]);
      pdf.text("3. Attorney Utilization & Target Ratios", 20, y);
      y += 8;

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(text[0], text[1], text[2]);
      attorneys.forEach((att) => {
        const utilRate = ((att.billed / att.target) * 100).toFixed(0);
        pdf.text(`${att.name} (${att.role}): ${att.billed.toFixed(2)}h billed / ${att.target}h target (${utilRate}%)`, 25, y);
        y += 6;
      });

      pdf.save("LexDocx_Firm_Analytics_Report.pdf");
      showToast("Overall firm performance report exported.", "download", "success");
    } catch (err) {
      showToast("Failed to compile firm analytics PDF.", "error", "error");
    }
  };

  // Search items filtering (connected to Case Manager database)
  const casesData = cases.map((c) => ({
    id: c.id,
    name: c.name,
    client: c.client?.name || "Unknown Client",
    num: `#${c.caseNumber}`
  }));


  const filteredSearchCases = searchQuery
    ? casesData.filter((c) => c.name.toLowerCase().includes(searchQuery.toLowerCase()) || c.client.toLowerCase().includes(searchQuery.toLowerCase()))
    : [];

  if (!initialized || !role) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-md animate-pulse">
          <span className="material-symbols-outlined text-[48px] text-blue-500 animate-spin">hourglass_empty</span>
          <p className="text-lg font-semibold tracking-wider">Loading Dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <header className={`fixed top-0 right-0 h-16 z-40 bg-surface dark:bg-primary border-b border-outline-variant dark:border-outline flex justify-between items-center px-gutter shadow-sm dark:shadow-none transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm">
          <button
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="font-headline-md text-headline-md font-bold text-primary dark:text-on-primary-container ml-xs truncate">
            {role === "ADMIN" 
              ? (user?.title === "Junior Partner" ? "Junior Partner Command Center" : "Senior Partner Cockpit") 
              : "Associate Workspace"}
          </h2>
          {role === "ADMIN" && (
            <nav className="hidden md:flex items-center gap-md ml-md">
              <button
                onClick={() => setSubSection("summary")}
                className={`font-label-md text-label-md py-1 border-none bg-transparent cursor-pointer transition-all ${
                  subSection === "summary"
                    ? "text-primary dark:text-primary-fixed-dim border-b-2 border-primary dark:border-primary-fixed-dim font-bold"
                    : "text-on-surface-variant dark:text-on-secondary-container hover:text-primary"
                }`}
              >
                Summary
              </button>
              <button
                onClick={() => setSubSection("analytics")}
                className={`font-label-md text-label-md py-1 border-none bg-transparent cursor-pointer transition-all ${
                  subSection === "analytics"
                    ? "text-primary dark:text-primary-fixed-dim border-b-2 border-primary dark:border-primary-fixed-dim font-bold"
                    : "text-on-surface-variant dark:text-on-secondary-container hover:text-primary"
                }`}
              >
                Analytics
              </button>
            </nav>
          )}
        </div>
        
        <div className="flex items-center gap-md">
          <HeaderStopwatch />

          <div className="flex items-center gap-sm border-l border-outline-variant pl-md">
            <button
              className="material-symbols-outlined text-on-surface-variant hover:text-primary transition-all bg-transparent border-none cursor-pointer flex items-center justify-center w-8 h-8 rounded-full hover:bg-surface-container-high"
              onClick={() => setShowSearch(true)}
            >
              search
            </button>
            <NotificationMenu />
            <ProfileMenu />
          </div>
        </div>
      </header>

      <main className={`mt-16 p-gutter h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        
        {/* Stat Cards - Connected to Case Manager, Billing & Calendar databases */}
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:${role === 'ADMIN' ? 'grid-cols-4' : 'grid-cols-3'} gap-md mb-md`}>
          <div
            onClick={() => router.push("/case-manager")}
            className="bg-surface-container-lowest p-md rounded-lg card-shadow flex flex-col justify-between border border-outline-variant/60 cursor-pointer hover:shadow-lg hover:border-primary transition-all"
          >
            <div>
              <div className="flex justify-between items-start mb-xs">
                <p className="font-label-md text-label-md text-on-surface-variant">Active Cases</p>
                <span className="material-symbols-outlined text-primary/40">gavel</span>
              </div>
              <h3 className="font-headline-xl text-headline-xl text-primary">{casesData.length}</h3>
            </div>
            <div className="mt-md flex items-center gap-xs">
              <span className="text-error font-bold text-[10px] bg-error-container/50 px-2 py-0.5 rounded">1 In Court</span>
              <span className="text-[10px] text-on-surface-variant">View Directory</span>
            </div>
          </div>

          <div
            onClick={() => router.push("/billing")}
            className="bg-surface-container-lowest p-md rounded-lg card-shadow flex flex-col justify-between border border-outline-variant/60 cursor-pointer hover:shadow-lg hover:border-primary transition-all"
          >
            <div>
              <div className="flex justify-between items-start mb-xs">
                <p className="font-label-md text-label-md text-on-surface-variant">Billable Hours</p>
                <span className="material-symbols-outlined text-primary/40">schedule</span>
              </div>
              <h3 className="font-headline-xl text-headline-xl text-primary">
                {timeLogs.reduce((acc, log) => acc + parseFloat(log.hours || "0"), 0).toFixed(1)}
              </h3>
            </div>
            <div className="mt-md flex items-center gap-xs">
              <span className="text-primary font-bold text-[10px] bg-secondary-container/50 px-2 py-0.5 rounded">Live Pre-bill Time-log</span>
              <span className="text-[10px] text-on-surface-variant">View Ledger</span>
            </div>
          </div>

          {role === "ADMIN" && (
            user?.title === "Junior Partner" ? (
              <div
                onClick={() => router.push("/case-manager")}
                className="bg-surface-container-lowest p-md rounded-lg card-shadow flex flex-col justify-between border border-outline-variant/60 cursor-pointer hover:shadow-lg hover:border-primary transition-all"
              >
                <div>
                  <div className="flex justify-between items-start mb-xs">
                    <p className="font-label-md text-label-md text-on-surface-variant">Active Clients</p>
                    <span className="material-symbols-outlined text-primary/40">groups</span>
                  </div>
                  <h3 className="font-headline-xl text-headline-xl text-primary">{clients.length}</h3>
                </div>
                <div className="mt-md flex items-center gap-xs text-on-surface-variant text-[10px]">
                  <span>Client Directory</span>
                </div>
              </div>
            ) : (
              <div
                onClick={() => router.push("/billing")}
                className="bg-surface-container-lowest p-md rounded-lg card-shadow flex flex-col justify-between border border-outline-variant/60 cursor-pointer hover:shadow-lg hover:border-primary transition-all"
              >
                <div>
                  <div className="flex justify-between items-start mb-xs">
                    <p className="font-label-md text-label-md text-on-surface-variant">Capital Balance</p>
                    <span className="material-symbols-outlined text-primary/40">account_balance</span>
                  </div>
                  <div className="space-y-xs">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-on-surface-variant">Operating</span>
                      <span className="font-bold text-primary">$342k</span>
                    </div>
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-on-surface-variant">Trust Ledger</span>
                      <span className="font-bold text-secondary">$1.2M</span>
                    </div>
                  </div>
                </div>
              </div>
            )
          )}

          <div
            onClick={() => router.push("/calendar")}
            className="bg-primary p-md rounded-lg shadow-lg flex flex-col justify-between cursor-pointer hover:shadow-xl transition-all"
          >
            <div>
              <div className="flex justify-between items-start mb-xs text-on-primary">
                <p className="font-label-md text-label-md opacity-70">Upcoming Deadlines</p>
                <span className="material-symbols-outlined opacity-70">event_busy</span>
              </div>
              <h3 className="font-headline-xl text-headline-xl text-on-primary">{deadlinesList.length}</h3>
            </div>
            <div className="mt-md flex justify-between items-center text-on-primary">
              <span className="text-[10px] opacity-80">View Schedule Dockets</span>
              <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
            </div>
          </div>
        </div>

        {/* --- DYNAMIC DASHBOARD SUB-SECTIONS --- */}

        {/* 1. SUMMARY SUB-SECTION */}
        {subSection === "summary" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-md animate-in fade-in duration-200">
            
            {/* Left Column: Deadlines & Logs */}
            <div className="lg:col-span-7 space-y-md">
              <section className="bg-surface-container-lowest rounded-lg card-shadow">
                <div className="p-md border-b border-outline-variant flex justify-between items-center">
                  <h4 className="font-headline-md text-headline-md text-primary">Critical Deadlines</h4>
                  <button className="text-primary font-label-md text-label-md hover:underline bg-transparent border-none cursor-pointer" onClick={() => router.push("/calendar")}>Full Calendar</button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-surface-container-low">
                      <tr>
                        <th className="px-md py-sm font-label-md text-label-md text-on-surface-variant uppercase">Case / Matter</th>
                        <th className="px-md py-sm font-label-md text-label-md text-on-surface-variant uppercase">Requirement</th>
                        <th className="px-md py-sm font-label-md text-label-md text-on-surface-variant uppercase text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {deadlinesList.map((item) => (
                        <tr key={item.id} className="hover:bg-surface-container-low/30 transition-colors">
                          <td className="px-md py-sm text-left">
                            <p className="font-body-md text-body-md text-primary font-bold">{item.desc}</p>
                            <p className="text-[11px] text-on-surface-variant">{item.matter}</p>
                          </td>
                          <td className="px-md py-sm text-right">
                            <span className={`${item.bg} px-xs py-1 rounded text-[10px] font-bold uppercase`}>
                              {item.status}
                            </span>
                          </td>
                          <td className="px-md py-sm text-right">
                            <div className="flex justify-end gap-xs">
                              <button
                                className="text-[10px] text-on-primary bg-primary px-sm py-1 rounded hover:opacity-90 font-bold cursor-pointer border-none"
                                onClick={() => handleDeadlineAction(item.id, "complete")}
                              >
                                Complete
                              </button>
                              <button
                                className="text-[10px] text-primary border border-outline px-sm py-1 rounded hover:bg-surface-container-low font-bold cursor-pointer bg-transparent"
                                onClick={() => handleDeadlineAction(item.id, "defer")}
                              >
                                Defer
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="bg-surface-container-lowest rounded-lg card-shadow">
                <div className="p-md border-b border-outline-variant flex justify-between items-center">
                  <h4 className="font-headline-md text-headline-md text-primary">Automated Dispatch Log</h4>
                  <div className="flex gap-xs bg-surface-container-low p-xs rounded-lg">
                    {(["ALL", "EMAIL", "AI", "ALERT"] as const).map((filter) => (
                      <button
                        key={filter}
                        onClick={() => setDispatchFilter(filter)}
                        className={`text-[9px] font-bold px-2 py-0.5 rounded border-none cursor-pointer ${
                          dispatchFilter === filter ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:bg-surface-container"
                        }`}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="p-md space-y-md max-h-[350px] overflow-y-auto custom-scrollbar">
                  {systemActivities
                    .filter((act) => dispatchFilter === "ALL" || act.type === dispatchFilter)
                    .filter((act) => role === "ADMIN" || !act.text.includes("Trust Account"))
                    .map((item) => (
                      <div key={item.id} className="flex gap-sm p-sm rounded border border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low transition-all">
                        <div className="w-8 h-8 rounded-full bg-secondary-container flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-on-secondary-container text-[18px]">
                            {item.type === "EMAIL" ? "mail" : item.type === "AI" ? "psychology" : "priority_high"}
                          </span>
                        </div>
                        <div className="flex-grow text-left">
                          <div className="flex justify-between items-start">
                            <p className="text-[10px] text-on-surface-variant">{item.time}</p>
                            <span className="text-[8px] bg-secondary-container text-on-secondary-container font-bold px-1 rounded uppercase">{item.type}</span>
                          </div>
                          <p className="text-xs font-bold text-primary">{item.text}</p>
                          <p className="text-xs text-secondary">{item.desc}</p>
                        </div>
                      </div>
                    ))}
                </div>
                <div className="p-sm bg-surface-container-low text-center rounded-b-lg border-t border-outline-variant">
                  <button className="text-xs font-bold text-primary hover:opacity-70 bg-transparent border-none cursor-pointer" onClick={() => setShowSystemLogs(true)}>
                    Launch Debug Console System Logs
                  </button>
                </div>
              </section>
            </div>

             {/* Right Column: Resource Loading & Graphs */}
            <div className="lg:col-span-5 space-y-md">
              {role === "ADMIN" ? (
                <section className="bg-surface-container-lowest rounded-lg card-shadow p-md text-left">
                  <h4 className="font-headline-md text-headline-md text-primary mb-md">Firm Load Indicators</h4>
                  <div className="space-y-md">
                    <div>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Senior Partners Capacity</span>
                        <span className="text-on-tertiary-container">85% LOAD</span>
                      </div>
                      <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                        <div className="bg-on-tertiary-container h-full" style={{ width: "85%" }}></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Junior Associates Availability</span>
                        <span className="text-primary">42% LOAD</span>
                      </div>
                      <div className="w-full bg-surface-container h-2.5 rounded-full overflow-hidden">
                        <div className="bg-primary h-full" style={{ width: "42%" }}></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Case Velocity Metrics</span>
                        <span className="text-secondary">4.2 Avg Days/Phase</span>
                      </div>
                      <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                        <div className="bg-secondary h-full" style={{ width: "70%" }}></div>
                      </div>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="bg-surface-container-lowest rounded-lg card-shadow p-md text-left">
                  <h4 className="font-headline-md text-headline-md text-primary mb-md">My Workload Summary</h4>
                  <div className="space-y-md">
                    <div>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Active Case Load</span>
                        <span className="text-primary">{cases.length} / 5 Cases</span>
                      </div>
                      <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                        <div className="bg-primary h-full" style={{ width: `${Math.min(100, (cases.length / 5) * 100)}%` }}></div>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              <section className="bg-surface-container-lowest rounded-lg card-shadow p-md text-left">
                <h4 className="font-headline-md text-headline-md text-primary mb-md">Hours Trend & Ledger Allocation</h4>
                
                {/* CSS Bar Chart (Oct matches 7.7 hrs actual billing) */}
                <div className="h-32 flex items-end justify-between gap-sm pt-sm border-b border-outline-variant pb-xs mb-sm">
                  {[
                    { month: "May", hrs: role === "ADMIN" ? 120 : 15 },
                    { month: "Jun", hrs: role === "ADMIN" ? 135 : 22 },
                    { month: "Jul", hrs: role === "ADMIN" ? 110 : 18 },
                    { month: "Aug", hrs: role === "ADMIN" ? 155 : 30 },
                    { month: "Sep", hrs: role === "ADMIN" ? 164.5 : 28 },
                    { month: "Oct", hrs: parseFloat(timeLogs.reduce((acc, log) => acc + parseFloat(log.hours || "0"), 0).toFixed(1)) }
                  ].map((data, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-xs">
                      <div className="text-[9px] font-bold text-primary">{data.hrs}h</div>
                      <div
                        className="w-full bg-primary/20 hover:bg-primary transition-colors rounded-t"
                        style={{ height: `${(data.hrs / (role === "ADMIN" ? 200 : 40)) * 100}px` }}
                      ></div>
                      <div className="text-[9px] text-on-surface-variant font-medium">{data.month}</div>
                    </div>
                  ))}
                </div>
                
                {role === "ADMIN" ? (
                  user?.title === "Junior Partner" ? (
                    <div className="flex justify-between items-center text-xs">
                      <span className="flex items-center gap-xs"><span className="w-2.5 h-2.5 rounded-full bg-primary"></span>Registered Associates</span>
                      <span className="font-bold">{associates.length}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-center text-xs">
                        <span className="flex items-center gap-xs"><span className="w-2.5 h-2.5 rounded-full bg-primary"></span>Operating Capital</span>
                        <span className="font-bold">$342,000</span>
                      </div>
                      <div className="flex justify-between items-center text-xs mt-1">
                        <span className="flex items-center gap-xs"><span className="w-2.5 h-2.5 rounded-full bg-secondary"></span>Trust Capital Ledger</span>
                        <span className="font-bold">$1,200,000</span>
                      </div>
                    </>
                  )
                ) : (
                  <div className="flex justify-between items-center text-xs">
                    <span className="flex items-center gap-xs"><span className="w-2.5 h-2.5 rounded-full bg-primary"></span>Total Logged Value</span>
                    <span className="font-bold text-primary">
                      ${(timeLogs.reduce((acc, log) => acc + parseFloat(log.hours || "0") * log.rate, 0)).toLocaleString()}
                    </span>
                  </div>
                )}
              </section>

              <div className="grid grid-cols-2 gap-md">
                {role === "ADMIN" ? (
                  <>
                    <button
                      className="flex flex-col items-center justify-center gap-xs p-md bg-white border border-outline-variant rounded-lg hover:border-primary transition-all group cursor-pointer"
                      onClick={() => setShowNewMatter(true)}
                    >
                      <span className="material-symbols-outlined text-primary group-hover:scale-110 transition-transform">add_circle</span>
                      <span className="font-label-md text-label-md text-primary">New Matter File</span>
                    </button>
                    <button
                      className="flex flex-col items-center justify-center gap-xs p-md bg-white border border-outline-variant rounded-lg hover:border-primary transition-all group cursor-pointer"
                      onClick={() => setSubSection("analytics")}
                    >
                      <span className="material-symbols-outlined text-primary group-hover:scale-110 transition-transform">analytics</span>
                      <span className="font-label-md text-label-md text-primary">Open AI Analytics</span>
                    </button>
                  </>
                ) : (
                  <button
                    className="col-span-2 flex flex-col items-center justify-center gap-xs p-md bg-white border border-outline-variant rounded-lg hover:border-primary transition-all group cursor-pointer"
                    onClick={() => router.push("/command-hub")}
                  >
                    <span className="material-symbols-outlined text-primary group-hover:scale-110 transition-transform">analytics</span>
                    <span className="font-label-md text-label-md text-primary">Open AI Workspace</span>
                  </button>
                )}
              </div>
            </div>

          </div>
        )}

        {/* 2. ANALYTICS SUB-SECTION: OVERALL ANALYSIS OF THE FIRM */}
        {subSection === "analytics" && role === "ADMIN" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-md animate-in fade-in duration-200 text-left">
            
            {user?.title === "Junior Partner" ? (
              /* Junior Partner Analytics View */
              <div className="lg:col-span-6 space-y-md">
                <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-md shadow-sm">
                  <h3 className="font-headline-md text-headline-md text-primary font-bold mb-xs">Practice Area Case Allocation</h3>
                  <p className="text-[11px] text-on-surface-variant mb-md">Volume distribution of active matters by department</p>
                  <div className="space-y-sm">
                    {practiceAreas.map((pa, i) => (
                      <div key={i} className="flex justify-between items-center bg-surface-container-low/40 p-sm rounded border border-outline-variant/30 hover:bg-surface-container-low transition-colors">
                        <div className="flex items-center gap-sm">
                          <span className={`w-3 h-3 rounded-full ${pa.color}`}></span>
                          <span className="text-xs font-bold text-primary">{pa.area}</span>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-bold text-primary">{pa.percentage}% of cases</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
                
                <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-md shadow-sm">
                  <h3 className="font-headline-md text-headline-md text-primary font-bold mb-xs">Operational Capacity Summary</h3>
                  <p className="text-[11px] text-on-surface-variant mb-md">Active workload limits across associates</p>
                  <div className="space-y-sm">
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Total Associate Load</span>
                      <span className="text-primary">42% Capacity</span>
                    </div>
                    <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                      <div className="bg-primary h-full" style={{ width: "42%" }}></div>
                    </div>
                  </div>
                </section>
              </div>
            ) : (
              /* Senior Partner Financial Analytics View */
              <div className="lg:col-span-6 space-y-md">
                <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-md shadow-sm">
                <div className="border-b border-outline-variant pb-sm mb-md flex justify-between items-center">
                  <div>
                    <h3 className="font-headline-md text-headline-md text-primary font-bold">Accounts Receivable Aging</h3>
                    <p className="text-[11px] text-on-surface-variant">Outstanding billing ledger status</p>
                  </div>
                  <span className="text-xs font-bold text-error bg-error-container/40 px-2 py-0.5 rounded">Action Required</span>
                </div>

                <div className="space-y-md">
                  {accountsReceivable.map((ar, i) => (
                    <div key={i} className="space-y-xs">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-primary">{ar.label}</span>
                        <span className="font-mono font-bold">${ar.amount.toLocaleString()} ({ar.percentage}%)</span>
                      </div>
                      <div className="w-full bg-surface-container h-3 rounded-full overflow-hidden">
                        <div className={`${ar.color} h-full`} style={{ width: `${ar.percentage}%` }}></div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-lg pt-md border-t border-outline-variant flex justify-between items-center text-xs">
                  <div>
                    <span className="text-on-surface-variant font-medium">Total Receivables:</span>
                    <span className="font-bold text-primary ml-1">$115,255</span>
                  </div>
                  <span className="text-[10px] text-on-surface-variant italic">Average payment cycle: 22.4 Days</span>
                </div>
              </section>

              <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-md shadow-sm">
                <h3 className="font-headline-md text-headline-md text-primary font-bold mb-xs">Revenue Share by Practice</h3>
                <p className="text-[11px] text-on-surface-variant mb-md">Q4 Gross billing yield by department</p>

                <div className="space-y-sm">
                  {practiceAreas.map((pa, i) => (
                    <div key={i} className="flex justify-between items-center bg-surface-container-low/40 p-sm rounded border border-outline-variant/30 hover:bg-surface-container-low transition-colors">
                      <div className="flex items-center gap-sm">
                        <span className={`w-3 h-3 rounded-full ${pa.color}`}></span>
                        <span className="text-xs font-bold text-primary">{pa.area}</span>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-mono font-bold text-primary">${pa.amount.toLocaleString()}</p>
                        <p className="text-[10px] text-on-surface-variant">{pa.percentage}% of total revenue</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

            {/* Attorney Utilization & Case Stages Pipeline */}
            <div className="lg:col-span-6 space-y-md">
              <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-md shadow-sm">
                <div className="border-b border-outline-variant pb-sm mb-md flex justify-between items-center">
                  <div>
                    <h3 className="font-headline-md text-headline-md text-primary font-bold">Attorney Utilization Ratios</h3>
                    <p className="text-[11px] text-on-surface-variant">Billed billable hours vs weekly target</p>
                  </div>
                  <button
                    className="bg-primary text-on-primary px-sm py-1 rounded font-bold text-[10px] hover:opacity-90 flex items-center gap-xs cursor-pointer border-none"
                    onClick={handleDownloadFirmAnalyticsPDF}
                  >
                    <span className="material-symbols-outlined text-[12px]">download</span> Export Audit PDF
                  </button>
                </div>

                <div className="space-y-md">
                  {attorneys.map((att, i) => {
                    const progress = (att.billed / att.target) * 100;
                    return (
                      <div key={i} className="space-y-xs">
                        <div className="flex justify-between text-xs">
                          <div>
                            <span className="font-bold text-primary">{att.name}</span>
                            <span className="text-[10px] text-on-surface-variant ml-2">({att.role})</span>
                          </div>
                          <span className="font-mono font-bold text-secondary">{att.billed.toFixed(2)}h / {att.target}h ({progress.toFixed(0)}%)</span>
                        </div>
                        <div className="w-full bg-surface-container h-2.5 rounded-full overflow-hidden">
                          <div className="bg-primary h-full" style={{ width: `${progress}%` }}></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-md shadow-sm">
                <h3 className="font-headline-md text-headline-md text-primary font-bold mb-xs">Active Case Funnel Stage</h3>
                <p className="text-[11px] text-on-surface-variant mb-md">Volume allocation of cases along the lifecycle stages</p>

                <div className="space-y-xs">
                  {casePipeline.map((cp, i) => (
                    <div key={i} className="flex justify-between items-center p-sm rounded border border-outline-variant/30 bg-surface-container-lowest hover:border-primary transition-colors">
                      <div className="flex items-center gap-sm">
                        <div className="w-6 h-6 rounded bg-primary-container/10 flex items-center justify-center text-[10px] font-bold text-primary">
                          {i + 1}
                        </div>
                        <span className="text-xs text-primary">{cp.stage}</span>
                      </div>
                      <span className="bg-primary text-on-primary font-mono font-bold px-2 py-0.5 rounded text-[10px]">
                        {cp.count} Cases
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

          </div>
        )}

      </main>

      <SearchOverlay isOpen={showSearch} onClose={() => setShowSearch(false)} />

      {/* New Matter Modal */}
      <Modal isOpen={showNewMatter} onClose={() => setShowNewMatter(false)} title="Create New Matter File" icon="add_circle">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const formData = new FormData(e.currentTarget);
            const name = formData.get("caseName") as string;
            const client = formData.get("clientName") as string;
            const type = formData.get("caseType") as string;
            const priority = formData.get("priority") as string;
            handleAddNewCase(name, client, type, priority);
            setShowNewMatter(false);
          }}
          className="space-y-md text-left"
        >
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Case Title</label>
            <input required name="caseName" className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-body-sm" placeholder="Smith vs. Johnson" type="text" />
          </div>
          <div className="grid grid-cols-2 gap-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Case Type</label>
              <select name="caseType" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none">
                <option>Civil Litigation</option>
                <option>Corporate M&amp;A</option>
                <option>Criminal Defense</option>
                <option>Estate Planning</option>
                <option>Real Estate</option>
              </select>
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Priority</label>
              <select name="priority" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none">
                <option>Normal</option>
                <option>High</option>
                <option>Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Client Name</label>
            <input required name="clientName" className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-body-sm" placeholder="Client or organization name" type="text" />
          </div>
          <div className="flex justify-end gap-sm pt-sm">
            <button type="button" className="text-secondary font-label-md hover:underline px-md py-xs bg-transparent border-none cursor-pointer" onClick={() => setShowNewMatter(false)}>Cancel</button>
            <button
              type="submit"
              className="bg-primary text-on-primary px-lg py-xs rounded-lg font-label-md hover:opacity-90 transition-opacity border-none cursor-pointer"
            >
              Create Matter File
            </button>
          </div>
        </form>
      </Modal>

      {/* System Logs Modal */}
      <Modal isOpen={showSystemLogs} onClose={() => setShowSystemLogs(false)} title="System Dispatch Logs" icon="terminal">
        <div className="space-y-sm max-h-[400px] overflow-y-auto custom-scrollbar text-left">
          {[
            { time: "14:22:01", type: "EMAIL", msg: "Engagement Letter dispatched → c.henderson@email.com", status: "success" },
            { time: "14:22:00", type: "ENCRYPT", msg: "AES-256 encryption applied to attachment", status: "success" },
            { time: "12:05:33", type: "AI", msg: "Document analysis complete: 12 clauses flagged", status: "success" },
            { time: "12:04:12", type: "AI", msg: "TechCorp Purchase Agreement ingested (2.4MB)", status: "success" },
            { time: "09:30:00", type: "ALERT", msg: "Invoice INV-2023-098 overdue threshold exceeded", status: "warning" },
            { time: "09:15:22", type: "SYNC", msg: "Calendar sync with Outlook — 3 events updated", status: "success" },
            { time: "08:00:00", type: "SYSTEM", msg: "Daily backup completed — 42 case files archived", status: "success" },
          ].map((log, i) => (
            <div key={i} className="flex items-start gap-sm p-sm rounded border border-outline-variant/50 bg-surface-container-lowest">
              <span className={`text-[10px] font-mono mt-0.5 ${log.status === 'warning' ? 'text-error' : 'text-on-surface-variant'}`}>{log.time}</span>
              <span className={`text-[9px] font-bold px-1 py-0.5 rounded ${log.status === 'warning' ? 'bg-error-container text-on-error-container' : 'bg-secondary-container text-on-secondary-container'}`}>{log.type}</span>
              <span className="text-xs flex-1">{log.msg}</span>
            </div>
          ))}
        </div>
        <div className="flex justify-end pt-md">
          <button className="text-primary font-label-md hover:underline bg-transparent border-none cursor-pointer" onClick={() => { setShowSystemLogs(false); showToast("Logs exported to CSV", "download", "success"); }}>Export Logs</button>
        </div>
      </Modal>
    </>
  );
}
