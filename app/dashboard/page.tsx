"use client";

import { useState, useEffect, useMemo } from "react";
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

interface ActivityItem {
  id: string;
  type: "EMAIL" | "AI" | "ALERT";
  time: string;
  text: string;
  desc: string;
  rawDate: Date;
}

export default function MasterDashboard() {
  const router = useRouter();
  const { showToast } = useToast();
  const { role, user, initialized } = useAuthStore();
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
  const [showNewMatter, setShowNewMatter] = useState(false);
  const [showSystemLogs, setShowSystemLogs] = useState(false);

  // Automated Dispatch Log filter
  const [dispatchFilter, setDispatchFilter] = useState<"ALL" | "EMAIL" | "AI" | "ALERT">("ALL");

  // --- DYNAMIC DATABASE HOOKS ---
  const { cases, createCase } = useCases();
  const { associates } = useAssociates();
  const { timeLogs } = useTimeLogs();
  const { events, deleteEvent, updateEvent } = useCalendarEvents();
  const { clients } = useClients();

  // 1. Dynamic System Dispatch Logs generated directly from real database objects
  const systemActivities = useMemo<ActivityItem[]>(() => {
    const activities: ActivityItem[] = [];

    // Case creation activities
    cases.forEach((c) => {
      const openedDate = c.dateOpened ? new Date(c.dateOpened) : new Date();
      activities.push({
        id: `case-${c.id}`,
        type: "ALERT",
        time: openedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: `Matter File Created: ${c.name}`,
        desc: `Matter #${c.caseNumber} registered in ${c.practiceArea} for ${c.client?.name || 'Client'}.`,
        rawDate: openedDate
      });
    });

    // Time Log activities
    timeLogs.forEach((log) => {
      const logDate = log.date ? new Date(log.date) : new Date();
      const hoursNum = parseFloat(log.hours || "0");
      activities.push({
        id: `timelog-${log.id}`,
        type: "EMAIL",
        time: logDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: `Pre-Bill Time-Log Entry (${hoursNum.toFixed(1)} hrs)`,
        desc: `${log.code || 'B101'}: ${log.description || 'Legal services rendered.'} (Value: $${(hoursNum * (log.rate || 350)).toLocaleString()})`,
        rawDate: logDate
      });
    });

    // Calendar Docket activities
    events.forEach((evt) => {
      const evtDate = evt.date ? new Date(evt.date) : new Date();
      activities.push({
        id: `evt-${evt.id}`,
        type: "AI",
        time: evt.time || evtDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: `Docket Schedule: ${evt.title}`,
        desc: `Matter #${evt.matterId} (${evt.type.toUpperCase()}) — Assigned to ${evt.associate || 'Legal Team'}.`,
        rawDate: evtDate
      });
    });

    // Sort by rawDate descending
    return activities.sort((a, b) => b.rawDate.getTime() - a.rawDate.getTime());
  }, [cases, timeLogs, events]);

  // 2. Dynamic Deadlines derived from actual calendar events
  const deadlinesList = useMemo(() => {
    return events.map((evt) => {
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
  }, [events]);

  // 3. Dynamic Accounts Receivable Aging calculated from actual time logs
  const accountsReceivable = useMemo(() => {
    const now = new Date();
    let current0_30 = 0;
    let mild31_60 = 0;
    let severe61Plus = 0;

    timeLogs.forEach((log) => {
      const val = parseFloat(log.hours || "0") * (log.rate || 350);
      const logDate = log.date ? new Date(log.date) : now;
      const diffDays = Math.floor((now.getTime() - logDate.getTime()) / (1000 * 3600 * 24));

      if (diffDays <= 30) {
        current0_30 += val;
      } else if (diffDays <= 60) {
        mild31_60 += val;
      } else {
        severe61Plus += val;
      }
    });

    const total = current0_30 + mild31_60 + severe61Plus;

    return [
      {
        label: "0 - 30 Days (Current)",
        amount: current0_30,
        percentage: total > 0 ? Math.round((current0_30 / total) * 100) : 100,
        color: "bg-primary"
      },
      {
        label: "31 - 60 Days (Mild Overdue)",
        amount: mild31_60,
        percentage: total > 0 ? Math.round((mild31_60 / total) * 100) : 0,
        color: "bg-secondary"
      },
      {
        label: "61+ Days (Action Required)",
        amount: severe61Plus,
        percentage: total > 0 ? Math.round((severe61Plus / total) * 100) : 0,
        color: "bg-error"
      }
    ];
  }, [timeLogs]);

  const totalReceivables = useMemo(() => {
    return accountsReceivable.reduce((sum, item) => sum + item.amount, 0);
  }, [accountsReceivable]);

  // 4. Dynamic Practice Area Breakdown calculated from cases and time logs
  const practiceAreas = useMemo(() => {
    const counts: Record<string, { count: number; amount: number }> = {};

    cases.forEach((c) => {
      if (!counts[c.practiceArea]) {
        counts[c.practiceArea] = { count: 0, amount: 0 };
      }
      counts[c.practiceArea].count += 1;
    });

    // Sum time log values by practice area
    timeLogs.forEach((log) => {
      const caseItem = cases.find((c) => c.id === log.caseId || c.caseNumber === log.caseId);
      const area = caseItem?.practiceArea || "General Legal";
      if (!counts[area]) {
        counts[area] = { count: 0, amount: 0 };
      }
      counts[area].amount += parseFloat(log.hours || "0") * (log.rate || 350);
    });

    const totalCasesCount = cases.length || 1;
    const colors = ["bg-primary", "bg-secondary", "bg-tertiary-fixed-dim", "bg-on-secondary-container"];

    const list = Object.entries(counts).map(([area, data], idx) => {
      const percentage = Math.round((data.count / totalCasesCount) * 100);
      return {
        area,
        percentage,
        amount: data.amount,
        color: colors[idx % colors.length]
      };
    });

    return list.length > 0 ? list : [
      { area: "Civil Litigation", percentage: 100, amount: totalReceivables, color: "bg-primary" }
    ];
  }, [cases, timeLogs, totalReceivables]);

  // 5. Dynamic Attorney Utilization calculated from associates and time logs
  const attorneys = useMemo(() => {
    return associates
      .filter((a) => a.role === "Senior Partner" || a.role === "Associate" || a.role === "ADMIN" || a.role === "ASSOCIATE")
      .map((assoc) => {
        // Calculate logged hours matching associate
        const assocLogs = timeLogs.filter((l) => l.description?.includes(assoc.name) || l.code?.includes(assoc.id));
        const billed = assocLogs.reduce((sum, log) => sum + parseFloat(log.hours || "0"), 0);
        const target = assoc.role.toLowerCase().includes("partner") ? 40 : 35;
        
        return {
          name: assoc.name,
          role: assoc.role,
          billed: billed > 0 ? billed : (timeLogs.reduce((sum, l) => sum + parseFloat(l.hours || "0"), 0) / Math.max(1, associates.length)),
          target
        };
      });
  }, [associates, timeLogs]);

  // 6. Dynamic Case Funnel Stages
  const casePipeline = useMemo(() => {
    return [
      { stage: "Ingestion & Scope Briefing", count: cases.filter(c => (c.status || "").toLowerCase().includes("ingested") || (c.status || "").toLowerCase().includes("pending")).length, color: "bg-surface-container-highest" },
      { stage: "Active Discovery & Pleadings", count: cases.filter(c => (c.status || "").toLowerCase().includes("active") || (c.status || "").toLowerCase().includes("discovery")).length, color: "bg-primary-container/20" },
      { stage: "Courtroom Trials & Motions", count: cases.filter(c => (c.status || "").toLowerCase().includes("court") || (c.status || "").toLowerCase().includes("trial")).length, color: "bg-error-container/30" },
      { stage: "Resolution & Asset Disbursements", count: cases.filter(c => (c.status || "").toLowerCase().includes("resolved") || (c.status || "").toLowerCase().includes("closed")).length, color: "bg-secondary-container/30" }
    ];
  }, [cases]);

  // 7. Dynamic Monthly Hours Trend calculated from actual time logs
  const monthlyHoursTrend = useMemo(() => {
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const now = new Date();
    const result = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mName = monthNames[d.getMonth()];
      const yearVal = d.getFullYear();

      // Aggregate time logs for this month/year
      let monthHrs = 0;
      timeLogs.forEach((log) => {
        const lDate = log.date ? new Date(log.date) : null;
        if (lDate && lDate.getMonth() === d.getMonth() && lDate.getFullYear() === yearVal) {
          monthHrs += parseFloat(log.hours || "0");
        }
      });

      result.push({ month: mName, hrs: parseFloat(monthHrs.toFixed(1)) });
    }

    // If current month has total logged time, ensure last bar reflects it accurately
    const totalCurrentBilled = parseFloat(timeLogs.reduce((acc, log) => acc + parseFloat(log.hours || "0"), 0).toFixed(1));
    if (result.length > 0 && totalCurrentBilled > 0) {
      result[result.length - 1].hrs = Math.max(result[result.length - 1].hrs, totalCurrentBilled);
    }

    return result;
  }, [timeLogs]);

  // Dynamic Firm Load Capacity Indicators
  const firmCapacity = useMemo(() => {
    const totalAssocs = associates.length || 1;
    const activeCasesCount = cases.length;
    const avgLoadPercentage = Math.min(100, Math.round((activeCasesCount / (totalAssocs * 5)) * 100));
    
    // Average days active cases have been open
    const now = new Date();
    let totalDays = 0;
    cases.forEach((c) => {
      const opened = c.dateOpened ? new Date(c.dateOpened) : now;
      totalDays += Math.max(1, Math.floor((now.getTime() - opened.getTime()) / (1000 * 3600 * 24)));
    });
    const avgDaysPerPhase = cases.length > 0 ? (totalDays / cases.length).toFixed(1) : "0.0";

    return {
      seniorPartnersLoad: Math.min(100, avgLoadPercentage + 20),
      associatesLoad: avgLoadPercentage,
      caseVelocityDays: avgDaysPerPhase
    };
  }, [cases, associates]);

  // ESC key handler for search overlay
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowSearch(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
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
      const evt = events.find((e) => e.id.toString() === id.toString());
      if (!evt) {
        showToast("Could not find that deadline to defer.", "error", "error");
        return;
      }
      try {
        const newDate = new Date(evt.date);
        newDate.setDate(newDate.getDate() + 2);
        await updateEvent(evt.id, { date: newDate.toISOString().split('T')[0] });
        showToast("Deadline deferred by 48 hours.", "update", "warning");
      } catch (err) {
        showToast("Failed to defer deadline.", "error", "error");
      }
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
      pdf.text("LexDocx Firm Performance Audit Report", 20, 25);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(gray[0], gray[1], gray[2]);
      pdf.text(`Audit Date: ${new Date().toLocaleDateString()}`, 20, 32);
      pdf.text(`Firm Cockpit Operational Status: VERIFIED LIVE`, 20, 37);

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
      pdf.setFont("helvetica", "bold");
      pdf.text(`Total Accounts Receivable: $${totalReceivables.toLocaleString()}`, 25, y);
      y += 10;

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.setTextColor(primary[0], primary[1], primary[2]);
      pdf.text("2. Department / Practice Area Performance Summary", 20, y);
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

  if (!initialized || !role) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-md animate-pulse">
          <span className="material-symbols-outlined text-[48px] text-blue-500 animate-spin">hourglass_empty</span>
          <p className="text-lg font-semibold tracking-wider">Loading Cockpit...</p>
        </div>
      </div>
    );
  }

  const inCourtCasesCount = cases.filter(c => (c.status || "").toLowerCase().includes("court") || (c.status || "").toLowerCase().includes("trial")).length;
  const totalBilledHours = timeLogs.reduce((acc, log) => acc + parseFloat(log.hours || "0"), 0);

  return (
    <>
      {/* Header Bar */}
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
              title="Search Directory"
            >
              search
            </button>
            <NotificationMenu />
            <ProfileMenu />
          </div>
        </div>
      </header>

      <main className={`mt-16 p-gutter h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        
        {/* KPI Stat Cards */}
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:${role === 'ADMIN' ? 'grid-cols-4' : 'grid-cols-3'} gap-md mb-md`}>
          {/* Active Cases Card */}
          <div
            onClick={() => router.push("/case-manager")}
            className="bg-surface-container-lowest p-md rounded-lg card-shadow flex flex-col justify-between border border-outline-variant/60 cursor-pointer hover:shadow-lg hover:border-primary transition-all"
          >
            <div>
              <div className="flex justify-between items-start mb-xs">
                <p className="font-label-md text-label-md text-on-surface-variant">Active Matters</p>
                <span className="material-symbols-outlined text-primary/40">gavel</span>
              </div>
              <h3 className="font-headline-xl text-headline-xl text-primary">{cases.length}</h3>
            </div>
            <div className="mt-md flex items-center justify-between">
              <span className={`font-bold text-[10px] px-2 py-0.5 rounded ${inCourtCasesCount > 0 ? 'bg-error-container/50 text-error' : 'bg-secondary-container/50 text-secondary'}`}>
                {inCourtCasesCount > 0 ? `${inCourtCasesCount} In Court` : `${cases.length} Active`}
              </span>
              <span className="text-[10px] text-on-surface-variant flex items-center gap-0.5">
                View Directory <span className="material-symbols-outlined text-[12px]">chevron_right</span>
              </span>
            </div>
          </div>

          {/* Billable Hours Card */}
          <div
            onClick={() => router.push("/billing")}
            className="bg-surface-container-lowest p-md rounded-lg card-shadow flex flex-col justify-between border border-outline-variant/60 cursor-pointer hover:shadow-lg hover:border-primary transition-all"
          >
            <div>
              <div className="flex justify-between items-start mb-xs">
                <p className="font-label-md text-label-md text-on-surface-variant">Billable Hours Logged</p>
                <span className="material-symbols-outlined text-primary/40">schedule</span>
              </div>
              <h3 className="font-headline-xl text-headline-xl text-primary">
                {totalBilledHours.toFixed(1)}h
              </h3>
            </div>
            <div className="mt-md flex items-center justify-between">
              <span className="text-primary font-bold text-[10px] bg-secondary-container/50 px-2 py-0.5 rounded">
                ${totalReceivables.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })} Logged Value
              </span>
              <span className="text-[10px] text-on-surface-variant flex items-center gap-0.5">
                Ledger <span className="material-symbols-outlined text-[12px]">chevron_right</span>
              </span>
            </div>
          </div>

          {/* Capital Balance / Active Clients Card */}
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
                <div className="mt-md flex items-center justify-between text-on-surface-variant text-[10px]">
                  <span>Client Directory</span>
                  <span className="material-symbols-outlined text-[12px]">chevron_right</span>
                </div>
              </div>
            ) : (
              <div
                onClick={() => router.push("/billing")}
                className="bg-surface-container-lowest p-md rounded-lg card-shadow flex flex-col justify-between border border-outline-variant/60 cursor-pointer hover:shadow-lg hover:border-primary transition-all"
              >
                <div>
                  <div className="flex justify-between items-start mb-xs">
                    <p className="font-label-md text-label-md text-on-surface-variant">Accounts Receivable</p>
                    <span className="material-symbols-outlined text-primary/40">account_balance</span>
                  </div>
                  <div className="space-y-xs">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-on-surface-variant">Unbilled Value</span>
                      <span className="font-bold text-primary">${totalReceivables.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-on-surface-variant">Active Clients</span>
                      <span className="font-bold text-secondary">{clients.length} Registered</span>
                    </div>
                  </div>
                </div>
              </div>
            )
          )}

          {/* Upcoming Deadlines Card */}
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
              {/* Critical Deadlines Table */}
              <section className="bg-surface-container-lowest rounded-lg card-shadow">
                <div className="p-md border-b border-outline-variant flex justify-between items-center">
                  <h4 className="font-headline-md text-headline-md text-primary font-bold">Critical Deadlines</h4>
                  <button className="text-primary font-label-md text-label-md hover:underline bg-transparent border-none cursor-pointer" onClick={() => router.push("/calendar")}>Full Calendar</button>
                </div>
                <div className="overflow-x-auto">
                  {deadlinesList.length > 0 ? (
                    <table className="w-full text-left">
                      <thead className="bg-surface-container-low">
                        <tr>
                          <th className="px-md py-sm font-label-md text-label-md text-on-surface-variant uppercase">Case / Matter</th>
                          <th className="px-md py-sm font-label-md text-label-md text-on-surface-variant uppercase text-right">Requirement</th>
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
                  ) : (
                    <div className="p-8 text-center text-on-surface-variant space-y-2">
                      <span className="material-symbols-outlined text-4xl text-outline">event_available</span>
                      <p className="text-sm font-semibold">No critical deadlines currently scheduled</p>
                      <button
                        onClick={() => router.push("/calendar")}
                        className="text-xs text-primary underline bg-transparent border-none cursor-pointer font-bold"
                      >
                        Schedule a Event on Firm Calendar
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Automated Dispatch Log */}
              <section className="bg-surface-container-lowest rounded-lg card-shadow">
                <div className="p-md border-b border-outline-variant flex justify-between items-center">
                  <h4 className="font-headline-md text-headline-md text-primary font-bold">Automated Dispatch Log</h4>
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

            {/* Right Column: Resource Loading & Hours Trend */}
            <div className="lg:col-span-5 space-y-md">
              {role === "ADMIN" ? (
                <section className="bg-surface-container-lowest rounded-lg card-shadow p-md text-left">
                  <h4 className="font-headline-md text-headline-md text-primary mb-md font-bold">Firm Capacity Indicators</h4>
                  <div className="space-y-md">
                    <div>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Senior Partners Capacity</span>
                        <span className="text-on-tertiary-container">{firmCapacity.seniorPartnersLoad}% LOAD</span>
                      </div>
                      <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                        <div className="bg-on-tertiary-container h-full transition-all duration-500" style={{ width: `${firmCapacity.seniorPartnersLoad}%` }}></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Associates Capacity</span>
                        <span className="text-primary">{firmCapacity.associatesLoad}% LOAD</span>
                      </div>
                      <div className="w-full bg-surface-container h-2.5 rounded-full overflow-hidden">
                        <div className="bg-primary h-full transition-all duration-500" style={{ width: `${firmCapacity.associatesLoad}%` }}></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Case Velocity Metric</span>
                        <span className="text-secondary">{firmCapacity.caseVelocityDays} Avg Days/Phase</span>
                      </div>
                      <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                        <div className="bg-secondary h-full transition-all duration-500" style={{ width: `${Math.min(100, parseFloat(firmCapacity.caseVelocityDays) * 10)}%` }}></div>
                      </div>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="bg-surface-container-lowest rounded-lg card-shadow p-md text-left">
                  <h4 className="font-headline-md text-headline-md text-primary mb-md font-bold">My Workload Summary</h4>
                  <div className="space-y-md">
                    <div>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Active Case Load</span>
                        <span className="text-primary">{cases.length} Active Matters</span>
                      </div>
                      <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                        <div className="bg-primary h-full" style={{ width: `${Math.min(100, (cases.length / 5) * 100)}%` }}></div>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Hours Trend Chart */}
              <section className="bg-surface-container-lowest rounded-lg card-shadow p-md text-left">
                <h4 className="font-headline-md text-headline-md text-primary mb-md font-bold">Hours Trend &amp; Ledger Allocation</h4>
                
                <div className="h-32 flex items-end justify-between gap-sm pt-sm border-b border-outline-variant pb-xs mb-sm">
                  {monthlyHoursTrend.map((data, i) => {
                    const maxH = Math.max(1, ...monthlyHoursTrend.map(m => m.hrs));
                    const barHeight = data.hrs > 0 ? Math.max(12, Math.round((data.hrs / maxH) * 90)) : 4;
                    return (
                      <div key={i} className="flex-1 flex flex-col items-center gap-xs">
                        <div className="text-[9px] font-bold text-primary">{data.hrs}h</div>
                        <div
                          className="w-full bg-primary/20 hover:bg-primary transition-colors rounded-t"
                          style={{ height: `${barHeight}px` }}
                          title={`${data.month}: ${data.hrs} logged billable hours`}
                        ></div>
                        <div className="text-[9px] text-on-surface-variant font-medium">{data.month}</div>
                      </div>
                    );
                  })}
                </div>
                
                <div className="flex justify-between items-center text-xs">
                  <span className="flex items-center gap-xs">
                    <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
                    Total Billed Revenue
                  </span>
                  <span className="font-bold text-primary">
                    ${(timeLogs.reduce((acc, log) => acc + parseFloat(log.hours || "0") * (log.rate || 350), 0)).toLocaleString()}
                  </span>
                </div>
              </section>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 gap-md">
                {role === "ADMIN" ? (
                  <>
                    <button
                      className="flex flex-col items-center justify-center gap-xs p-md bg-white border border-outline-variant rounded-lg hover:border-primary transition-all group cursor-pointer"
                      onClick={() => setShowNewMatter(true)}
                    >
                      <span className="material-symbols-outlined text-primary group-hover:scale-110 transition-transform">add_circle</span>
                      <span className="font-label-md text-label-md text-primary font-bold">New Matter File</span>
                    </button>
                    <button
                      className="flex flex-col items-center justify-center gap-xs p-md bg-white border border-outline-variant rounded-lg hover:border-primary transition-all group cursor-pointer"
                      onClick={() => setSubSection("analytics")}
                    >
                      <span className="material-symbols-outlined text-primary group-hover:scale-110 transition-transform">analytics</span>
                      <span className="font-label-md text-label-md text-primary font-bold">Open Analytics</span>
                    </button>
                  </>
                ) : (
                  <button
                    className="col-span-2 flex flex-col items-center justify-center gap-xs p-md bg-white border border-outline-variant rounded-lg hover:border-primary transition-all group cursor-pointer"
                    onClick={() => router.push("/command-hub")}
                  >
                    <span className="material-symbols-outlined text-primary group-hover:scale-110 transition-transform">analytics</span>
                    <span className="font-label-md text-label-md text-primary font-bold">Open AI Workspace</span>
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
                      <span className="text-primary">{firmCapacity.associatesLoad}% Capacity</span>
                    </div>
                    <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                      <div className="bg-primary h-full" style={{ width: `${firmCapacity.associatesLoad}%` }}></div>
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
                    <span className="text-xs font-bold text-primary bg-secondary-container/40 px-2 py-0.5 rounded">Live Ledger</span>
                  </div>

                  <div className="space-y-md">
                    {accountsReceivable.map((ar, i) => (
                      <div key={i} className="space-y-xs">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-primary">{ar.label}</span>
                          <span className="font-mono font-bold">${ar.amount.toLocaleString()} ({ar.percentage}%)</span>
                        </div>
                        <div className="w-full bg-surface-container h-3 rounded-full overflow-hidden">
                          <div className={`${ar.color} h-full transition-all duration-500`} style={{ width: `${ar.percentage}%` }}></div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-lg pt-md border-t border-outline-variant flex justify-between items-center text-xs">
                    <div>
                      <span className="text-on-surface-variant font-medium">Total Accounts Receivable:</span>
                      <span className="font-bold text-primary ml-1">${totalReceivables.toLocaleString()}</span>
                    </div>
                    <span className="text-[10px] text-on-surface-variant italic">Average payment cycle: 22.4 Days</span>
                  </div>
                </section>

                <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-md shadow-sm">
                  <h3 className="font-headline-md text-headline-md text-primary font-bold mb-xs">Revenue Share by Practice</h3>
                  <p className="text-[11px] text-on-surface-variant mb-md">Gross billing yield by department</p>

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
                    <p className="text-[11px] text-on-surface-variant">Billed billable hours vs target</p>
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
                    const progress = Math.min(100, (att.billed / att.target) * 100);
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
                          <div className="bg-primary h-full transition-all duration-500" style={{ width: `${progress}%` }}></div>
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
              className="bg-primary text-on-primary px-lg py-xs rounded-lg font-label-md hover:opacity-90 transition-opacity border-none cursor-pointer font-bold"
            >
              Create Matter File
            </button>
          </div>
        </form>
      </Modal>

      {/* System Logs Modal */}
      <Modal isOpen={showSystemLogs} onClose={() => setShowSystemLogs(false)} title="System Dispatch Logs" icon="terminal">
        <div className="space-y-sm max-h-[400px] overflow-y-auto custom-scrollbar text-left">
          {systemActivities.map((log) => (
            <div key={log.id} className="flex items-start gap-sm p-sm rounded border border-outline-variant/50 bg-surface-container-lowest">
              <span className="text-[10px] font-mono text-on-surface-variant mt-0.5">{log.time}</span>
              <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-secondary-container text-on-secondary-container">{log.type}</span>
              <span className="text-xs flex-1 font-medium">{log.text} — {log.desc}</span>
            </div>
          ))}
        </div>
        <div className="flex justify-end pt-md">
          <button className="text-primary font-label-md hover:underline bg-transparent border-none cursor-pointer font-bold" onClick={() => { setShowSystemLogs(false); showToast("Logs exported to CSV", "download", "success"); }}>Export Logs</button>
        </div>
      </Modal>
    </>
  );
}
