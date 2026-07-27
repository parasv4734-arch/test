"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import Modal from "@/components/Modal";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import { useGlobalTimer } from "@/components/TimerContext";
import { useCases, useAssociates } from "@/lib/hooks/useDatabase";
import { useAuthStore } from "@/lib/store/authStore";
import AllocationBadge from "@/components/AllocationBadge";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import SearchOverlay from "@/components/SearchOverlay";
import { useUIStore } from "@/lib/store/uiStore";

export default function CaseManager() {
  const router = useRouter();
  const { showToast } = useToast();
  const [showSearch, setShowSearch] = useState(false);
  const { timeLogData } = useGlobalTimer();
  const {
    cases: casesList,
    loading: casesLoading,
    createCase,
    assignTeamMember,
    removeTeamMember: removeTeamMemberApi,
    refetch: refetchCases,
    uploadCaseFiles,
    updateCase,
  } = useCases();
  const {
    associates: associatesList,
    loading: associatesLoading,
    createAssociate,
    refetch: refetchAssociates,
  } = useAssociates();

  const role = useAuthStore((state) => state.role);
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  const [allocationStatus, setAllocationStatus] = useState<"idle" | "allocating" | "allocated" | "error">("idle");

  const [activeView, setActiveView] = useState<"matters" | "associates">("matters");
  const [selectedPracticeArea, setSelectedPracticeArea] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");

  const [activeCase, setActiveCase] = useState<string | null>(null);
  const [broadcastStatus, setBroadcastStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [pulse, setPulse] = useState(false);
  const [showNewCase, setShowNewCase] = useState(false);
  const [showNewAssociate, setShowNewAssociate] = useState(false);
  const [showContextMenu, setShowContextMenu] = useState<string | null>(null);
  const [panelVisible, setPanelVisible] = useState(true);

  const [selectedAssocId, setSelectedAssocId] = useState("");
  const [selectedAssocProfile, setSelectedAssocProfile] = useState<any | null>(null);

  // Get active case object from DB data
  const activeCaseObj = casesList.find((c) => c.name === activeCase);
  const activeCasePracticeArea = activeCaseObj ? activeCaseObj.practiceArea : "";

  // Get current team from the case's team assignments
  const currentTeam = activeCaseObj
    ? activeCaseObj.teamAssignments.map((ta) => ta.associate)
    : [];

  // Filter eligible associates for team assignment (same practice area, not yet assigned)
  const eligibleAssociates = associatesList.filter(
    (a) =>
      a.practiceArea === activeCasePracticeArea &&
      !currentTeam.some((teamMember) => teamMember.id === a.id)
  );

  // Set initial active case when data loads
  if (!activeCase && casesList.length > 0 && !casesLoading) {
    setActiveCase(casesList[0].name);
  }

  const toggleConsole = (caseName: string) => {
    setActiveCase(caseName);
    setPanelVisible(true);
    setPulse(true);
    setTimeout(() => setPulse(false), 500);
  };

  const triggerBroadcast = async () => {
    if (!activeCaseObj) return;
    setBroadcastStatus("sending");

    // Previously this was entirely fake — a setTimeout that always claimed
    // "Email Broadcast Delivered" to Partner/Associate/Client with no actual
    // email ever sent. Now it genuinely sends via the real /api/emails endpoint
    // to the client and every assigned team member, and only reports success
    // if the send actually succeeded.
    const recipients = [
      activeCaseObj.client?.email,
      ...currentTeam.map((m) => m.email),
    ].filter(Boolean) as string[];

    if (recipients.length === 0) {
      setBroadcastStatus("idle");
      showToast("No recipients found for this case (no client email or assigned team).", "error", "error");
      return;
    }

    try {
      const res = await fetch("/api/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: recipients.join(", "),
          subject: `Case Update: ${activeCaseObj.name} (${activeCaseObj.caseNumber})`,
          body: `This is an automated case status update for ${activeCaseObj.name} (${activeCaseObj.caseNumber}).\n\nCurrent Status: ${activeCaseObj.status}\nPractice Area: ${activeCaseObj.practiceArea}\n\nThis notification was sent to all parties associated with this matter.`,
          status: "Sent",
          caseId: activeCaseObj.id,
        }),
      });
      if (!res.ok) throw new Error();
      const sentEmail = await res.json();
      if (sentEmail.status === "Failed") {
        throw new Error(sentEmail.errorMessage || "Email dispatch failed");
      }
      setBroadcastStatus("sent");
      setTimeout(() => setBroadcastStatus("idle"), 3000);
    } catch (err) {
      setBroadcastStatus("idle");
      showToast("Failed to send case update broadcast.", "error", "error");
    }
  };

  const handleAssignAssociate = async () => {
    if (!selectedAssocId || !activeCaseObj) return;
    const assoc = associatesList.find((a) => a.id === selectedAssocId);
    if (!assoc) return;

    setAllocationStatus("allocating");
    try {
      await assignTeamMember(activeCaseObj.id, selectedAssocId);
      await refetchAssociates();
      setSelectedAssocId("");
      setAllocationStatus("allocated");
      showToast(`${assoc.name} assigned to ${activeCase}`, "person_add", "success");
      setTimeout(() => setAllocationStatus("idle"), 3000);
    } catch {
      setAllocationStatus("error");
      showToast("Failed to assign associate", "error", "error");
      setTimeout(() => setAllocationStatus("idle"), 3000);
    }
  };

  const handleRemoveTeamMember = async (associateId: string) => {
    if (!activeCaseObj) return;
    const member = currentTeam.find((m) => m.id === associateId);
    if (!member) return;

    try {
      await removeTeamMemberApi(activeCaseObj.id, associateId);
      await refetchAssociates();
      showToast(`${member.name} removed from ${activeCase}`, "person_remove", "warning");
    } catch {
      showToast("Failed to remove associate", "error", "error");
    }
  };

  const handleCreateNewCase = async (formData: FormData) => {
    const name = formData.get("name") as string;
    const clientName = formData.get("client") as string;
    const clientEmail = formData.get("clientEmail") as string;
    const clientPhone = formData.get("clientPhone") as string;
    const clientAddress = formData.get("clientAddress") as string;

    if (
      !name?.trim() ||
      !clientName?.trim() ||
      !clientEmail?.trim() ||
      !clientPhone?.trim() ||
      !clientAddress?.trim()
    ) {
      showToast("All matter and client details are required", "warning", "warning");
      return;
    }

    try {
      const newCase = await createCase(formData);
      showToast(
        `New case "${name}" created with Case Number ${newCase.caseNumber}.`,
        "check_circle",
        "success"
      );
    } catch {
      showToast("Failed to create case", "error", "error");
    }
  };

  const handleAddFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !activeCaseObj) return;

    try {
      showToast("Uploading documents...", "upload_file", "info");
      await uploadCaseFiles(activeCaseObj.id, files);
      showToast("Documents uploaded successfully", "check_circle", "success");
      e.target.value = "";
    } catch {
      showToast("Failed to upload case documents", "error", "error");
    }
  };

  const handleAddNewAssociate = async (
    name: string,
    role: string,
    practiceArea: string,
    email: string,
    phone: string
  ) => {
    if (!name.trim() || !email.trim() || !phone.trim()) {
      showToast("All fields are required to register an associate", "warning", "warning");
      return;
    }

    try {
      await createAssociate({ name, role, practiceArea, email, phone });
      showToast(`Associate ${name} registered in ${practiceArea}.`, "person_add", "success");
    } catch {
      showToast("Failed to register associate", "error", "error");
    }
  };

  // Filter cases based on selected practice area tab and search query
  const filteredCases = casesList.filter((c) => {
    const matchesPracticeArea = selectedPracticeArea === "All" || c.practiceArea === selectedPracticeArea;
    const matchesSearchQuery =
      !searchQuery.trim() ||
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.caseNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.client.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesPracticeArea && matchesSearchQuery;
  });

  // Group practice areas for listing associates
  const practiceAreaNames = [
    "Civil Litigation",
    "Criminal Defense",
    "Corporate M&A",
    "Estate Planning",
  ];

  // Helper to get status class
  const getStatusClass = (status: string) => {
    switch (status) {
      case "Active":
        return "bg-secondary-container text-on-secondary-container";
      case "In Court":
        return "bg-error-container text-on-error-container";
      default:
        return "bg-surface-container-high text-on-surface";
    }
  };

  // Loading skeleton
  if (casesLoading || associatesLoading) {
    return (
      <>
        <header className={`fixed top-0 right-0 h-16 bg-surface border-b border-outline-variant flex justify-between items-center px-gutter z-40 shadow-sm transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
          <div className="flex items-center gap-sm">
            <button
              type="button"
              onClick={toggleSidebar}
              className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
            >
              <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
            </button>
            <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">Cases</h2>
          </div>
          <div className="flex items-center gap-md">
            <HeaderStopwatch />
          </div>
        </header>
        <main className={`mt-16 h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar flex items-center justify-center bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
          <div className="flex flex-col items-center gap-md animate-pulse">
            <span className="material-symbols-outlined text-primary text-[48px] animate-spin">hourglass_empty</span>
            <p className="font-headline-md text-primary">Loading from Database...</p>
            <p className="font-body-sm text-on-surface-variant">Connecting to SQLite</p>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <header className={`fixed top-0 right-0 h-16 bg-surface border-b border-outline-variant flex justify-between items-center px-gutter z-40 shadow-sm transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">Cases</h2>
        </div>
        <div className="flex items-center gap-md">
          <button
            type="button"
            className="material-symbols-outlined text-secondary hover:text-primary cursor-pointer flex items-center justify-center w-8 h-8 rounded-full hover:bg-surface-container-high bg-transparent border-none"
            onClick={() => setShowSearch(true)}
            title="Search Workspace..."
          >
            search
          </button>
          <HeaderStopwatch />
          <NotificationMenu />
          <ProfileMenu />
        </div>
      </header>

      <main className={`mt-16 h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar flex flex-col bg-surface-container-low/30 transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        <div className="p-gutter flex flex-col gap-md">
          {/* Top-Level View Selector */}
          {role !== "ASSOCIATE" && (
            <div className="flex bg-surface border border-outline-variant rounded-lg p-base w-fit shadow-sm">
              <button 
                className={`px-md py-1 text-label-md font-label-md transition-all rounded border-none cursor-pointer ${activeView === 'matters' ? 'bg-primary-container text-on-primary-container shadow-sm font-bold' : 'text-on-surface-variant hover:text-primary bg-transparent'}`}
                onClick={() => setActiveView("matters")}
              >
                Matters Directory
              </button>
              <button 
                className={`px-md py-1 text-label-md font-label-md transition-all rounded border-none cursor-pointer ${activeView === 'associates' ? 'bg-primary-container text-on-primary-container shadow-sm font-bold' : 'text-on-surface-variant hover:text-primary bg-transparent'}`}
                onClick={() => setActiveView("associates")}
              >
                Associates Directory
              </button>
            </div>
          )}

          {activeView === "matters" ? (
            <div className="flex gap-gutter items-start">
              {/* Matters Directory List */}
              <section className="flex-1 space-y-md">
                <div className="flex justify-between items-end">
                  <div>
                    <h3 className="font-headline-md text-headline-md text-primary">Active Cases</h3>
                    <p className="font-body-sm text-on-surface-variant">View and allocate team members to cases categorized by Practice Area.</p>
                  </div>
                  {role !== "ASSOCIATE" && (
                    <div className="flex gap-xs">
                      <button
                        className="bg-primary text-on-primary px-md py-xs rounded flex items-center gap-xs font-label-md hover:opacity-90 transition-opacity shadow-sm border-none cursor-pointer"
                        onClick={() => setShowNewCase(true)}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>add</span> New Case
                      </button>
                    </div>
                  )}
                </div>

                {/* Practice Area Filter Tabs and Search Bar */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-sm pb-xs border-b border-outline-variant/30">
                  <div className="flex flex-wrap gap-xs">
                    {["All", "Civil Litigation", "Criminal Defense", "Corporate M&A", "Estate Planning"].map((area) => (
                      <button
                        key={area}
                        className={`px-sm py-xs text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          selectedPracticeArea === area
                            ? "bg-primary text-on-primary border-none shadow-sm"
                            : "bg-surface border border-outline-variant text-on-surface-variant hover:bg-surface-container-low"
                        }`}
                        onClick={() => setSelectedPracticeArea(area)}
                      >
                        {area}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full md:w-64">
                    <input
                      className="bg-surface border border-outline-variant rounded-lg pl-9 pr-4 py-xs text-[12px] font-bold w-full focus:ring-2 focus:ring-primary/20 outline-none transition-all shadow-sm"
                      placeholder="Search active cases..."
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">
                      search
                    </span>
                  </div>
                </div>
                
                <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-x-auto custom-scrollbar min-h-[220px] shadow-sm">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant">
                        <th className="px-md py-sm text-xs font-bold text-on-surface-variant uppercase tracking-wider w-[35%] min-w-[220px]">Case Title</th>
                        <th className="px-md py-sm text-xs font-bold text-on-surface-variant uppercase tracking-wider w-[25%] min-w-[160px]">Primary Client</th>
                        <th className="px-md py-sm text-xs font-bold text-on-surface-variant uppercase tracking-wider w-[15%] min-w-[100px]">Status</th>
                        <th className="px-md py-sm text-xs font-bold text-on-surface-variant uppercase tracking-wider w-[15%] min-w-[120px]">Assigned Team</th>
                        <th className="px-md py-sm text-xs font-bold text-on-surface-variant uppercase tracking-wider w-[10%] min-w-[60px] text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {filteredCases.map((caseItem) => (
                        <tr
                          key={caseItem.id}
                          className={`case-row cursor-pointer transition-colors hover:bg-surface-container-low/60 ${activeCase === caseItem.name ? 'bg-surface-container-low' : ''}`}
                          onClick={() => toggleConsole(caseItem.name)}
                        >
                          <td className="px-md py-sm">
                            <p className="font-body-md font-bold text-primary">{caseItem.name}</p>
                            <p className="font-body-sm text-on-surface-variant">{caseItem.practiceArea} &bull; {caseItem.caseNumber}</p>
                          </td>
                          <td className="px-md py-sm">
                            <p className="font-body-md text-on-surface">{caseItem.client.name}</p>
                          </td>
                          <td className="px-md py-sm">
                            <span className={`${getStatusClass(caseItem.status)} px-sm py-[2px] rounded-full text-[10px] font-bold uppercase tracking-wider`}>{caseItem.status}</span>
                          </td>
                          <td className="px-md py-sm">
                            <div className="flex -space-x-2">
                              {caseItem.teamAssignments.slice(0, 3).map((ta) => (
                                <img
                                  key={ta.associate.id}
                                  className="w-8 h-8 rounded-full border-2 border-surface-container-lowest"
                                  src={ta.associate.avatar}
                                  alt={ta.associate.name}
                                  title={`${ta.associate.name} (${ta.associate.role})`}
                                />
                              ))}
                              {caseItem.teamAssignments.length > 3 && (
                                <div className="w-8 h-8 rounded-full border-2 border-surface-container-lowest bg-primary-container flex items-center justify-center text-[10px] font-bold text-on-primary-container">
                                  +{caseItem.teamAssignments.length - 3}
                                </div>
                              )}
                              {caseItem.teamAssignments.length === 0 && (
                                <span className="text-xs text-on-surface-variant italic">Unassigned</span>
                              )}
                            </div>
                          </td>
                          <td className="px-md py-sm text-right">
                            <div className="relative inline-block text-left">
                              <button
                                className="material-symbols-outlined text-on-surface-variant hover:text-primary bg-transparent border-none cursor-pointer"
                                onClick={(e) => { e.stopPropagation(); setShowContextMenu(showContextMenu === caseItem.name ? null : caseItem.name); }}
                              >
                                more_vert
                              </button>
                              {showContextMenu === caseItem.name && (
                                <div className="absolute right-0 top-8 w-48 bg-surface border border-outline-variant rounded-xl shadow-2xl z-50 py-xs animate-in slide-in-from-top-2 duration-200 text-left">
                                  <button className="w-full text-left px-md py-xs hover:bg-surface-container-low text-body-sm flex items-center gap-sm bg-transparent border-none cursor-pointer" onClick={(e) => { e.stopPropagation(); setShowContextMenu(null); router.push("/billing"); }}>
                                    <span className="material-symbols-outlined text-[16px]">payments</span> View Billing
                                  </button>
                                  <button className="w-full text-left px-md py-xs hover:bg-surface-container-low text-body-sm flex items-center gap-sm bg-transparent border-none cursor-pointer" onClick={(e) => { e.stopPropagation(); setShowContextMenu(null); router.push("/command-hub"); }}>
                                    <span className="material-symbols-outlined text-[16px]">psychology</span> AI Analysis
                                  </button>
                                  <button className="w-full text-left px-md py-xs hover:bg-surface-container-low text-body-sm flex items-center gap-sm bg-transparent border-none cursor-pointer" onClick={(e) => { e.stopPropagation(); setShowContextMenu(null); router.push("/calendar"); }}>
                                    <span className="material-symbols-outlined text-[16px]">calendar_today</span> View Timeline
                                  </button>
                                  {role !== "ASSOCIATE" && (
                                    <>
                                      <hr className="my-xs border-outline-variant" />
                                      <button
                                        className="w-full text-left px-md py-xs hover:bg-surface-container-low text-body-sm flex items-center gap-sm text-error bg-transparent border-none cursor-pointer"
                                        onClick={async (e) => {
                                          e.stopPropagation();
                                          setShowContextMenu(null);
                                          // Previously this just showed a fake "archived" toast with no
                                          // backend call at all — the case was never actually changed.
                                          try {
                                            await updateCase(caseItem.id, { status: "Closed" });
                                            showToast(`Case "${caseItem.name}" archived`, "archive", "warning");
                                          } catch {
                                            showToast("Failed to archive case", "error", "error");
                                          }
                                        }}
                                      >
                                        <span className="material-symbols-outlined text-[16px]">archive</span> Archive Case
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                
                {/* Visual Load Ratios */}
                {(() => {
                  const totalAssociates = associatesList.length;
                  const totalAssignments = casesList.reduce((sum, c) => sum + c.teamAssignments.length, 0);
                  const maxCapacity = totalAssociates * 5;
                  const utilizationRate = maxCapacity > 0 ? Math.round((totalAssignments / maxCapacity) * 100) : 0;
                  const unassignedCasesCount = casesList.filter(c => c.teamAssignments.length === 0).length;
                  const totalLoggedHours = timeLogData.reduce((sum, entry) => sum + parseFloat(entry.hours), 0).toFixed(2);

                  return (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
                      <div className="bg-surface border border-outline-variant p-md rounded-xl shadow-sm">
                        <div className="flex justify-between items-center mb-xs">
                          <span className="font-label-md text-on-surface-variant font-bold">Staff Capacity</span>
                          <span className="bg-tertiary-fixed text-on-tertiary-fixed-variant px-xs py-base rounded text-[10px] font-bold">{utilizationRate}% UTILIZATION</span>
                        </div>
                        <div className="flex gap-sm items-center">
                          <span className="material-symbols-outlined text-primary" style={{ fontSize: "20px" }}>groups</span>
                          <span className="font-headline-md text-headline-md text-primary">{totalAssignments}/{maxCapacity}</span>
                          <span className="font-body-sm text-on-surface-variant">Active Assignments</span>
                        </div>
                      </div>
                      <div className="bg-surface border border-outline-variant p-md rounded-xl shadow-sm">
                        <div className="flex justify-between items-center mb-xs">
                          <span className="font-label-md text-on-surface-variant font-bold">Active Cases</span>
                          <span className={`px-xs py-base rounded text-[10px] font-bold ${unassignedCasesCount > 0 ? 'bg-error-container text-on-error-container' : 'bg-secondary-fixed text-on-secondary-fixed-variant'}`}>{unassignedCasesCount} UNASSIGNED</span>
                        </div>
                        <div className="flex gap-sm items-center">
                          <span className="material-symbols-outlined text-primary" style={{ fontSize: "20px" }}>folder_open</span>
                          <span className="font-headline-md text-headline-md text-primary">{casesList.length}</span>
                          <span className="font-body-sm text-on-surface-variant">Total Active Matters</span>
                        </div>
                      </div>
                      <div className="bg-surface border border-outline-variant p-md rounded-xl shadow-sm">
                        <div className="flex justify-between items-center mb-xs">
                          <span className="font-label-md text-on-surface-variant font-bold">Tracked Hours</span>
                          <span className="bg-secondary-fixed text-on-secondary-fixed-variant px-xs py-base rounded text-[10px] font-bold">{timeLogData.length} LEDGER ENTRIES</span>
                        </div>
                        <div className="flex gap-sm items-center">
                          <span className="material-symbols-outlined text-primary" style={{ fontSize: "20px" }}>more_time</span>
                          <span className="font-headline-md text-headline-md text-primary">{totalLoggedHours}h</span>
                          <span className="font-body-sm text-on-surface-variant">Total Logged to Billing</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </section>

              {/* Case Detail Side-panel */}
              {panelVisible && activeCaseObj && (
                <aside className={`w-[400px] flex flex-col gap-md sticky top-[88px] max-h-[calc(100vh-240px)] h-fit ${pulse ? 'animate-pulse' : ''}`}>
                  <div className="bg-surface border border-outline-variant rounded-xl flex flex-col max-h-full shadow-sm overflow-hidden">
                    <div className="p-md border-b border-outline-variant">
                      <div className="flex justify-between items-start mb-sm">
                        <h4 className="font-title-lg text-title-lg text-primary font-bold">{activeCase}</h4>
                        <button
                          className="material-symbols-outlined text-on-surface-variant cursor-pointer hover:bg-surface-container-low rounded p-1 bg-transparent border-none"
                          onClick={() => setPanelVisible(false)}
                        >
                          close
                        </button>
                      </div>
                      <div className="flex gap-sm">
                        <span className="flex items-center gap-xs font-label-md text-secondary">
                          <span className="material-symbols-outlined" style={{ fontSize: "14px" }}>history</span> 
                          Last update: 2h ago
                        </span>
                      </div>
                    </div>
                    
                    <div className="p-md space-y-lg flex-1 overflow-y-auto custom-scrollbar">
                      {/* Matter Info Card */}
                      <div className="p-md bg-surface-container-low border border-outline-variant rounded-xl space-y-md">
                        <div className="flex justify-between items-center border-b border-outline-variant/30 pb-xs">
                          <p className="text-xs font-bold text-primary uppercase tracking-wider">Matter Details</p>
                          <span className={`${getStatusClass(activeCaseObj.status)} px-sm py-[2px] rounded-full text-[10px] font-bold uppercase`}>
                            {activeCaseObj.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-y-sm gap-x-md text-xs">
                          <div>
                            <span className="text-on-surface-variant font-bold block mb-base">Case Number</span>
                            <span className="font-mono text-on-surface bg-surface-container px-xs py-0.5 rounded border border-outline-variant/50">{activeCaseObj.caseNumber}</span>
                          </div>
                          <div>
                            <span className="text-on-surface-variant font-bold block mb-base">Practice Group</span>
                            <span className="text-on-surface font-semibold">{activeCaseObj.practiceArea}</span>
                          </div>
                          <div className="col-span-2">
                            <span className="text-on-surface-variant font-bold block mb-base">Primary Client</span>
                            <span className="text-on-surface font-semibold">{activeCaseObj.client.name}</span>
                          </div>
                          <div className="col-span-2">
                            <span className="text-on-surface-variant font-bold block mb-base">Client Contact</span>
                            <span className="text-on-surface font-semibold flex flex-wrap gap-xs">
                              <span>{activeCaseObj.client.email}</span>
                              <span className="text-outline">&bull;</span>
                              <span>{activeCaseObj.client.phone}</span>
                            </span>
                          </div>
                          <div className="col-span-2">
                            <span className="text-on-surface-variant font-bold block mb-base">Client Address</span>
                            <span className="text-on-surface font-semibold leading-normal block">{activeCaseObj.client.address}</span>
                          </div>
                          <div>
                            <span className="text-on-surface-variant font-bold block mb-base">Billing Method</span>
                            <span className="text-on-surface font-semibold">{activeCaseObj.billingMethod}</span>
                          </div>
                          <div>
                            <span className="text-on-surface-variant font-bold block mb-base">Date Opened</span>
                            <span className="text-on-surface font-semibold">
                              {new Date(activeCaseObj.dateOpened).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                            </span>
                          </div>
                        </div>
                        <div className="pt-xs border-t border-outline-variant/30 text-[11px] text-on-surface-variant leading-relaxed">
                          <span className="font-bold text-on-surface block mb-base">Description:</span>
                          Active legal file registered under <strong>{activeCaseObj.practiceArea}</strong>. All billing logs and timeline milestones correspond directly to this file.
                        </div>
                      </div>

                      {/* Case Files Section */}
                      <div className="p-md bg-surface-container-low border border-outline-variant rounded-xl space-y-sm">
                        <div className="flex justify-between items-center border-b border-outline-variant/30 pb-xs">
                          <p className="text-xs font-bold text-primary uppercase tracking-wider">Relevant Case Files</p>
                          <div className="flex items-center gap-xs">
                            <input
                              type="file"
                              multiple
                              id="add-files-input"
                              className="hidden"
                              onChange={handleAddFiles}
                            />
                            <label
                              htmlFor="add-files-input"
                              className="bg-primary text-on-primary px-sm py-[2px] rounded text-[10px] font-bold cursor-pointer hover:opacity-90 flex items-center gap-xs"
                            >
                              <span className="material-symbols-outlined text-[12px]">add</span> Add Files
                            </label>
                            <span className="bg-primary-container text-on-primary-container px-sm py-[2px] rounded-full text-[10px] font-bold">
                              {(activeCaseObj as any).files?.length || 0} Files
                            </span>
                          </div>
                        </div>
                        <div className="space-y-xs max-h-48 overflow-y-auto custom-scrollbar">
                          {(activeCaseObj as any).files && (activeCaseObj as any).files.length > 0 ? (
                            (activeCaseObj as any).files.map((file: any) => (
                              <div key={file.id} className="flex items-center justify-between p-xs rounded border border-outline-variant bg-surface animate-in fade-in">
                                <div className="flex items-center gap-xs min-w-0">
                                  <span className="material-symbols-outlined text-[16px] text-primary shrink-0">draft</span>
                                  <span className="text-xs font-semibold text-on-surface truncate" title={file.fileName}>
                                    {file.fileName}
                                  </span>
                                  <span className="text-[9px] text-on-surface-variant shrink-0">
                                    ({(file.fileSize / 1024).toFixed(1)} KB)
                                  </span>
                                </div>
                                <a
                                  href={file.filePath}
                                  download={file.fileName}
                                  className="material-symbols-outlined text-[16px] text-primary hover:bg-primary-container/20 rounded p-1 cursor-pointer bg-transparent border-none flex items-center justify-center shrink-0 decoration-none"
                                >
                                  download
                                </a>
                              </div>
                            ))
                          ) : (
                            <p className="text-[11px] text-on-surface-variant italic py-xs text-center">No files uploaded for this case</p>
                          )}
                        </div>
                      </div>

                      {/* Team Assignment Selection */}
                      {role !== "ASSOCIATE" && (
                        <div className="space-y-sm">
                          <h5 className="font-label-md text-on-surface-variant uppercase tracking-widest font-bold">Assign Member</h5>
                          <div className="flex flex-col gap-sm">
                            <select
                              className="w-full bg-surface border border-outline-variant rounded-lg p-sm text-body-sm outline-none"
                              value={selectedAssocId}
                              onChange={(e) => setSelectedAssocId(e.target.value)}
                            >
                              <option value="">Select associate in {activeCasePracticeArea}...</option>
                              {eligibleAssociates.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name} ({a.role})
                                </option>
                              ))}
                            </select>
                            <button
                              className="w-full bg-primary text-on-primary py-sm rounded-lg font-bold text-xs hover:opacity-90 border-none cursor-pointer disabled:opacity-50 transition-all flex items-center justify-center gap-xs"
                              onClick={handleAssignAssociate}
                              disabled={!selectedAssocId || allocationStatus === "allocating"}
                            >
                              <span className="material-symbols-outlined text-[16px]">person_add</span> Assign Member
                            </button>
                            <AllocationBadge status={allocationStatus} />
                          </div>
                        </div>
                      )}

                      {/* Team Members List */}
                      <div className="space-y-sm">
                        <h5 className="font-label-md text-on-surface-variant uppercase tracking-widest font-bold">Assigned Team</h5>
                        <div className="flex flex-col gap-xs">
                          {currentTeam.map((member) => (
                            <div key={member.id} className="bg-surface-container-low border border-outline-variant rounded-lg p-xs flex items-center justify-between group">
                              <div className="flex items-center gap-sm">
                                <img className="w-8 h-8 rounded-full border" src={member.avatar} alt={member.name}/>
                                <div className="flex flex-col">
                                  <span className="font-label-md leading-none font-bold text-on-surface">{member.name}</span>
                                  <span className="text-[10px] text-on-surface-variant">{member.role}</span>
                                </div>
                              </div>
                              {role !== "ASSOCIATE" && (
                                <button
                                  className="material-symbols-outlined text-[18px] text-error hover:bg-error-container/20 rounded p-1 cursor-pointer bg-transparent border-none"
                                  onClick={() => handleRemoveTeamMember(member.id)}
                                >
                                  delete
                                </button>
                              )}
                            </div>
                          ))}
                          {currentTeam.length === 0 && (
                            <p className="text-xs text-on-surface-variant italic py-sm text-center">No associates currently assigned to case</p>
                          )}
                        </div>
                      </div>
                      
                      <div className="pt-md">
                        <button className="w-full bg-primary text-on-primary font-headline-md py-sm rounded-xl hover:shadow-lg transition-all active:scale-[0.98] flex items-center justify-center gap-sm border-none cursor-pointer" onClick={triggerBroadcast}>
                          <span className="material-symbols-outlined">send</span>
                          Update Case &amp; Broadcast
                        </button>
                      </div>

                      {/* CLM Shortcuts */}
                      <div className="pt-xs border-t border-outline-variant flex flex-col gap-xs">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">Contracts CLM</p>
                        <div className="flex gap-xs">
                          <a
                            href={`/firm/draft?matter=${activeCaseObj?.id}`}
                            className="flex-1 flex items-center justify-center gap-xs bg-surface-container-low border border-outline-variant text-primary font-bold text-xs py-xs rounded-lg hover:bg-surface-container transition text-center no-underline"
                          >
                            <span className="material-symbols-outlined text-[14px]">edit_document</span>
                            Draft Contract
                          </a>
                          <a
                            href={`/firm/contracts?matter=${activeCaseObj?.id}`}
                            className="flex-1 flex items-center justify-center gap-xs bg-surface-container-low border border-outline-variant text-on-surface-variant font-bold text-xs py-xs rounded-lg hover:bg-surface-container transition text-center no-underline"
                          >
                            <span className="material-symbols-outlined text-[14px]">contract</span>
                            All Contracts
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  {broadcastStatus !== 'idle' && (
                    <div className="animate-in slide-in-from-bottom duration-500 bg-primary-container text-on-primary-container p-md rounded-xl border border-outline flex flex-col gap-sm shadow-xl">
                      {broadcastStatus === 'sending' ? (
                        <>
                          <div className="flex items-center gap-sm">
                            <span className="material-symbols-outlined text-tertiary-fixed-dim">verified_user</span>
                            <p className="font-label-md">Asynchronous Broadcast Initiated</p>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="flex -space-x-2">
                              <div className="w-6 h-6 rounded-full bg-on-primary-container flex items-center justify-center text-[8px] text-primary-container">PA</div>
                              <div className="w-6 h-6 rounded-full bg-on-primary-container flex items-center justify-center text-[8px] text-primary-container">AS</div>
                              <div className="w-6 h-6 rounded-full bg-on-primary-container flex items-center justify-center text-[8px] text-primary-container">CL</div>
                            </div>
                            <span className="font-body-sm italic text-on-primary-container/70">Syncing with SMTP...</span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-sm">
                            <span className="material-symbols-outlined text-green-400">check_circle</span>
                            <p className="font-label-md">Email Broadcast Delivered</p>
                          </div>
                          <p className="text-[10px] opacity-70">Partner, Associate, and Client notified successfully.</p>
                        </>
                      )}
                    </div>
                  )}
                </aside>
              )}
            </div>
          ) : (
            /* Associates Directory Tab View */
            <div className="space-y-md">
              <div className="flex justify-between items-end">
                <div>
                  <h3 className="font-headline-md text-headline-md text-primary">Associates Registry</h3>
                  <p className="font-body-sm text-on-surface-variant">View full staff profiles, contact information, and current load capacity grouped by Practice Area.</p>
                </div>
                <button
                  className="bg-primary text-on-primary px-md py-xs rounded flex items-center gap-xs font-label-md hover:opacity-90 transition-opacity shadow-sm border-none cursor-pointer"
                  onClick={() => setShowNewAssociate(true)}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>person_add</span> Register Associate
                </button>
              </div>

              <div className="space-y-xl">
                {practiceAreaNames.map((area) => (
                  <div key={area} className="space-y-sm">
                    <h4 className="font-title-lg text-title-lg text-primary font-bold border-b border-outline-variant pb-xs">
                      {area}
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-md">
                      {associatesList
                        .filter((assoc) => assoc.practiceArea === area)
                        .map((assoc) => (
                          <div
                            key={assoc.id}
                            className="bg-surface border border-outline-variant p-md rounded-xl hover:shadow-md transition-shadow flex flex-col justify-between cursor-pointer"
                            onClick={() => setSelectedAssocProfile(assoc)}
                          >
                            <div className="flex gap-md items-start">
                              <img
                                className="w-12 h-12 rounded-full border border-outline-variant"
                                src={assoc.avatar}
                                alt={assoc.name}
                              />
                              <div className="space-y-xs">
                                <h5 className="text-body-md font-bold text-on-surface">
                                  {assoc.name}
                                </h5>
                                <p className="text-xs text-primary font-semibold leading-none">
                                  {assoc.role}
                                </p>
                                <div className="space-y-xs text-xs text-on-surface-variant pt-xs">
                                  <p className="flex items-center gap-xs">
                                    <span className="material-symbols-outlined text-[14px]">mail</span>
                                    {assoc.email}
                                  </p>
                                  <p className="flex items-center gap-xs">
                                    <span className="material-symbols-outlined text-[14px]">phone</span>
                                    {assoc.phone}
                                  </p>
                                </div>
                              </div>
                            </div>
                            <div className="mt-md pt-sm border-t border-outline-variant/30 flex justify-between items-center">
                              <span className="text-[10px] uppercase font-bold text-on-surface-variant font-label-sm">
                                Load Factor
                              </span>
                              <span className="text-xs font-bold text-primary bg-primary-container px-sm py-base rounded">
                                {assoc.cases}
                              </span>
                            </div>
                          </div>
                        ))}
                      {associatesList.filter((assoc) => assoc.practiceArea === area).length === 0 && (
                        <p className="text-xs text-on-surface-variant italic col-span-full">No associates registered under this practice area.</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* New Case Modal */}
      <Modal isOpen={showNewCase} onClose={() => setShowNewCase(false)} title="Create New Case" icon="add" size="lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const formData = new FormData(e.currentTarget);
            handleCreateNewCase(formData);
            setShowNewCase(false);
          }}
        >
          <div className="space-y-md text-left">
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Case Title</label>
              <input name="name" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="e.g., Lexington vs. Allied Tech" required type="text" />
            </div>
            <div className="grid grid-cols-2 gap-md">
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Practice Area</label>
                <select name="type" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface">
                  <option>Civil Litigation</option>
                  <option>Criminal Defense</option>
                  <option>Corporate M&A</option>
                  <option>Estate Planning</option>
                </select>
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Client Name</label>
                <input name="client" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="e.g., Lexington Capital Group" required type="text" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-md">
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Client Email</label>
                <input name="clientEmail" type="email" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="billing@lexingtoncap.com" required />
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Client Phone</label>
                <input name="clientPhone" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="+1 (212) 555-0199" required type="text" />
              </div>
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Client Address</label>
              <input name="clientAddress" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="e.g., 745 Fifth Avenue, Suite 2200, New York, NY 10151" required type="text" />
            </div>
            <div className="grid grid-cols-2 gap-md">
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Assign Initial Associate</label>
                <select name="associateId" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface cursor-pointer">
                  <option value="">-- No Associate Assigned --</option>
                  {associatesList.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.role} &bull; {a.practiceArea})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Upload Case Documents</label>
                <input
                  name="files"
                  type="file"
                  multiple
                  className="w-full border border-outline-variant p-xs rounded-lg text-[11px] outline-none bg-surface cursor-pointer file:mr-sm file:py-1 file:px-sm file:rounded-md file:border-none file:bg-primary-container file:text-on-primary-container file:font-bold file:cursor-pointer"
                />
              </div>
            </div>
            <div className="flex justify-end gap-sm pt-sm">
              <button type="button" className="text-secondary font-label-md hover:underline px-md py-xs bg-transparent border-none cursor-pointer" onClick={() => setShowNewCase(false)}>Cancel</button>
              <button type="submit" className="bg-primary text-on-primary px-lg py-xs rounded-lg font-label-md hover:opacity-90 border-none cursor-pointer">
                Create Case
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Add New Associate Modal */}
      <Modal isOpen={showNewAssociate} onClose={() => setShowNewAssociate(false)} title="Register New Associate" icon="person_add" size="lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const formData = new FormData(e.currentTarget);
            const name = formData.get("name") as string;
            const role = formData.get("role") as string;
            const practiceArea = formData.get("practiceArea") as string;
            const email = formData.get("email") as string;
            const phone = formData.get("phone") as string;
            handleAddNewAssociate(name, role, practiceArea, email, phone);
            setShowNewAssociate(false);
          }}
        >
          <div className="space-y-md text-left">
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Associate Full Name</label>
              <input name="name" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="e.g., Juliet Cole" required type="text" />
            </div>
            <div className="grid grid-cols-2 gap-md">
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Role</label>
                <select name="role" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface">
                  <option>Senior Partner</option>
                  <option>Junior Partner</option>
                  <option>Senior Associate</option>
                  <option>Junior Associate</option>
                  <option>Paralegal</option>
                  <option>Clerk</option>
                  <option>Research Associate</option>
                </select>
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Practice Area</label>
                <select name="practiceArea" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface">
                  <option>Civil Litigation</option>
                  <option>Criminal Defense</option>
                  <option>Corporate M&A</option>
                  <option>Estate Planning</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-md">
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Work Email</label>
                <input name="email" type="email" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="name@lexdocx.com" required />
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">Phone Number</label>
                <input name="phone" className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface" placeholder="+1 (555) 000-0000" required type="text" />
              </div>
            </div>
            <div className="flex justify-end gap-sm pt-sm">
              <button type="button" className="text-secondary font-label-md hover:underline px-md py-xs bg-transparent border-none cursor-pointer" onClick={() => setShowNewAssociate(false)}>Cancel</button>
              <button type="submit" className="bg-primary text-on-primary px-lg py-xs rounded-lg font-label-md hover:opacity-90 border-none cursor-pointer">
                Register Associate
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Associate Detail Profile Modal */}
      {selectedAssocProfile && (
        <Modal
          isOpen={!!selectedAssocProfile}
          onClose={() => setSelectedAssocProfile(null)}
          title={`Associate Profile: ${selectedAssocProfile.name}`}
          icon="person"
          size="lg"
        >
          <div className="space-y-md text-left">
            <div className="flex gap-md items-center border-b border-outline-variant pb-md">
              <img
                className="w-16 h-16 rounded-full border border-outline-variant"
                src={selectedAssocProfile.avatar}
                alt={selectedAssocProfile.name}
              />
              <div>
                <h4 className="font-title-lg text-title-lg text-primary font-bold">{selectedAssocProfile.name}</h4>
                <p className="text-xs text-secondary font-semibold">{selectedAssocProfile.role} &bull; {selectedAssocProfile.practiceArea}</p>
                <div className="flex gap-md text-xs text-on-surface-variant mt-xs">
                  <span className="flex items-center gap-xs"><span className="material-symbols-outlined text-[14px]">mail</span> {selectedAssocProfile.email}</span>
                  <span className="flex items-center gap-xs"><span className="material-symbols-outlined text-[14px]">phone</span> {selectedAssocProfile.phone}</span>
                </div>
              </div>
            </div>

            <div>
              <h5 className="font-label-md text-on-surface-variant font-bold uppercase tracking-wider mb-sm">Assigned Matters &amp; Files</h5>
              <div className="space-y-sm max-h-72 overflow-y-auto custom-scrollbar">
                {selectedAssocProfile.teamAssignments && selectedAssocProfile.teamAssignments.length > 0 ? (
                  selectedAssocProfile.teamAssignments.map((assignment: any) => {
                    const c = assignment.case;
                    if (!c) return null;
                    return (
                      <div key={c.id} className="p-sm bg-surface-container-low border border-outline-variant rounded-xl space-y-xs">
                        <div className="flex justify-between items-center">
                          <p className="text-xs font-bold text-primary">{c.name} ({c.caseNumber})</p>
                          <span className="bg-secondary-container text-on-secondary-container px-xs py-base rounded text-[9px] font-bold">
                            Client: {c.client?.name || "N/A"}
                          </span>
                        </div>
                        <div className="space-y-xs pt-xs border-t border-outline-variant/30">
                          <p className="text-[10px] font-bold text-on-surface-variant">Access Case Files:</p>
                          {c.files && c.files.length > 0 ? (
                            c.files.map((file: any) => (
                              <div key={file.id} className="flex items-center justify-between p-xs bg-surface border border-outline-variant rounded">
                                <span className="text-xs truncate max-w-[280px]" title={file.fileName}>
                                  {file.fileName} ({(file.fileSize / 1024).toFixed(1)} KB)
                                </span>
                                <a
                                  href={file.filePath}
                                  download={file.fileName}
                                  className="material-symbols-outlined text-[16px] text-primary shrink-0 decoration-none flex items-center"
                                >
                                  download
                                </a>
                              </div>
                            ))
                          ) : (
                            <p className="text-[10px] text-on-surface-variant italic pl-xs">No files uploaded for this case</p>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-on-surface-variant italic text-center py-md">No cases currently assigned to this associate.</p>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}
      <SearchOverlay isOpen={showSearch} onClose={() => setShowSearch(false)} />
    </>
  );
}
