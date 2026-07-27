"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import Modal from "@/components/Modal";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import { useCalendarEvents, useCases, useAssociates, useClients } from "@/lib/hooks/useDatabase";
import { useAuthStore } from "@/lib/store/authStore";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import SearchOverlay from "@/components/SearchOverlay";
import { useUIStore } from "@/lib/store/uiStore";
import { useNotificationStore } from "@/lib/store/notificationStore";

export default function FirmCalendar() {
  const router = useRouter();
  const { showToast } = useToast();
  const role = useAuthStore((state) => state.role);
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized } = useUIStore();
  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<"calendar" | "agenda">("calendar");

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;
  
  const { events, loading, createEvent, deleteEvent, updateEvent, refetch } = useCalendarEvents();
  const { cases } = useCases();
  const { associates } = useAssociates();
  const { clients } = useClients();

  // Dynamic Month & Views
  const [currentDate, setCurrentDate] = useState(new Date());
  const [calendarView, setCalendarView] = useState<"month" | "week" | "day">("month");
  const [animatedDays, setAnimatedDays] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
 
  // Date Action Selector Modal State
  const [showDateOptionsModal, setShowDateOptionsModal] = useState(false);
  const [selectedDateForOptions, setSelectedDateForOptions] = useState("");

  // Dynamic list of associates & matter IDs
  const allAssociateNames = Array.from(
    new Set([
      ...associates.map((a) => a.name),
      ...events.map((e) => e.associate),
    ])
  ).filter(name => name && name !== "No Primary Associate" && name !== "None");
  if (allAssociateNames.length === 0) {
    allAssociateNames.push("Marcus Thorne", "Elisa Vance", "Sarah Jenkins");
  }

  const allMatterIds = Array.from(
    new Set([
      ...cases.map((c) => c.caseNumber),
      ...events.map((e) => e.matterId),
    ])
  );
  if (allMatterIds.length === 0) {
    allMatterIds.push("2024-0892", "2024-1102", "2024-0441");
  }

  // Filters State
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAssociates, setSelectedAssociates] = useState<string[]>([]);
  const [matterFilter, setMatterFilter] = useState("");
  const [globalFirmView, setGlobalFirmView] = useState(true);
 
  // Headers & Modals
  const [showSearch, setShowSearch] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showNewEventModal, setShowNewEventModal] = useState(false);
  const [selectedDetailedEvent, setSelectedDetailedEvent] = useState<any | null>(null);
  const [showDetailedModal, setShowDetailedModal] = useState(false);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const handleManualSync = async () => {
    if (syncing) return;
    setSyncing(true);
    showToast("Synchronizing with Google Calendar...", "sync", "info");
    try {
      const res = await fetch("/api/calendar/sync-inbound", {
        method: "POST"
      });
      if (res.ok) {
        const result = await res.json();
        await refetch();
        const msg = `Sync complete: ${result.createdCount} created, ${result.updatedCount} updated, ${result.deletedCount} deleted.`;
        showToast(msg, "check_circle", "success");
        useNotificationStore.getState().addNotification({
          title: "Calendar Synchronized",
          description: `Google Calendar sync complete: ${result.createdCount} created, ${result.updatedCount} updated, ${result.deletedCount} deleted.`,
          type: "EVENT",
          link: "/calendar"
        });
      } else {
        const errData = await res.json();
        showToast(`Sync failed: ${errData.error || "Server error"}`, "error", "error");
      }
    } catch (err) {
      console.error(err);
      showToast("Network error during sync", "error", "error");
    } finally {
      setSyncing(false);
    }
  };
  
  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch("/api/emails/settings");
        if (res.ok) {
          const data = await res.json();
          setGoogleConnected(data.gmailConnected);
        }
      } catch (err) {
        console.error("Failed to load email settings:", err);
      }
    }
    loadSettings();
  }, []);

  useEffect(() => {
    if (!googleConnected) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/calendar/sync-inbound", {
          method: "POST"
        });
        if (res.ok) {
          const result = await res.json();
          if (result.createdCount > 0 || result.updatedCount > 0 || result.deletedCount > 0) {
            await refetch();
            showToast("Calendar updated from Google Calendar", "sync", "success");
            useNotificationStore.getState().addNotification({
              title: "Calendar Updated",
              description: `Google Calendar updates synced: ${result.createdCount} created, ${result.updatedCount} updated, ${result.deletedCount} deleted.`,
              type: "EVENT",
              link: "/calendar"
            });
          }
        }
      } catch (err) {
        console.error("Silent sync failed:", err);
      }
    }, 30000); // 30 seconds

    return () => clearInterval(interval);
  }, [googleConnected, refetch]);

  // Form State
  const [newEventTitle, setNewEventTitle] = useState("");
  const [newEventDate, setNewEventDate] = useState("2024-10-12");
  const [newEventMatterId, setNewEventMatterId] = useState("4201");
  const [newEventAssociate, setNewEventAssociate] = useState("A. Henderson");
  const [newEventType, setNewEventType] = useState<"discovery" | "court" | "consult" | "meeting" | "other">("discovery");
  const [newEventTime, setNewEventTime] = useState("10:00 AM");
  const [newEventLocation, setNewEventLocation] = useState("");
  const [newEventDescription, setNewEventDescription] = useState("");
  const [newEventAdditionalAssociates, setNewEventAdditionalAssociates] = useState<string[]>([]);
  const [newEventAdditionalClients, setNewEventAdditionalClients] = useState<string[]>([]);
  const [newEventAdditionalEmails, setNewEventAdditionalEmails] = useState("");
  const [newEventSendEmails, setNewEventSendEmails] = useState(true);
  const [newEventReminders, setNewEventReminders] = useState<number[]>([120, 1440]);

  // Drawer / Editing State
  const [isEditingEvent, setIsEditingEvent] = useState(false);
  const [editingEventTitle, setEditingEventTitle] = useState("");
  const [editingEventDate, setEditingEventDate] = useState("");
  const [editingEventTime, setEditingEventTime] = useState("");
  const [editingEventMatterId, setEditingEventMatterId] = useState("");
  const [editingEventAssociate, setEditingEventAssociate] = useState("");
  const [editingEventType, setEditingEventType] = useState<"discovery" | "court" | "consult" | "meeting" | "other">("discovery");
  const [editingEventLocation, setEditingEventLocation] = useState("");
  const [editingEventDescription, setEditingEventDescription] = useState("");
  const [editingEventAdditionalAssociates, setEditingEventAdditionalAssociates] = useState<string[]>([]);
  const [editingEventAdditionalClients, setEditingEventAdditionalClients] = useState<string[]>([]);
  const [editingEventAdditionalEmails, setEditingEventAdditionalEmails] = useState("");
  const [editingEventSendEmails, setEditingEventSendEmails] = useState(true);
  const [editingEventReminders, setEditingEventReminders] = useState<number[]>([]);

  // Sync selected associates on load
  useEffect(() => {
    if (selectedAssociates.length === 0 && allAssociateNames.length > 0) {
      setSelectedAssociates(allAssociateNames);
    }
  }, [allAssociateNames, selectedAssociates.length]);

  // Set default associate and matter
  useEffect(() => {
    if (allAssociateNames.length > 0 && !allAssociateNames.includes(newEventAssociate)) {
      setNewEventAssociate(allAssociateNames[0]);
    }
  }, [allAssociateNames, newEventAssociate]);

  useEffect(() => {
    if (allMatterIds.length > 0 && !allMatterIds.includes(newEventMatterId)) {
      setNewEventMatterId(allMatterIds[0]);
    }
  }, [allMatterIds, newEventMatterId]);


  useEffect(() => {
    if (showNewEventModal) {
      setNewEventTitle("");
      setNewEventLocation("");
      setNewEventDescription("");
      setNewEventAdditionalAssociates([]);
      setNewEventAdditionalClients([]);
      setNewEventAdditionalEmails("");
      setNewEventSendEmails(true);
      setNewEventReminders([120, 1440]);
    }
  }, [showNewEventModal]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAnimatedDays(false);
    const t = setTimeout(() => {
      setAnimatedDays(true);
    }, 100);
    return () => clearTimeout(t);
  }, [currentDate, calendarView]);

  useEffect(() => {
    if (showSearch && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [showSearch]);

  // Click-outside handler for notifications dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    }
    if (showNotifications) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showNotifications]);

  // ESC key handler to close search/notification overlays
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowSearch(false);
        setShowNotifications(false);
        setShowNewEventModal(false);
        setShowDateOptionsModal(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const triggerInvite = () => {
    setShowInvite(true);
    showToast("Synchronizing calendar invites...", "sync", "info");
    setTimeout(() => {
      setShowInvite(false);
      showToast("ICS Invitation Sent to Participants", "mail", "success");
    }, 4500);
  };

  const handleAssociateToggle = (name: string) => {
    setSelectedAssociates((prev) =>
      prev.includes(name) ? prev.filter((a) => a !== name) : [...prev, name]
    );
  };

  // Prev / Next — previously these ALWAYS jumped by a full month regardless of
  // calendarView, even though the header text correctly showed "Week of..." or a
  // specific day. Clicking the arrows in Week or Day view did nothing useful —
  // it silently jumped a whole month while claiming (via the header) to be
  // showing a single week or day. Now navigation actually matches the view.
  const goToPrevious = () => {
    setCurrentDate((prev) => {
      if (calendarView === "week") {
        const d = new Date(prev);
        d.setDate(d.getDate() - 7);
        return d;
      }
      if (calendarView === "day") {
        const d = new Date(prev);
        d.setDate(d.getDate() - 1);
        return d;
      }
      return new Date(prev.getFullYear(), prev.getMonth() - 1, 1);
    });
  };

  const goToNext = () => {
    setCurrentDate((prev) => {
      if (calendarView === "week") {
        const d = new Date(prev);
        d.setDate(d.getDate() + 7);
        return d;
      }
      if (calendarView === "day") {
        const d = new Date(prev);
        d.setDate(d.getDate() + 1);
        return d;
      }
      return new Date(prev.getFullYear(), prev.getMonth() + 1, 1);
    });
  };

  const setToday = () => {
    // Previously this reset to the 1st of the current month regardless of view,
    // which made "Today" useless in Week/Day view (it wouldn't actually land on
    // today's date). Now it goes to the real current date.
    setCurrentDate(new Date());
  };

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  // Helper resolvers for multi-person name badges
  const getAssociateNamesFromIds = (idsStr: string | null | undefined) => {
    if (!idsStr) return [];
    const ids = idsStr.split(",").map(id => id.trim()).filter(Boolean);
    return ids
      .map(id => associates.find(a => a.id === id)?.name || id)
      .filter(Boolean);
  };

  const getClientNamesFromIds = (idsStr: string | null | undefined) => {
    if (!idsStr) return [];
    const ids = idsStr.split(",").map(id => id.trim()).filter(Boolean);
    return ids
      .map(id => clients.find(c => c.id === id)?.name || id)
      .filter(Boolean);
  };

  const getDaysRemaining = (dateStr: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(dateStr);
    target.setHours(0, 0, 0, 0);
    const diffTime = target.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return { text: "Today", style: "bg-amber-100 text-amber-800 border-amber-200" };
    if (diffDays === 1) return { text: "Tomorrow", style: "bg-amber-100 text-amber-800 border-amber-200" };
    if (diffDays === -1) return { text: "Yesterday (Overdue)", style: "bg-error/10 text-error border-error/20" };
    if (diffDays < 0) return { text: `${Math.abs(diffDays)} days ago (Overdue)`, style: "bg-error/10 text-error border-error/20" };
    if (diffDays <= 7) return { text: `In ${diffDays} days`, style: "bg-success/10 text-success border-success/20" };
    return { text: `In ${diffDays} days`, style: "bg-primary/10 text-primary border-primary/20" };
  };

  // Event creation
  const handleCreateEvent = async () => {
    if (!newEventTitle.trim()) {
      showToast("Event title is required", "warning", "warning");
      return;
    }
    try {
      await createEvent({
        title: newEventTitle,
        date: newEventDate,
        matterId: newEventMatterId,
        associate: newEventAssociate,
        type: newEventType,
        time: newEventTime,
        location: newEventLocation,
        description: newEventDescription,
        additionalAssociates: newEventAdditionalAssociates.join(","),
        additionalClients: newEventAdditionalClients.join(","),
        additionalEmails: newEventAdditionalEmails,
        sendEmails: newEventSendEmails,
        reminders: newEventReminders,
      });
      setShowNewEventModal(false);
      setNewEventTitle("");
      setNewEventLocation("");
      setNewEventDescription("");
      setNewEventAdditionalAssociates([]);
      setNewEventAdditionalClients([]);
      setNewEventAdditionalEmails("");
      setNewEventSendEmails(true);
      setNewEventReminders([120, 1440]);
      // Previously triggerInvite() was fully built (the animated "Event
      // Synchronized / Invite Sent" overlay) but never actually called anywhere
      // in this file — dead code. When the user opts to send email invitations,
      // show that richer confirmation instead of the generic toast.
      if (newEventSendEmails) {
        triggerInvite();
      } else {
        showToast(`Created Event: ${newEventTitle}`, "check_circle", "success");
      }
    } catch (err) {
      showToast("Failed to create event", "error", "error");
    }
  };

  const handleUpdateEvent = async () => {
    if (!editingEventTitle.trim()) {
      showToast("Event title is required", "warning", "warning");
      return;
    }
    try {
      const updated = await updateEvent(selectedDetailedEvent.id, {
        title: editingEventTitle,
        date: editingEventDate,
        time: editingEventTime || null,
        matterId: editingEventMatterId,
        associate: editingEventAssociate,
        type: editingEventType,
        location: editingEventLocation || null,
        description: editingEventDescription || null,
        additionalAssociates: editingEventAdditionalAssociates.join(","),
        additionalClients: editingEventAdditionalClients.join(","),
        additionalEmails: editingEventAdditionalEmails,
        sendEmails: editingEventSendEmails,
        reminders: editingEventReminders,
      });
      
      setSelectedDetailedEvent(updated);
      setIsEditingEvent(false);
      showToast(`Updated Event: ${editingEventTitle}`, "check_circle", "success");
    } catch (err) {
      showToast("Failed to update event", "error", "error");
    }
  };

  const startEditingEvent = () => {
    if (!selectedDetailedEvent) return;
    setEditingEventTitle(selectedDetailedEvent.title);
    setEditingEventDate(selectedDetailedEvent.date);
    setEditingEventTime(selectedDetailedEvent.time || "10:00 AM");
    setEditingEventMatterId(selectedDetailedEvent.matterId || "");
    setEditingEventAssociate(selectedDetailedEvent.associate || "");
    setEditingEventType(selectedDetailedEvent.type || "discovery");
    setEditingEventLocation(selectedDetailedEvent.location || "");
    setEditingEventDescription(selectedDetailedEvent.description || "");

    const addAssocs = selectedDetailedEvent.additionalAssociates 
      ? selectedDetailedEvent.additionalAssociates.split(",").map((s: string) => s.trim()).filter(Boolean) 
      : [];
    const addClients = selectedDetailedEvent.additionalClients 
      ? selectedDetailedEvent.additionalClients.split(",").map((s: string) => s.trim()).filter(Boolean) 
      : [];
    setEditingEventAdditionalAssociates(addAssocs);
    setEditingEventAdditionalClients(addClients);
    setEditingEventAdditionalEmails(selectedDetailedEvent.additionalEmails || "");
    setEditingEventSendEmails(true);
    const reminderMinutes = selectedDetailedEvent.reminders
      ? selectedDetailedEvent.reminders.map((r: any) => r.triggerMinutesBefore)
      : [];
    setEditingEventReminders(reminderMinutes);
    setIsEditingEvent(true);
  };

  const cancelEditingEvent = () => {
    setIsEditingEvent(false);
  };


  // Filter logic
  const filteredEvents = events.filter((e) => {
    if (!globalFirmView && e.associate !== "A. Henderson") return false;
    if (e.associate !== "No Primary Associate" && !selectedAssociates.includes(e.associate)) return false;
    if (matterFilter && !e.matterId.includes(matterFilter)) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        e.title.toLowerCase().includes(q) ||
        e.associate.toLowerCase().includes(q) ||
        e.matterId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Calculate Month Days Grid
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const firstDayIndex = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();
  const prevTotalDays = new Date(year, month, 0).getDate();

  const daysArray = [];

  // Add trailing days from previous month
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    const d = prevTotalDays - i;
    const m = month === 0 ? 12 : month;
    const y = month === 0 ? year - 1 : year;
    daysArray.push({
      day: d,
      isCurrentMonth: false,
      dateString: `${y}-${m.toString().padStart(2, "0")}-${d.toString().padStart(2, "0")}`,
    });
  }

  // Add current month days
  for (let i = 1; i <= totalDays; i++) {
    daysArray.push({
      day: i,
      isCurrentMonth: true,
      dateString: `${year}-${(month + 1).toString().padStart(2, "0")}-${i.toString().padStart(2, "0")}`,
    });
  }

  // Add next month leading days
  const remainingCells = 42 - daysArray.length;
  for (let i = 1; i <= remainingCells; i++) {
    const m = month === 11 ? 1 : month + 2;
    const y = month === 11 ? year + 1 : year;
    daysArray.push({
      day: i,
      isCurrentMonth: false,
      dateString: `${y}-${m.toString().padStart(2, "0")}-${i.toString().padStart(2, "0")}`,
    });
  }

  // Real "week containing currentDate" — previously Week view just showed
  // daysArray.slice(firstDayIndex, firstDayIndex + 7), i.e. always the FIRST row
  // of the month grid, regardless of which day was actually selected. That made
  // it impossible to ever view week 2, 3, or 4 of a month.
  const weekStart = new Date(currentDate);
  weekStart.setDate(currentDate.getDate() - currentDate.getDay());
  const weekDaysArray = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return {
      day: d.getDate(),
      isCurrentMonth: d.getMonth() === month,
      dateString: `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`,
    };
  });

  const getTypeStyles = (type: string) => {
    switch (type) {
      case "discovery":
        return "bg-secondary-container text-on-secondary-container border-l-2 border-secondary";
      case "court":
        return "bg-error-container text-on-error-container border-l-2 border-error";
      case "consult":
        return "bg-tertiary-fixed text-on-tertiary-fixed-variant border-l-2 border-tertiary";
      case "meeting":
        return "bg-primary-container text-on-primary-container border-l-2 border-primary";
      default:
        return "bg-surface-container-high text-on-surface border-l-2 border-outline";
    }
  };

  const todayStr = new Date().toISOString().split("T")[0];

  return (
    <>
      {/* Header */}
      <header className={`fixed top-0 right-0 h-16 bg-surface border-b border-outline-variant z-50 flex justify-between items-center px-gutter transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="font-headline-md text-headline-md font-bold text-primary ml-xs">Firm Calendar</h2>
          <div className="flex gap-sm ml-lg">
            <button
              type="button"
              onClick={() => setActiveTab("calendar")}
              className={`font-label-md text-label-md py-1 px-xs border-none bg-transparent cursor-pointer transition-all ${
                activeTab === "calendar"
                  ? "text-primary border-b-2 border-primary font-bold"
                  : "text-on-surface-variant hover:text-primary"
              }`}
            >
              Timeline View
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("agenda")}
              className={`font-label-md text-label-md py-1 px-xs border-none bg-transparent cursor-pointer transition-all ${
                activeTab === "agenda"
                  ? "text-primary border-b-2 border-primary font-bold"
                  : "text-on-surface-variant hover:text-primary"
              }`}
            >
              Deadlines & Agenda
            </button>
          </div>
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

      {/* Main Content Area */}
      <main className={`mt-16 h-[calc(100vh-64px)] flex overflow-hidden bg-gradient-to-br from-surface to-surface-container-low transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        {activeTab === "calendar" ? (
          /* Calendar Grid Container */
          <section className="flex-grow p-gutter overflow-y-auto custom-scrollbar flex flex-col">
          <div className="flex justify-between items-center mb-md shrink-0">
            <div className="flex items-center gap-sm">
              <button className="p-xs hover:bg-surface-container-high rounded transition-colors" onClick={goToPrevious}>
                <span className="material-symbols-outlined">chevron_left</span>
              </button>
              <h3 className="font-headline-lg text-headline-lg bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent min-w-[200px] text-center drop-shadow-sm font-bold">
                {calendarView === "month" 
                  ? `${monthNames[month]} ${year}` 
                  : calendarView === "week" 
                  ? `Week of ${monthNames[month]} ${currentDate.getDate()}, ${year}` 
                  : `${monthNames[month]} ${currentDate.getDate()}, ${year}`}
              </h3>
              <button className="p-xs hover:bg-surface-container-high rounded transition-colors" onClick={goToNext}>
                <span className="material-symbols-outlined">chevron_right</span>
              </button>
              <button className="ml-sm font-label-md text-label-md px-sm py-1 border border-outline-variant rounded hover:bg-surface-container-low transition-colors" onClick={setToday}>
                Today
              </button>
            </div>
            <div className="flex bg-surface-container/50 backdrop-blur-md border border-outline-variant/50 rounded-lg p-1 shadow-inner">
              <button 
                className={`px-md py-1 text-label-md font-label-md transition-all rounded-md ${calendarView === 'month' ? 'bg-surface text-primary shadow-md scale-105' : 'text-on-surface-variant hover:text-primary hover:bg-surface-container-low'}`}
                onClick={() => setCalendarView("month")}
              >
                Month
              </button>
              <button 
                className={`px-md py-1 text-label-md font-label-md transition-all rounded-md ${calendarView === 'week' ? 'bg-surface text-primary shadow-md scale-105' : 'text-on-surface-variant hover:text-primary hover:bg-surface-container-low'}`}
                onClick={() => setCalendarView("week")}
              >
                Week
              </button>
              <button 
                className={`px-md py-1 text-label-md font-label-md transition-all rounded-md ${calendarView === 'day' ? 'bg-surface text-primary shadow-md scale-105' : 'text-on-surface-variant hover:text-primary hover:bg-surface-container-low'}`}
                onClick={() => setCalendarView("day")}
              >
                Day
              </button>
            </div>
          </div>
          
          {/* Calendar Views Container */}
          <div className="flex-1 bg-surface border border-outline-variant rounded-xl overflow-hidden shadow-sm flex flex-col">
            
            {/* MONTH VIEW */}
            {calendarView === "month" && (
              <div className="flex-1 flex flex-col">
                <div className="grid grid-cols-7 border-b border-outline-variant bg-surface-container-low text-center shrink-0">
                  {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => (
                    <div key={d} className="py-xs font-label-md text-label-md text-on-surface-variant font-bold">{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 flex-grow">
                  {daysArray.map((cell, idx) => {
                    const dayEvents = filteredEvents.filter((e) => e.date === cell.dateString);
                    const isTodayCell = cell.dateString === todayStr;
                    
                    return (
                      <div
                        key={idx}
                        className={`min-h-[100px] p-xs border-r border-b border-outline-variant/40 hover:bg-surface-container-low hover:shadow-inner transition-all duration-300 relative group flex flex-col justify-between ${
                          cell.isCurrentMonth ? "text-on-surface bg-surface/40 backdrop-blur-sm" : "text-on-surface-variant opacity-40 bg-surface-container-lowest/50"
                        } ${isTodayCell ? "bg-gradient-to-b from-primary/10 to-primary/5 ring-1 ring-inset ring-primary/30" : ""} ${animatedDays ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}
                        onClick={() => {
                          setSelectedDateForOptions(cell.dateString);
                          setShowDateOptionsModal(true);
                        }}
                      >
                        <div>
                          <div className="flex justify-between items-center mb-xs">
                            <span className={`font-body-sm text-body-sm font-semibold rounded-full w-6 h-6 flex items-center justify-center transition-all ${
                              isTodayCell ? "bg-gradient-to-tr from-primary to-secondary text-white shadow-md scale-110" : ""
                            }`}>
                              {cell.day}
                            </span>
                            {cell.dateString === "2024-10-09" && (
                              <span className="text-[9px] font-bold text-primary uppercase bg-primary-container px-1 rounded animate-pulse">ICS</span>
                            )}
                          </div>
                          
                          <div className="space-y-1">
                            {dayEvents.map((evt) => (
                              <div
                                key={evt.id}
                                className={`p-base rounded-md text-[10px] font-bold overflow-hidden text-ellipsis whitespace-nowrap border-l-[3px] shadow-sm hover:shadow-md hover:-translate-y-[1px] transition-all duration-300 ${getTypeStyles(evt.type)} cursor-pointer flex items-center justify-between`}
                                title={`${evt.title} (${evt.associate})`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDetailedEvent(evt);
                                  setShowDetailedModal(true);
                                }}
                              >
                                <span className="overflow-hidden text-ellipsis whitespace-nowrap flex-1">
                                  {evt.time && <span className="mr-1 opacity-75">{evt.time}</span>}
                                  {evt.title}
                                </span>
                                {evt.googleEventId && (
                                  <span className="material-symbols-outlined text-[10px] text-primary shrink-0 ml-xs" title="Synced with Google Calendar">sync</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 bg-primary/5 transition-opacity cursor-pointer">
                          <span className="material-symbols-outlined text-primary text-[20px] bg-white rounded-full p-base shadow">add_circle</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* WEEK VIEW */}
            {calendarView === "week" && (
              <div className="flex-grow overflow-y-auto p-md space-y-md">
                <div className="grid grid-cols-7 gap-sm text-center bg-surface-container-low p-sm rounded-lg border border-outline-variant">
                  {weekDaysArray.map((cell, idx) => {
                    const dayEvents = filteredEvents.filter((e) => e.date === cell.dateString);
                    const isTodayCell = cell.dateString === todayStr;
                    return (
                      <div 
                        key={idx} 
                        className={`p-sm rounded-lg border cursor-pointer hover:bg-surface-container-low transition-colors ${isTodayCell ? 'border-primary bg-primary-fixed/10' : 'border-outline-variant'} ${!cell.isCurrentMonth ? 'opacity-50' : ''}`}
                        onClick={() => {
                          setSelectedDateForOptions(cell.dateString);
                          setShowDateOptionsModal(true);
                        }}
                      >
                        <p className="font-label-md text-xs uppercase text-on-surface-variant font-bold">
                          {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][idx]}
                        </p>
                        <p className="font-headline-md text-lg font-bold">{cell.day}</p>
                        <p className="text-[10px] text-primary mt-1 font-semibold">{dayEvents.length} Events</p>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-sm">
                  <h4 className="font-label-md text-label-md text-secondary uppercase tracking-wider">Weekly Schedule Detailed</h4>
                  {weekDaysArray.map((cell, idx) => {
                    const dayEvents = filteredEvents.filter((e) => e.date === cell.dateString);
                    const isTodayCell = cell.dateString === todayStr;
                    return (
                      <div key={idx} className={`p-md border rounded-xl flex gap-md items-start ${isTodayCell ? 'border-primary/50 bg-primary-fixed/5' : 'border-outline-variant bg-surface'} ${!cell.isCurrentMonth ? 'opacity-60' : ''}`}>
                        <div className="w-16 shrink-0 text-center">
                          <p className="font-label-md text-xs text-on-surface-variant">
                            {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][idx]}
                          </p>
                          <p className="font-headline-md text-xl font-bold">{cell.day}</p>
                        </div>
                        <div className="flex-1 space-y-xs">
                          {dayEvents.length === 0 ? (
                            <p className="text-xs text-on-surface-variant italic py-base">No court filings or events scheduled.</p>
                          ) : (
                            dayEvents.map((evt) => (
                              <div 
                                key={evt.id} 
                                className={`p-sm rounded-lg border flex items-center justify-between ${getTypeStyles(evt.type)} cursor-pointer hover:opacity-90`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDetailedEvent(evt);
                                  setShowDetailedModal(true);
                                }}
                              >
                                <div className="flex gap-sm items-center">
                                  <span className="font-body-md font-bold text-xs">{evt.time || "ALL DAY"}</span>
                                  <span className="font-body-md text-sm">{evt.title}</span>
                                  <span className="text-[10px] opacity-75 bg-black/5 px-2 py-0.5 rounded-full font-bold">Matter #{evt.matterId}</span>
                                  {evt.googleEventId && (
                                    <span className="material-symbols-outlined text-xs text-primary flex items-center justify-center" title="Synced with Google Calendar">sync</span>
                                  )}
                                </div>
                                <span className="font-label-md text-xs font-bold">{evt.associate}</span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* DAY VIEW */}
            {calendarView === "day" && (
              <div className="flex-grow flex overflow-hidden">
                <div className="w-48 bg-surface-container-low border-r border-outline-variant p-md flex flex-col justify-between shrink-0">
                  <div>
                    <h5 className="font-label-md text-label-md text-secondary uppercase tracking-widest mb-sm">Current Selection</h5>
                    <p className="font-headline-md text-xl font-bold">{monthNames[month]} {currentDate.getDate()}, {year}</p>
                    <p className="text-xs text-on-surface-variant mt-xs">Active target day.</p>
                  </div>
                  <button 
                    className="w-full bg-primary text-on-primary py-xs rounded font-label-md text-label-md hover:opacity-90 flex items-center justify-center gap-xs shadow-sm"
                    onClick={() => {
                      setNewEventDate(`${year}-${(month + 1).toString().padStart(2, '0')}-${currentDate.getDate().toString().padStart(2, '0')}`);
                      setShowNewEventModal(true);
                    }}
                  >
                    <span className="material-symbols-outlined text-sm">add</span> Add Event
                  </button>
                </div>
                
                <div className="flex-1 overflow-y-auto p-md space-y-sm">
                  {["09:00 AM", "10:00 AM", "11:00 AM", "12:00 PM", "01:00 PM", "02:00 PM", "03:00 PM", "04:00 PM", "05:00 PM"].map((hour) => {
                    const dayDate = `${year}-${(month + 1).toString().padStart(2, "0")}-${currentDate.getDate().toString().padStart(2, "0")}`;
                    const hourlyEvts = filteredEvents.filter((e) => e.date === dayDate && e.time === hour);
                    
                    return (
                      <div key={hour} className="flex gap-md border-b border-outline-variant/30 py-sm min-h-[70px] items-start">
                        <span className="w-20 font-label-md text-xs text-on-surface-variant font-bold shrink-0">{hour}</span>
                        <div className="flex-1 space-y-1">
                          {hourlyEvts.length === 0 ? (
                            <div className="h-6 rounded bg-surface border border-dashed border-outline-variant/50 hover:border-primary/50 transition-colors cursor-pointer" onClick={() => {
                              setNewEventDate(dayDate);
                              setNewEventTime(hour);
                              setShowNewEventModal(true);
                            }} />
                          ) : (
                            hourlyEvts.map((evt) => (
                              <div 
                                key={evt.id} 
                                className={`p-sm rounded-lg border flex items-center justify-between shadow-sm ${getTypeStyles(evt.type)} cursor-pointer hover:opacity-90`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDetailedEvent(evt);
                                  setShowDetailedModal(true);
                                }}
                              >
                                <div className="flex items-center gap-sm">
                                  <span className="font-body-md text-sm font-bold">{evt.title}</span>
                                  <span className="text-[10px] bg-white/30 px-2 py-0.5 rounded-full font-bold">Matter #{evt.matterId}</span>
                                  {evt.googleEventId && (
                                    <span className="material-symbols-outlined text-xs text-primary flex items-center justify-center" title="Synced with Google Calendar">sync</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-sm">
                                  <span className="text-xs font-semibold opacity-80">{evt.associate}</span>
                                  <button 
                                    className="material-symbols-outlined text-sm hover:text-error cursor-pointer border-none bg-transparent"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      try {
                                        await deleteEvent(evt.id);
                                        showToast("Event removed", "delete", "warning");
                                      } catch (err) {
                                        showToast("Failed to remove event", "error", "error");
                                      }
                                    }}
                                  >
                                    delete
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          </div>
        </section>
        ) : (
          /* Deadlines & Agenda Tracker */
          <section className="flex-grow p-gutter overflow-y-auto custom-scrollbar flex flex-col animate-in fade-in duration-300">
            <div className="flex justify-between items-center mb-md shrink-0">
              <div>
                <h3 className="font-headline-lg text-lg font-bold text-primary">Deadlines & Agenda Tracker</h3>
                <p className="text-xs text-on-surface-variant">Central directory of statutory filings, discovery cut-offs, and court dockets.</p>
              </div>
              <button
                type="button"
                className="bg-primary text-on-primary px-md py-xs rounded-lg font-label-md text-xs hover:opacity-90 flex items-center gap-xs shadow-sm border-none cursor-pointer"
                onClick={() => {
                  const today = new Date().toISOString().split("T")[0];
                  setNewEventDate(today);
                  setShowNewEventModal(true);
                }}
              >
                <span className="material-symbols-outlined text-sm">add</span> Schedule Event
              </button>
            </div>

            {/* Metrics cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-md mb-lg shrink-0">
              <div className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/60 flex items-center gap-md">
                <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined">calendar_today</span>
                </div>
                <div>
                  <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">Active Deadlines</p>
                  <p className="text-xl font-bold text-primary">{filteredEvents.length}</p>
                </div>
              </div>
              <div className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/60 flex items-center gap-md">
                <div className="w-10 h-10 rounded-full bg-error/10 text-error flex items-center justify-center">
                  <span className="material-symbols-outlined">gavel</span>
                </div>
                <div>
                  <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">Court Hearings</p>
                  <p className="text-xl font-bold text-error">{filteredEvents.filter(e => e.type === "court").length}</p>
                </div>
              </div>
              <div className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/60 flex items-center gap-md">
                <div className="w-10 h-10 rounded-full bg-secondary/10 text-secondary flex items-center justify-center">
                  <span className="material-symbols-outlined">history_edu</span>
                </div>
                <div>
                  <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">Discovery Cut-offs</p>
                  <p className="text-xl font-bold text-secondary">{filteredEvents.filter(e => e.type === "discovery").length}</p>
                </div>
              </div>
              <div className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/60 flex items-center gap-md">
                <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center">
                  <span className="material-symbols-outlined">groups</span>
                </div>
                <div>
                  <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">Meetings / Consults</p>
                  <p className="text-xl font-bold text-primary">{filteredEvents.filter(e => e.type === "consult" || e.type === "meeting").length}</p>
                </div>
              </div>
            </div>

            {/* List of events */}
            <div className="flex-grow overflow-y-auto pr-xs custom-scrollbar">
              {[...filteredEvents]
                .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
                .length === 0 ? (
                  <div className="flex flex-col items-center justify-center bg-surface border border-outline-variant rounded-xl p-xl shadow-sm text-center h-48">
                    <span className="material-symbols-outlined text-4xl text-outline mb-sm">event_busy</span>
                    <h4 className="font-headline-md text-sm font-bold text-primary">No Deadlines Found</h4>
                    <p className="text-xs text-on-surface-variant max-w-[280px] mt-xs">Adjust your search query or filters in the sidebar to display matters.</p>
                  </div>
                ) : (
                  <div className="space-y-sm">
                    {[...filteredEvents]
                      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
                      .map((evt) => {
                        const days = getDaysRemaining(evt.date);
                        const caseInfo = cases.find(c => c.caseNumber === evt.matterId);
                        const evtDate = new Date(evt.date);
                        const mName = evtDate.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
                        const dNum = evtDate.getDate();
                        const dayName = evtDate.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
                        
                        return (
                          <div 
                            key={evt.id} 
                            className="flex items-center gap-md p-md bg-white border border-outline-variant/60 rounded-xl hover:border-primary hover:shadow-md transition-all duration-300 cursor-pointer"
                            onClick={() => {
                              setSelectedDetailedEvent(evt);
                              setShowDetailedModal(true);
                            }}
                          >
                            {/* Date Badge */}
                            <div className="w-16 h-16 bg-surface-container-low border border-outline-variant/50 rounded-lg flex flex-col items-center justify-center shrink-0 shadow-inner">
                              <span className="text-[10px] font-bold text-secondary tracking-wider leading-none mb-[2px]">{mName}</span>
                              <span className="text-2xl font-black text-primary leading-none">{dNum}</span>
                              <span className="text-[8px] font-bold text-on-surface-variant/80 tracking-wide mt-1 leading-none">{dayName}</span>
                            </div>

                            {/* Content */}
                            <div className="flex-grow min-w-0 bg-transparent text-left">
                              <div className="flex items-center gap-sm flex-wrap mb-1">
                                <span className={`text-[9px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${getTypeStyles(evt.type)} border border-black/5`}>
                                  {evt.type}
                                </span>
                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${days.style}`}>
                                  {days.text}
                                </span>
                                {evt.googleEventId && (
                                  <span className="material-symbols-outlined text-[14px] text-primary shrink-0" title="Synced with Google Calendar">sync</span>
                                )}
                              </div>
                              
                              <h4 className="font-headline-md text-sm font-bold text-primary truncate">
                                {evt.title}
                              </h4>
                              
                              <div className="flex items-center gap-md mt-sm text-[11px] text-on-surface-variant flex-wrap font-medium">
                                <span className="flex items-center gap-xs">
                                  <span className="material-symbols-outlined text-[14px]">work</span>
                                  {caseInfo ? (
                                    <span className="font-bold text-primary">Case #{evt.matterId}: {caseInfo.name}</span>
                                  ) : (
                                    <span>Case #{evt.matterId} (Internal Meeting)</span>
                                  )}
                                </span>
                                
                                <span className="flex items-center gap-xs">
                                  <span className="material-symbols-outlined text-[14px]">person</span>
                                  <span>Assigned: <strong>{evt.associate}</strong></span>
                                </span>
                                
                                {evt.time && (
                                  <span className="flex items-center gap-xs">
                                    <span className="material-symbols-outlined text-[14px]">schedule</span>
                                    <span>{evt.time}</span>
                                  </span>
                                )}
                                
                                {evt.location && (
                                  <span className="flex items-center gap-xs max-w-[200px] truncate">
                                    <span className="material-symbols-outlined text-[14px]">pin_drop</span>
                                    <span className="truncate">{evt.location}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-sm shrink-0">
                              <button 
                                type="button"
                                className="w-8 h-8 rounded-full border border-outline-variant hover:bg-surface-container-high hover:border-primary flex items-center justify-center cursor-pointer transition-colors bg-transparent"
                                title="View details & attendees"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDetailedEvent(evt);
                                  setShowDetailedModal(true);
                                }}
                              >
                                <span className="material-symbols-outlined text-[16px] text-primary">info</span>
                              </button>
                              <button 
                                type="button"
                                className="w-8 h-8 rounded-full border border-error/20 hover:bg-error-container hover:border-error flex items-center justify-center cursor-pointer transition-colors bg-transparent"
                                title="Delete deadline"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (confirm("Are you sure you want to delete this event?")) {
                                    try {
                                      await deleteEvent(evt.id);
                                      showToast("Event removed", "delete", "warning");
                                    } catch (err) {
                                      showToast("Failed to remove event", "error", "error");
                                    }
                                  }
                                }}
                              >
                                <span className="material-symbols-outlined text-[16px] text-error">delete</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
            </div>
          </section>
        )}

        {/* Filters Sidebar / Details Drawer Panel */}
        <aside className="w-[380px] bg-surface-container-lowest border-l border-outline-variant p-md flex flex-col gap-lg h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar shrink-0">
          {showDetailedModal && selectedDetailedEvent ? (
            <div className="flex flex-col h-full gap-md">
              {/* Drawer Header */}
              <div className="border-b border-outline-variant pb-sm flex justify-between items-center bg-surface-container-lowest">
                <div className="flex items-center gap-xs">
                  <span className="material-symbols-outlined text-primary">
                    {isEditingEvent ? "edit" : "info"}
                  </span>
                  <span className="font-headline-sm text-sm font-bold text-primary">
                    {isEditingEvent ? "Edit Event" : "Event Details"}
                  </span>
                </div>
                <div className="flex items-center gap-sm">
                  {!isEditingEvent && (
                    <button 
                      className="font-label-md text-xs text-primary hover:text-secondary flex items-center gap-xs border border-outline-variant rounded px-sm py-1 bg-surface transition-colors cursor-pointer"
                      onClick={startEditingEvent}
                    >
                      <span className="material-symbols-outlined text-xs">edit</span> Edit
                    </button>
                  )}
                  <button 
                    className="p-xs hover:bg-surface-container-high rounded-full transition-colors flex items-center justify-center cursor-pointer border-none bg-transparent" 
                    onClick={() => {
                      setShowDetailedModal(false);
                      setIsEditingEvent(false);
                    }}
                  >
                    <span className="material-symbols-outlined text-sm">close</span>
                  </button>
                </div>
              </div>

              {/* Drawer Content */}
              <div className="flex-1 space-y-md">
                {isEditingEvent ? (
                  /* EDIT MODE FORM */
                  <div className="space-y-md">
                    <div>
                      <label className="font-label-md text-xs text-on-surface-variant block mb-xs">Event Title</label>
                      <input 
                        type="text"
                        className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-xs bg-surface"
                        value={editingEventTitle}
                        onChange={(e) => setEditingEventTitle(e.target.value)}
                      />
                    </div>
                    
                    <div className="grid grid-cols-2 gap-md">
                      <div>
                        <label className="font-label-md text-xs text-on-surface-variant block mb-xs">Date</label>
                        <input 
                          type="date"
                          className="w-full border border-outline-variant p-sm rounded-lg text-xs outline-none bg-surface"
                          value={editingEventDate}
                          onChange={(e) => setEditingEventDate(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="font-label-md text-xs text-on-surface-variant block mb-xs">Time</label>
                        <select
                          className="w-full border border-outline-variant p-sm rounded-lg text-xs outline-none bg-surface"
                          value={editingEventTime}
                          onChange={(e) => setEditingEventTime(e.target.value)}
                        >
                          <option>09:00 AM</option>
                          <option>10:00 AM</option>
                          <option>11:00 AM</option>
                          <option>12:00 PM</option>
                          <option>01:00 PM</option>
                          <option>02:00 PM</option>
                          <option>03:00 PM</option>
                          <option>04:00 PM</option>
                          <option>05:00 PM</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-md">
                      <div>
                        <label className="font-label-md text-xs text-on-surface-variant block mb-xs">Matter ID</label>
                        <select 
                          className="w-full border border-outline-variant p-sm rounded-lg text-xs outline-none bg-surface"
                          value={editingEventMatterId}
                          onChange={(e) => setEditingEventMatterId(e.target.value)}
                        >
                          <option value="">No Case (Internal Meeting)</option>
                          {allMatterIds.map((mid) => (
                            <option key={mid} value={mid}>{mid}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="font-label-md text-xs text-on-surface-variant block mb-xs">Primary Associate</label>
                        <select 
                          className="w-full border border-outline-variant p-sm rounded-lg text-xs outline-none bg-surface"
                          value={editingEventAssociate}
                          onChange={(e) => setEditingEventAssociate(e.target.value)}
                        >
                          <option value="No Primary Associate">No Primary Associate</option>
                          {allAssociateNames.map((name) => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Additional Associates Checkboxes */}
                    <div>
                      <label className="font-label-md text-xs text-on-surface-variant block mb-xs font-bold">Additional Associates</label>
                      <div className="border border-outline-variant rounded-lg p-xs bg-surface max-h-28 overflow-y-auto custom-scrollbar">
                        {associates.map((assoc) => {
                          const isPrimary = assoc.name === editingEventAssociate;
                          if (isPrimary) return null;
                          return (
                            <label key={assoc.id} className="flex items-center gap-xs p-base hover:bg-surface-container-low rounded cursor-pointer transition-colors text-xs">
                              <input 
                                type="checkbox"
                                className="rounded border-outline-variant text-primary focus:ring-primary w-3.5 h-3.5"
                                checked={editingEventAdditionalAssociates.includes(assoc.id)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setEditingEventAdditionalAssociates(prev => [...prev, assoc.id]);
                                  } else {
                                    setEditingEventAdditionalAssociates(prev => prev.filter(id => id !== assoc.id));
                                  }
                                }}
                              />
                              <span>{assoc.name} ({assoc.role})</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Additional Clients Checkboxes */}
                    <div>
                      <label className="font-label-md text-xs text-on-surface-variant block mb-xs font-bold">Additional Clients</label>
                      <div className="border border-outline-variant rounded-lg p-xs bg-surface max-h-28 overflow-y-auto custom-scrollbar">
                        {clients.map((client) => (
                          <label key={client.id} className="flex items-center gap-xs p-base hover:bg-surface-container-low rounded cursor-pointer transition-colors text-xs">
                            <input 
                              type="checkbox"
                              className="rounded border-outline-variant text-primary focus:ring-primary w-3.5 h-3.5"
                              checked={editingEventAdditionalClients.includes(client.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setEditingEventAdditionalClients(prev => [...prev, client.id]);
                                } else {
                                  setEditingEventAdditionalClients(prev => prev.filter(id => id !== client.id));
                                }
                              }}
                            />
                            <span>{client.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Additional External Emails */}
                    <div>
                      <label className="font-label-md text-xs text-on-surface-variant block mb-xs font-bold">Additional External Emails</label>
                      <input 
                        type="text"
                        className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-xs bg-surface"
                        placeholder="e.g. counsel@opposing.com, advisor@consulting.com"
                        value={editingEventAdditionalEmails}
                        onChange={(e) => setEditingEventAdditionalEmails(e.target.value)}
                      />
                    </div>

                    <div>
                      <label className="font-label-md text-xs text-on-surface-variant block mb-xs">Event Type</label>
                      <div className="flex gap-sm">
                        {[
                          { type: "discovery", label: "Discovery" },
                          { type: "court", label: "Court" },
                          { type: "consult", label: "Consult" },
                          { type: "meeting", label: "Meeting" }
                        ].map((item) => (
                          <button
                            key={item.type}
                            type="button"
                            className={`px-sm py-xs border rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                              editingEventType === item.type 
                                ? "bg-primary text-on-primary border-primary shadow" 
                                : "bg-surface text-secondary border-outline-variant hover:bg-surface-container-low"
                            }`}
                            onClick={() => setEditingEventType(item.type as any)}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Send Email Toggle */}
                    <div className="p-xs bg-primary-container/20 border border-primary/10 rounded-lg flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="font-label-md text-xs font-bold text-primary flex items-center gap-xs">
                          <span className="material-symbols-outlined text-xs">mail</span> Send Email invitation
                        </span>
                        <span className="text-[10px] text-on-surface-variant">Notify attendees of updates</span>
                      </div>
                      <input 
                        type="checkbox"
                        className="rounded border-outline-variant text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                        checked={editingEventSendEmails}
                        onChange={(e) => setEditingEventSendEmails(e.target.checked)}
                      />
                    </div>

                    {/* Email Reminders Checkboxes */}
                    <div>
                      <label className="font-label-md text-xs text-on-surface-variant block mb-xs font-bold">Email Reminders</label>
                      <div className="flex flex-col gap-xs p-xs border border-outline-variant rounded-lg bg-surface">
                        {[
                          { value: 120, label: "2 hours before" },
                          { value: 1440, label: "1 day before" },
                          { value: 10080, label: "1 week before" },
                        ].map((rem) => (
                          <label key={rem.value} className="flex items-center gap-xs cursor-pointer text-xs p-base hover:bg-surface-container-low rounded">
                            <input 
                              type="checkbox"
                              className="rounded border-outline-variant text-primary focus:ring-primary w-3.5 h-3.5 cursor-pointer"
                              checked={editingEventReminders.includes(rem.value)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setEditingEventReminders(prev => [...prev, rem.value]);
                                } else {
                                  setEditingEventReminders(prev => prev.filter(v => v !== rem.value));
                                }
                              }}
                            />
                            <span>{rem.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="font-label-md text-xs text-on-surface-variant block mb-xs">Location</label>
                      <input 
                        type="text"
                        className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-xs bg-surface"
                        placeholder="e.g. Courtroom 3B, Zoom Video Link"
                        value={editingEventLocation}
                        onChange={(e) => setEditingEventLocation(e.target.value)}
                      />
                    </div>

                    <div>
                      <label className="font-label-md text-xs text-on-surface-variant block mb-xs">Description</label>
                      <textarea 
                        className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-xs bg-surface h-20 resize-none"
                        placeholder="Provide background context..."
                        value={editingEventDescription}
                        onChange={(e) => setEditingEventDescription(e.target.value)}
                      />
                    </div>
                  </div>
                ) : (
                  /* VIEW MODE DETAILS */
                  <div className="space-y-md">
                    <div>
                      <span className="text-[9px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full inline-block mb-xs bg-primary/10 text-primary border border-primary/20">
                        {selectedDetailedEvent.type}
                      </span>
                      <h3 className="font-headline-lg text-md font-bold text-primary leading-tight">
                        {selectedDetailedEvent.title}
                      </h3>
                    </div>

                    <div className="pt-xs border-t border-outline-variant/30 space-y-xs">
                      <div className="flex items-center gap-sm">
                        <span className="material-symbols-outlined text-secondary text-sm">calendar_month</span>
                        <div>
                          <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider">Date</span>
                          <span className="font-body-sm text-xs font-semibold text-primary">{selectedDetailedEvent.date}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-sm">
                        <span className="material-symbols-outlined text-secondary text-sm">schedule</span>
                        <div>
                          <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider">Time</span>
                          <span className="font-body-sm text-xs font-semibold text-primary">{selectedDetailedEvent.time || "All Day"}</span>
                        </div>
                      </div>

                      {selectedDetailedEvent.location && (
                        <div className="flex items-center gap-sm">
                          <span className="material-symbols-outlined text-secondary text-sm">pin_drop</span>
                          <div>
                            <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider">Location</span>
                            <span className="font-body-sm text-xs font-semibold text-primary">{selectedDetailedEvent.location}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-sm pt-xs border-t border-outline-variant/30">
                      <div className="flex items-start gap-sm">
                        <span className="material-symbols-outlined text-secondary text-sm">work</span>
                        <div>
                          <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider">Matter</span>
                          <span className="font-body-sm text-[10px] font-bold bg-primary-container text-on-primary-container px-2 py-0.5 rounded-full inline-block mt-0.5">
                            {selectedDetailedEvent.matterId ? `Case #${selectedDetailedEvent.matterId}` : "Internal Meeting"}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-start gap-sm">
                        <span className="material-symbols-outlined text-secondary text-sm">person</span>
                        <div>
                          <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider">Assigned Associate</span>
                          <span className="font-body-sm text-xs font-semibold text-primary block mt-0.5">{selectedDetailedEvent.associate || "Unassigned"}</span>
                        </div>
                      </div>
                    </div>

                    {/* Additional Associates List */}
                    {selectedDetailedEvent.additionalAssociates && getAssociateNamesFromIds(selectedDetailedEvent.additionalAssociates).length > 0 && (
                      <div className="pt-xs border-t border-outline-variant/30">
                        <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider mb-xs">Additional Associates</span>
                        <div className="flex flex-wrap gap-xs">
                          {getAssociateNamesFromIds(selectedDetailedEvent.additionalAssociates).map((name) => (
                            <span key={name} className="bg-secondary/10 text-secondary border border-secondary/20 px-sm py-0.5 rounded-full text-[10px] font-bold">
                              {name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Additional Clients List */}
                    {selectedDetailedEvent.additionalClients && getClientNamesFromIds(selectedDetailedEvent.additionalClients).length > 0 && (
                      <div className="pt-xs border-t border-outline-variant/30">
                        <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider mb-xs">Additional Clients</span>
                        <div className="flex flex-wrap gap-xs">
                          {getClientNamesFromIds(selectedDetailedEvent.additionalClients).map((name) => (
                            <span key={name} className="bg-tertiary-fixed/30 text-on-tertiary-fixed-variant border border-tertiary/20 px-sm py-0.5 rounded-full text-[10px] font-bold">
                              {name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Additional External Emails List */}
                    {selectedDetailedEvent.additionalEmails && selectedDetailedEvent.additionalEmails.split(",").map((s: string) => s.trim()).filter(Boolean).length > 0 && (
                      <div className="pt-xs border-t border-outline-variant/30">
                        <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider mb-xs">External Invitees</span>
                        <div className="flex flex-wrap gap-xs">
                          {selectedDetailedEvent.additionalEmails.split(",").map((email: string) => email.trim()).filter(Boolean).map((email: string) => (
                            <span key={email} className="bg-primary/5 text-primary border border-primary/20 px-sm py-0.5 rounded-full text-[10px] font-bold">
                              {email}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {selectedDetailedEvent.description && (
                      <div className="pt-xs border-t border-outline-variant/30">
                        <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider mb-xs">Description</span>
                        <p className="text-xs text-primary leading-relaxed bg-surface-container-low p-sm rounded-lg border border-outline-variant/40 whitespace-pre-wrap font-medium">
                          {selectedDetailedEvent.description}
                        </p>
                      </div>
                    )}

                    {/* Reminders Section */}
                    {selectedDetailedEvent.reminders && selectedDetailedEvent.reminders.length > 0 && (
                      <div className="pt-xs border-t border-outline-variant/30">
                        <span className="font-label-md text-[9px] text-on-surface-variant block uppercase tracking-wider mb-xs flex items-center gap-xs">
                          <span className="material-symbols-outlined text-[10px] text-primary">notifications_active</span> Tiered Reminders
                        </span>
                        <div className="flex gap-xs flex-wrap mt-1">
                          {selectedDetailedEvent.reminders.map((r: any) => {
                            let text = `${r.triggerMinutesBefore} mins`;
                            if (r.triggerMinutesBefore === 10080) text = "1 week before";
                            else if (r.triggerMinutesBefore === 1440) text = "1 day before";
                            else if (r.triggerMinutesBefore === 120) text = "2 hours before";
                            return (
                              <span key={r.id} className="bg-surface border border-outline-variant/50 px-sm py-0.5 rounded-full text-[9px] font-bold text-primary flex items-center gap-xs">
                                <span className="w-1 h-1 rounded-full bg-primary animate-pulse"></span>
                                {text} ({r.channel})
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Drawer Footer */}
              <div className="border-t border-outline-variant pt-sm flex justify-between items-center bg-surface-container-lowest">
                {isEditingEvent ? (
                  <>
                    <button 
                      className="font-label-md text-xs text-secondary hover:underline py-1 cursor-pointer border-none bg-transparent"
                      onClick={cancelEditingEvent}
                    >
                      Cancel
                    </button>
                    <button 
                      className="bg-primary text-on-primary font-label-md text-xs px-md py-1.5 rounded-lg hover:opacity-95 shadow-sm transition-opacity cursor-pointer border-none"
                      onClick={handleUpdateEvent}
                    >
                      Save Changes
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="bg-error/10 hover:bg-error/20 text-error font-label-md text-xs px-sm py-1.5 rounded-lg border border-error/20 flex items-center gap-xs transition-colors cursor-pointer"
                      onClick={async () => {
                        if (confirm("Are you sure you want to permanently delete this event?")) {
                          try {
                            await deleteEvent(selectedDetailedEvent.id);
                            setShowDetailedModal(false);
                            showToast("Event removed successfully", "delete", "warning");
                          } catch (err) {
                            showToast("Failed to delete event", "error", "error");
                          }
                        }
                      }}
                    >
                      <span className="material-symbols-outlined text-xs">delete</span> Delete
                    </button>
                    
                    {/* Google Calendar Sync Indicator */}
                    <div className="flex items-center gap-xs text-[10px] text-secondary">
                      <span className={`material-symbols-outlined text-xs ${selectedDetailedEvent.googleEventId ? 'text-primary' : 'text-secondary opacity-50'}`}>
                        {selectedDetailedEvent.googleEventId ? 'sync' : 'sync_disabled'}
                      </span>
                      <span className="font-semibold">
                        {selectedDetailedEvent.googleEventId ? 'Google Synced' : 'Local Only'}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            /* Filters Sidebar Content */
            <>
              {role !== "ASSOCIATE" && (
                <>
                  <div>
                    <h4 className="font-label-md text-xs text-on-surface-variant mb-sm uppercase tracking-widest">Calendar View</h4>
                    <div className="space-y-sm">
                      <label className="flex items-center justify-between cursor-pointer group">
                        <span className="font-body-md text-xs text-primary font-bold">Global Firm View</span>
                        <div className="relative inline-flex items-center">
                          <input 
                            type="checkbox"
                            className="sr-only peer"
                            checked={globalFirmView}
                            onChange={(e) => {
                              setGlobalFirmView(e.target.checked);
                              showToast(
                                e.target.checked ? "Global view active" : "Personal view active (Me only)", 
                                "visibility", 
                                "info"
                              );
                            }}
                          />
                          <div className="w-11 h-6 bg-outline-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                        </div>
                      </label>
                    </div>
                  </div>
                  
                  <div>
                    <h4 className="font-label-md text-xs text-on-surface-variant mb-sm uppercase tracking-widest font-bold">Individual Associates</h4>
                    <div className="space-y-xs max-h-48 overflow-y-auto pr-xs custom-scrollbar">
                      {allAssociateNames.map((name, idx) => {
                        const colors = ["bg-primary", "bg-secondary", "bg-tertiary-fixed-dim", "bg-error", "bg-on-secondary-container"];
                        const color = colors[idx % colors.length];
                        return (
                          <label key={name} className="flex items-center gap-xs p-base hover:bg-surface-container-low rounded cursor-pointer transition-colors">
                            <input 
                              type="checkbox"
                              className="rounded border-outline-variant text-primary focus:ring-primary w-3.5 h-3.5"
                              checked={selectedAssociates.includes(name)}
                              onChange={() => handleAssociateToggle(name)}
                            />
                            <div className="flex items-center gap-xs">
                              <div className={`w-1.5 h-1.5 rounded-full ${color}`}></div>
                              <span className="font-body-sm text-xs">{name}</span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              <div>
                <h4 className="font-label-md text-xs text-on-surface-variant mb-sm uppercase tracking-widest">Filter by Matter ID</h4>
                <div className="relative">
                  <input 
                    type="text" 
                    className="w-full px-sm py-xs bg-surface border border-outline-variant rounded focus:ring-1 focus:ring-primary focus:outline-none font-body-sm text-xs" 
                    placeholder="e.g., 4201, 118"
                    value={matterFilter}
                    onChange={(e) => setMatterFilter(e.target.value)}
                  />
                  <span className="material-symbols-outlined absolute right-sm top-1/2 -translate-y-1/2 text-on-surface-variant text-sm">filter_alt</span>
                </div>
              </div>

              <div className="p-sm bg-surface border border-outline-variant/60 rounded-xl flex flex-col gap-xs">
                <div className="flex items-center gap-sm">
                  <span className={`material-symbols-outlined text-sm ${googleConnected ? 'text-primary' : 'text-error animate-pulse'}`}>
                    {googleConnected ? 'sync' : 'sync_disabled'}
                  </span>
                  <span className="font-label-md text-xs uppercase tracking-wider text-on-surface-variant font-bold">
                    Google Sync Status
                  </span>
                </div>
                <p className="text-[10px] text-on-surface-variant leading-normal">
                  {googleConnected 
                    ? "LEXDOCX is synced with Google Calendar. Changes synchronize bidirectionally in real-time." 
                    : "Calendar is running locally. Connect a Google account in Settings to activate real-time synchronization."}
                </p>
                {googleConnected && (
                  <button 
                    className="mt-xs text-[10px] text-primary font-bold hover:underline self-start border-none bg-transparent cursor-pointer p-0 flex items-center gap-xs"
                    onClick={handleManualSync}
                    disabled={syncing}
                  >
                    <span className={`material-symbols-outlined text-xs ${syncing ? 'animate-spin' : ''}`}>
                      sync
                    </span>
                    {syncing ? "Syncing..." : "Sync Now"}
                  </button>
                )}
                {!googleConnected && (
                  <button 
                    className="text-[10px] text-primary font-bold hover:underline self-start border-none bg-transparent cursor-pointer p-0"
                    onClick={() => router.push("/inbox")}
                  >
                    Go to Connections →
                  </button>
                )}
              </div>

              <div className="mt-auto p-sm bg-gradient-to-br from-primary-container to-secondary-container rounded-xl border border-primary/20 shrink-0 shadow-sm relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('/noise.png')] opacity-10 mix-blend-overlay"></div>
                <p className="font-label-md text-[10px] text-on-primary-container mb-xs font-bold relative z-10">QUICK ACTION</p>
                <button 
                  className="w-full bg-gradient-to-r from-primary to-secondary text-white py-xs rounded-lg font-label-md text-xs hover:scale-[1.02] hover:shadow-lg hover:shadow-primary/30 transition-all duration-300 flex items-center justify-center gap-xs shadow-md relative z-10"
                  onClick={() => {
                    setNewEventDate(`${year}-${(month + 1).toString().padStart(2, '0')}-${currentDate.getDate().toString().padStart(2, '0')}`);
                    setShowNewEventModal(true);
                  }}
                >
                  <span className="material-symbols-outlined text-sm">add</span> New Court Event
                </button>
              </div>
            </>
          )}
        </aside>
      </main>

      {/* ASYNCHRONOUS FEEDBACK OVERLAY */}
      <div 
        className={`fixed bottom-8 right-8 z-[100] transform transition-all duration-500 ease-out ${showInvite ? 'translate-y-0 opacity-100' : 'translate-y-24 opacity-0 pointer-events-none'}`}
      >
        <div className="bg-primary-container text-on-primary-container p-md rounded-xl shadow-2xl flex items-center gap-md border border-on-primary-container/20">
          <div className="bg-primary p-xs rounded-full flex items-center justify-center">
            <span className="material-symbols-outlined text-white" style={{ fontVariationSettings: "'FILL' 1" }}>send</span>
          </div>
          <div>
            <h5 className="font-body-md text-body-md font-bold">Event Synchronized</h5>
            <p className="font-body-sm text-body-sm opacity-80">Asynchronous .ics Invite Sent to Admin, Associate, and Client.</p>
          </div>
          <button className="ml-sm hover:bg-on-primary-container/10 p-base rounded" onClick={() => setShowInvite(false)}>
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
      </div>

      <SearchOverlay isOpen={showSearch} onClose={() => setShowSearch(false)} />

      {/* Date Option Selector Modal */}
      {showDateOptionsModal && selectedDateForOptions && (
        <Modal 
          isOpen={showDateOptionsModal} 
          onClose={() => setShowDateOptionsModal(false)} 
          title="Date Actions" 
          icon="event"
        >
          <div className="space-y-md">
            <div>
              <p className="font-label-md text-xs text-on-surface-variant uppercase tracking-wider mb-xs font-bold">
                Selected Date: {selectedDateForOptions}
              </p>
              <h4 className="font-headline-sm text-sm font-bold text-primary mb-sm">
                Existing Events on this Date
              </h4>
              
              {(() => {
                const dateEvents = events.filter(e => e.date === selectedDateForOptions);
                if (dateEvents.length === 0) {
                  return (
                    <div className="p-md rounded-lg border border-dashed border-outline-variant bg-surface-container-low text-center">
                      <p className="text-xs text-on-surface-variant italic">No events scheduled for this date.</p>
                    </div>
                  );
                }
                return (
                  <div className="space-y-xs max-h-48 overflow-y-auto pr-xs custom-scrollbar">
                    {dateEvents.map(evt => (
                      <div 
                        key={evt.id}
                        onClick={() => {
                          setSelectedDetailedEvent(evt);
                          setShowDetailedModal(true);
                          setShowDateOptionsModal(false);
                        }}
                        className={`p-sm rounded-lg border flex justify-between items-center cursor-pointer hover:scale-[1.01] hover:shadow-sm transition-all duration-300 ${getTypeStyles(evt.type)}`}
                      >
                        <div className="flex items-center gap-xs overflow-hidden">
                          <span className="font-bold text-[10px] shrink-0">{evt.time || "ALL DAY"}</span>
                          <span className="text-xs font-bold text-primary overflow-hidden text-ellipsis whitespace-nowrap">{evt.title}</span>
                        </div>
                        <span className="text-[10px] font-bold opacity-75 shrink-0 ml-xs">{evt.associate}</span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            <div className="border-t border-outline-variant pt-md flex flex-col gap-sm">
              <button
                onClick={() => {
                  setNewEventDate(selectedDateForOptions);
                  setShowNewEventModal(true);
                  setShowDateOptionsModal(false);
                }}
                className="w-full bg-gradient-to-r from-primary to-secondary text-white py-sm rounded-lg font-label-md hover:opacity-90 flex items-center justify-center gap-xs shadow-md transition-all"
              >
                <span className="material-symbols-outlined text-sm">add_circle</span> Create New Event
              </button>
              
              <button
                onClick={() => setShowDateOptionsModal(false)}
                className="w-full border border-outline-variant text-secondary py-sm rounded-lg font-label-md hover:bg-surface-container-low flex items-center justify-center gap-xs transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Create New Court Event Modal */}
      <Modal isOpen={showNewEventModal} onClose={() => setShowNewEventModal(false)} title="Create Court Event" icon="calendar_today">
        <div className="space-y-md">
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Event Title</label>
            <input 
              type="text"
              className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-body-sm bg-surface"
              placeholder="e.g., Final Trial Hearing, Escrow Audit"
              value={newEventTitle}
              onChange={(e) => setNewEventTitle(e.target.value)}
            />
          </div>
          
          <div className="grid grid-cols-2 gap-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Date</label>
              <input 
                type="date"
                className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface"
                value={newEventDate}
                onChange={(e) => setNewEventDate(e.target.value)}
              />
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Time</label>
              <select
                className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface"
                value={newEventTime}
                onChange={(e) => setNewEventTime(e.target.value)}
              >
                <option>09:00 AM</option>
                <option>10:00 AM</option>
                <option>11:00 AM</option>
                <option>12:00 PM</option>
                <option>01:00 PM</option>
                <option>02:00 PM</option>
                <option>03:00 PM</option>
                <option>04:00 PM</option>
                <option>05:00 PM</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Matter ID</label>
              <select 
                className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface"
                value={newEventMatterId}
                onChange={(e) => setNewEventMatterId(e.target.value)}
              >
                {allMatterIds.map((mid) => (
                  <option key={mid} value={mid}>{mid}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Primary Associate</label>
              <select 
                className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface"
                value={newEventAssociate}
                onChange={(e) => setNewEventAssociate(e.target.value)}
              >
                <option value="No Primary Associate">No Primary Associate</option>
                {allAssociateNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Additional Associates Checkboxes */}
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Additional Associates</label>
            <div className="border border-outline-variant rounded-lg p-sm bg-surface max-h-32 overflow-y-auto custom-scrollbar">
              {associates.map((assoc) => {
                const isPrimary = assoc.name === newEventAssociate;
                if (isPrimary) return null;
                return (
                  <label key={assoc.id} className="flex items-center gap-sm p-xs hover:bg-surface-container-low rounded cursor-pointer transition-colors text-body-sm">
                    <input 
                      type="checkbox"
                      className="rounded border-outline-variant text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                      checked={newEventAdditionalAssociates.includes(assoc.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setNewEventAdditionalAssociates(prev => [...prev, assoc.id]);
                        } else {
                          setNewEventAdditionalAssociates(prev => prev.filter(id => id !== assoc.id));
                        }
                      }}
                    />
                    <span>{assoc.name} ({assoc.role})</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Additional Clients Checkboxes */}
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Additional Clients</label>
            <div className="border border-outline-variant rounded-lg p-sm bg-surface max-h-32 overflow-y-auto custom-scrollbar">
              {clients.map((client) => (
                <label key={client.id} className="flex items-center gap-sm p-xs hover:bg-surface-container-low rounded cursor-pointer transition-colors text-body-sm">
                  <input 
                    type="checkbox"
                    className="rounded border-outline-variant text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                    checked={newEventAdditionalClients.includes(client.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setNewEventAdditionalClients(prev => [...prev, client.id]);
                      } else {
                        setNewEventAdditionalClients(prev => prev.filter(id => id !== client.id));
                      }
                    }}
                  />
                  <span>{client.name}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Additional External Emails */}
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Additional External Emails</label>
            <input 
              type="text"
              className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-body-sm bg-surface"
              placeholder="e.g. counsel@opposing.com, advisor@consulting.com"
              value={newEventAdditionalEmails}
              onChange={(e) => setNewEventAdditionalEmails(e.target.value)}
            />
          </div>

          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Event Type</label>
            <div className="flex gap-sm">
              {[
                { type: "discovery", label: "Discovery" },
                { type: "court", label: "Court" },
                { type: "consult", label: "Consult" },
                { type: "meeting", label: "Meeting" }
              ].map((item) => (
                <button
                  key={item.type}
                  type="button"
                  className={`px-sm py-xs border rounded-lg text-xs font-bold transition-all ${
                    newEventType === item.type 
                      ? "bg-primary text-on-primary border-primary shadow" 
                      : "bg-surface text-secondary border-outline-variant hover:bg-surface-container-low"
                  }`}
                  onClick={() => setNewEventType(item.type as any)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Send Email Invitation Toggle */}
          <div className="p-sm bg-primary-container/20 border border-primary/10 rounded-lg flex items-center justify-between">
            <div className="flex flex-col">
              <span className="font-label-md text-body-sm font-bold text-primary flex items-center gap-xs">
                <span className="material-symbols-outlined text-sm">mail</span> Send Email Invitation
              </span>
              <span className="text-xs text-on-surface-variant">Send invitation email with .ics attachment</span>
            </div>
            <input 
              type="checkbox"
              className="rounded border-outline-variant text-primary focus:ring-primary w-4 h-4 cursor-pointer"
              checked={newEventSendEmails}
              onChange={(e) => setNewEventSendEmails(e.target.checked)}
            />
          </div>

          {/* Email Reminders Checkboxes */}
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Email Reminders</label>
            <div className="flex flex-col gap-xs p-sm border border-outline-variant rounded-lg bg-surface">
              {[
                { value: 120, label: "2 hours before" },
                { value: 1440, label: "1 day before" },
                { value: 10080, label: "1 week before" },
              ].map((rem) => (
                <label key={rem.value} className="flex items-center gap-sm cursor-pointer text-body-sm p-xs hover:bg-surface-container-low rounded">
                  <input 
                    type="checkbox"
                    className="rounded border-outline-variant text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                    checked={newEventReminders.includes(rem.value)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setNewEventReminders(prev => [...prev, rem.value]);
                      } else {
                        setNewEventReminders(prev => prev.filter(v => v !== rem.value));
                      }
                    }}
                  />
                  <span>{rem.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Location</label>
            <input 
              type="text"
              className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-body-sm bg-surface"
              placeholder="e.g. Courtroom 3B, Zoom Video link, etc."
              value={newEventLocation}
              onChange={(e) => setNewEventLocation(e.target.value)}
            />
          </div>

          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Description</label>
            <textarea 
              className="w-full border border-outline-variant p-sm rounded-lg focus:ring-2 focus:ring-primary/20 outline-none text-body-sm bg-surface h-20 resize-none"
              placeholder="Provide background context and event objectives..."
              value={newEventDescription}
              onChange={(e) => setNewEventDescription(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-sm pt-sm">
            <button className="text-secondary font-label-md hover:underline px-md py-xs" onClick={() => setShowNewEventModal(false)}>Cancel</button>
            <button
              className="bg-primary text-on-primary px-lg py-xs rounded-lg font-label-md hover:opacity-90 transition-opacity shadow-sm"
              onClick={handleCreateEvent}
            >
              Create Event
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
