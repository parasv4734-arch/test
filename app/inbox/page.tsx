"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useToast } from "@/components/Toast";
import Modal from "@/components/Modal";
import HeaderStopwatch from "@/components/HeaderStopwatch";
import { useCases } from "@/lib/hooks/useDatabase";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationMenu from "@/components/NotificationMenu";
import SearchOverlay from "@/components/SearchOverlay";
import { useUIStore } from "@/lib/store/uiStore";
import { useNotificationStore } from "@/lib/store/notificationStore";

interface Email {
  id: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  direction: "Sent" | "Received";
  status: "Draft" | "Sent" | "Scheduled" | "Delivered" | "Failed";
  isRead: boolean;
  isArchived: boolean;
  isStarred: boolean;
  attachmentPath: string | null;
  errorMessage: string | null;
  sentAt: string;
  scheduledFor: string | null;
  caseId: string | null;
  case?: {
    id: string;
    name: string;
    caseNumber: string;
  } | null;
  gmailMessageId: string | null;
  threadId: string | null;
}

interface EmailSettings {
  signature: string;
  defaultFooter: string;
  autoReplyEnabled: boolean;
  autoReplySubject: string;
  autoReplyBody: string;
  gmailConnected: boolean;
  gmailEmail: string;
  gmailMethod: "OAuth" | "AppPassword";
  gmailAppPassword: string;
}

export default function InboxPage() {
  const { showToast } = useToast();
  const { cases } = useCases();

  // Navigation / Filter States
  const [activeFolder, setActiveFolder] = useState<"inbox" | "sent" | "drafts" | "scheduled" | "archive" | "starred">("inbox");
  const [searchQuery, setSearchQuery] = useState("");
  const [caseFilterId, setCaseFilterId] = useState("");

  // Data States
  const [emails, setEmails] = useState<Email[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null);
  const [settings, setSettings] = useState<EmailSettings>({
    signature: "",
    defaultFooter: "",
    autoReplyEnabled: false,
    autoReplySubject: "",
    autoReplyBody: "",
    gmailConnected: false,
    gmailEmail: "",
    gmailMethod: "OAuth",
    gmailAppPassword: "",
  });
  const [folderCounts, setFolderCounts] = useState({
    inbox: 0,
    drafts: 0,
    scheduled: 0,
    starred: 0,
  });

  // UI States
  const [loading, setLoading] = useState(true);
  const [showCompose, setShowCompose] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);
  const [showSearch, setShowSearch] = useState(false);

  // Composer Form States
  const [composeTo, setComposeTo] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeCaseId, setComposeCaseId] = useState("");
  const [isScheduled, setIsScheduled] = useState(false);
  const [composeScheduleDate, setComposeScheduleDate] = useState("");
  const [activeTemplate, setActiveTemplate] = useState("");
  const [composeSignature, setComposeSignature] = useState("");
  const [composeDisclaimer, setComposeDisclaimer] = useState("");

  // Settings Form States
  const [settingsSig, setSettingsSig] = useState("");
  const [settingsFooter, setSettingsFooter] = useState("");
  const [settingsAutoEnabled, setSettingsAutoEnabled] = useState(false);
  const [settingsAutoSubject, setSettingsAutoSubject] = useState("");
  const [settingsAutoBody, setSettingsAutoBody] = useState("");
  const [settingsGmailConnected, setSettingsGmailConnected] = useState(false);
  const [settingsGmailEmail, setSettingsGmailEmail] = useState("");
  const [settingsGmailMethod, setSettingsGmailMethod] = useState<"OAuth" | "AppPassword">("OAuth");
  const [settingsGmailAppPassword, setSettingsGmailAppPassword] = useState("");
  const [settingsSpamFilterEnabled, setSettingsSpamFilterEnabled] = useState(false);
  const [settingsSpamFilterKeywords, setSettingsSpamFilterKeywords] = useState("");

  // Thread Conversation View States
  const [threadEmails, setThreadEmails] = useState<Email[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [expandedEmails, setExpandedEmails] = useState<Record<string, boolean>>({});
  const [replyThreadId, setReplyThreadId] = useState<string | null>(null);
  const [replyParentMessageId, setReplyParentMessageId] = useState<string | null>(null);

  // Quick Reply States
  const [quickReplyBody, setQuickReplyBody] = useState("");
  const [isQuickReplying, setIsQuickReplying] = useState(false);
  const [quickReplySignatureEnabled, setQuickReplySignatureEnabled] = useState(true);
  const [quickReplyDisclaimerEnabled, setQuickReplyDisclaimerEnabled] = useState(true);
  const [isQuickReplyExpanded, setIsQuickReplyExpanded] = useState(false);

  // Gmail UI Integration States
  const [showGoogleOAuth, setShowGoogleOAuth] = useState(false);
  const [isSyncingGmail, setIsSyncingGmail] = useState(false);
  const [activeCategory, setActiveCategory] = useState<"all" | "matters" | "invoices" | "firm">("all");

  // Layout collapse states
  const [foldersCollapsed, setFoldersCollapsed] = useState(false);
  const { sidebarCollapsed, toggleSidebar, initialize: initializeUI, initialized: uiInitialized, inboxColumnSize, setInboxColumnSize } = useUIStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    initializeUI();
    setMounted(true);
  }, [initializeUI]);

  const isCollapsed = mounted && uiInitialized ? sidebarCollapsed : false;

  // Simulation Form States
  const [simFrom, setSimFrom] = useState("billing@lexingtoncap.com");
  const [simSubject, setSimSubject] = useState("Status check regarding Document Production");
  const [simBody, setSimBody] = useState("Hi Marcus, we wanted to verify if you have received the document production draft we sent yesterday. Let us know when we can expect a review.\n\nThanks!");
  const [simCaseId, setSimCaseId] = useState("");

  // Helper functions for Thread View
  const getAvatarColor = (emailAddress: string) => {
    if (!emailAddress) return "bg-slate-100 text-slate-700 border-slate-200";
    const hash = emailAddress.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const colors = [
      "bg-red-100 text-red-700 border-red-200",
      "bg-blue-100 text-blue-700 border-blue-200",
      "bg-green-100 text-green-700 border-green-200",
      "bg-amber-100 text-amber-700 border-amber-200",
      "bg-purple-100 text-purple-700 border-purple-200",
      "bg-pink-100 text-pink-700 border-pink-200",
      "bg-teal-100 text-teal-700 border-teal-200",
      "bg-indigo-100 text-indigo-700 border-indigo-200"
    ];
    return colors[hash % colors.length];
  };

  const getInitials = (nameOrEmail: string) => {
    if (!nameOrEmail) return "?";
    const cleanName = nameOrEmail.replace(/<.*>/, "").trim();
    const parts = cleanName.split(/\s+/);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0] ? parts[0].substring(0, 2).toUpperCase() : "?";
  };

  const toggleEmailExpand = (emailId: string) => {
    setExpandedEmails((prev) => ({ ...prev, [emailId]: !prev[emailId] }));
  };

  const handleLinkThreadToCase = async (targetCaseId: string) => {
    if (!selectedEmail || threadEmails.length === 0) return;
    try {
      const promises = threadEmails.map((email) =>
        fetch(`/api/emails/${email.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ caseId: targetCaseId || null }),
        })
      );
      
      await Promise.all(promises);
      
      showToast(targetCaseId ? "Entire thread associated with case" : "Thread case association removed", "link", "success");
      
      const matchingCase = cases.find(c => c.id === targetCaseId);
      const caseData = matchingCase ? { id: targetCaseId, name: matchingCase.name, caseNumber: matchingCase.caseNumber } : null;
      
      setEmails((prev) =>
        prev.map((item) => {
          const inThread = threadEmails.some(t => t.id === item.id);
          return inThread ? { ...item, caseId: targetCaseId, case: caseData } : item;
        })
      );
      
      setThreadEmails((prev) =>
        prev.map((item) => ({ ...item, caseId: targetCaseId, case: caseData }))
      );
      
      setSelectedEmail({ ...selectedEmail, caseId: targetCaseId, case: caseData });
    } catch (err) {
      console.error("Failed to link thread to case:", err);
      showToast("Failed to update case association for the thread", "error", "error");
    }
  };

  const handleSendQuickReply = async () => {
    if (!quickReplyBody.trim() || !selectedEmail) return;
    setIsQuickReplying(true);
    try {
      const emailStatus = "Sent";
      const lastEmail = threadEmails[threadEmails.length - 1] || selectedEmail;
      const replyTo = lastEmail.direction === "Sent" ? lastEmail.to : lastEmail.from;
      const replySubject = lastEmail.subject.startsWith("Re:") ? lastEmail.subject : `Re: ${lastEmail.subject}`;
      
      let finalBody = quickReplyBody;
      const activeSignature = quickReplySignatureEnabled ? (settings.signature || "") : "";
      const activeDisclaimer = quickReplyDisclaimerEnabled ? (settings.defaultFooter || "") : "";

      const res = await fetch("/api/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: replyTo,
          subject: replySubject,
          body: finalBody,
          status: emailStatus,
          caseId: lastEmail.caseId || null,
          signature: activeSignature,
          disclaimer: activeDisclaimer,
          threadId: lastEmail.threadId || null,
          parentMessageId: lastEmail.gmailMessageId || null,
        }),
      });

      if (res.ok) {
        const item = await res.json();
        if (item.status === "Failed") {
          showToast(`Email queued, but SMTP failed: ${item.errorMessage}`, "error", "error");
          useNotificationStore.getState().addNotification({
            title: "Quick Reply Failed",
            description: `Quick reply to ${replyTo} failed: ${item.errorMessage}`,
            type: "EMAIL",
            link: "/inbox"
          });
        } else {
          showToast("Reply sent successfully", "check_circle", "success");
          useNotificationStore.getState().addNotification({
            title: "Quick Reply Dispatched",
            description: `Quick reply to ${replyTo} dispatched successfully.`,
            type: "EMAIL",
            link: "/inbox"
          });
        }
        
        setQuickReplyBody("");
        setIsQuickReplyExpanded(false);

        fetchEmails();
        fetchFolderCounts();

        // Refresh thread emails
        let threadUrl = `/api/emails?`;
        if (lastEmail.threadId && lastEmail.threadId !== "null" && lastEmail.threadId !== "") {
          threadUrl += `threadId=${lastEmail.threadId}`;
        } else {
          threadUrl += `subject=${encodeURIComponent(lastEmail.subject)}`;
        }
        const threadRes = await fetch(threadUrl);
        if (threadRes.ok) {
          const threadData = await threadRes.json();
          setThreadEmails(threadData);
          
          const updatedExpanded = { ...expandedEmails };
          threadData.forEach((e: Email) => {
            updatedExpanded[e.id] = (e.id === threadData[threadData.length - 1].id || e.id === threadData[0].id);
          });
          setExpandedEmails(updatedExpanded);
        }
      } else {
        const errJson = await res.json();
        showToast(`Failed to send reply: ${errJson.error || "Unknown error"}`, "error", "error");
      }
    } catch (err) {
      console.error("Quick reply send error:", err);
      showToast("Failed to send quick reply", "error", "error");
    } finally {
      setIsQuickReplying(false);
    }
  };

  // Fetch emails list
  const fetchEmails = useCallback(async () => {
    try {
      setLoading(true);
      let url = `/api/emails?folder=${activeFolder}`;
      if (caseFilterId) {
        url += `&caseId=${caseFilterId}`;
      }
      if (searchQuery) {
        url += `&search=${encodeURIComponent(searchQuery)}`;
      }

      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setEmails(data);
        
        // If the currently selected email is still in the loaded list, update it.
        // Otherwise, clear the selection.
        if (selectedEmail) {
          const updated = data.find((e: Email) => e.id === selectedEmail.id);
          if (updated) setSelectedEmail(updated);
        }
      }
    } catch (err) {
      console.error("Failed to fetch emails:", err);
      showToast("Error loading emails", "error", "error");
    } finally {
      setLoading(false);
    }
  }, [activeFolder, caseFilterId, searchQuery, selectedEmail, showToast]);

  // Fetch email counts for folder badges
  const fetchFolderCounts = useCallback(async () => {
    try {
      // We'll fetch all folders' metadata or calculate from a quick fetch
      const resInbox = await fetch("/api/emails?folder=inbox");
      const resDrafts = await fetch("/api/emails?folder=drafts");
      const resSched = await fetch("/api/emails?folder=scheduled");
      const resStar = await fetch("/api/emails?folder=starred");

      if (resInbox.ok && resDrafts.ok && resSched.ok && resStar.ok) {
        const inboxData = await resInbox.json();
        const draftsData = await resDrafts.json();
        const schedData = await resSched.json();
        const starData = await resStar.json();

        setFolderCounts({
          inbox: inboxData.filter((e: Email) => !e.isRead).length,
          drafts: draftsData.length,
          scheduled: schedData.length,
          starred: starData.length,
        });
      }
    } catch (err) {
      console.error("Failed to fetch folder counts:", err);
    }
  }, []);

  // Fetch Settings
  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/emails/settings");
      if (res.ok) {
        const data = await res.json();
        setSettings(data);
        setSettingsSig(data.signature);
        setSettingsFooter(data.defaultFooter);
        setSettingsAutoEnabled(data.autoReplyEnabled);
        setSettingsAutoSubject(data.autoReplySubject);
        setSettingsAutoBody(data.autoReplyBody);
        setSettingsGmailConnected(data.gmailConnected);
        setSettingsGmailEmail(data.gmailEmail);
        setSettingsGmailMethod(data.gmailMethod || "OAuth");
        setSettingsGmailAppPassword(data.gmailAppPassword || "");
        setSettingsSpamFilterEnabled(data.spamFilterEnabled || false);
        setSettingsSpamFilterKeywords(data.spamFilterKeywords || "");
      }
    } catch (err) {
      console.error("Failed to fetch settings:", err);
    }
  }, []);

  // Load Initial Data
  useEffect(() => {
    fetchEmails();
    fetchFolderCounts();
    fetchSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFolder, caseFilterId, searchQuery]);

  // Periodic background Gmail pull/sync poller (runs every 30 seconds if connected)
  useEffect(() => {
    if (!settings.gmailConnected) return;

    const interval = setInterval(async () => {
      console.log("[Inbox Poller] Running background Gmail sync...");
      try {
        await fetch("/api/emails/gmail-sync", { method: "POST" });
        // Refresh local lists to reflect new emails
        fetchEmails();
        fetchFolderCounts();
      } catch (err) {
        console.error("[Inbox Poller] periodic sync failed:", err);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [settings.gmailConnected, fetchEmails, fetchFolderCounts]);

  // Initialize composer signature and disclaimer when Compose modal opens
  useEffect(() => {
    if (showCompose) {
      setComposeSignature(settings.signature);
      setComposeDisclaimer(settings.defaultFooter);
      setActiveTemplate(""); // Reset template selection on fresh compose
    }
  }, [showCompose, settings]);

  // Dynamic template replacement based on selected case and active template
  useEffect(() => {
    if (!activeTemplate) return;
    const matchingCase = cases.find(c => c.id === composeCaseId);
    const clientName = matchingCase?.client.name || "Client";
    const caseName = matchingCase?.name || "Matter Review";
    const caseNumber = matchingCase?.caseNumber || "N/A";

    let text = "";
    if (activeTemplate === "status_update") {
      text = `Dear ${clientName},\n\nI am writing to provide you with a brief update regarding your active matter, ${caseName} (${caseNumber}). We have successfully filed our preliminary motions and are currently waiting for the court to schedule the next hearing date.\n\nWe will keep you informed of any further developments.`;
    } else if (activeTemplate === "doc_request") {
      text = `Dear ${clientName},\n\nIn connection with your matter, ${caseName} (${caseNumber}), we require additional documents to prepare our filings. Please provide us with the following items at your earliest convenience:\n1. Copies of any signed agreements/contracts related to this dispute.\n2. Key communication logs or emails from the period of dispute.\n3. Supporting financial records or invoices.\n\nThank you for your prompt attention to this matter.`;
    } else if (activeTemplate === "retainer") {
      text = `Dear ${clientName},\n\nWe are pleased to represent you. Below is the link to our standard retainer agreement for the matter ${caseName} (${caseNumber}). Please review the terms, sign, and return the document along with the initial retainer fee.\n\nLet us know if you have any questions.`;
    } else if (activeTemplate === "invoice_followup") {
      text = `Dear ${clientName},\n\nThis is a friendly reminder that the invoice for services related to ${caseName} (${caseNumber}) remains unpaid. Please process this payment at your earliest convenience.\n\nIf you have already submitted payment, please disregard this message.`;
    }
    setComposeBody(text);
  }, [composeCaseId, activeTemplate, cases]);

  // Mark an email as read when selected
  const handleSelectEmail = async (email: Email) => {
    setSelectedEmail(email);
    setThreadLoading(true);
    let currentThreadEmails: Email[] = [email];
    
    try {
      let url = `/api/emails?`;
      if (email.threadId && email.threadId !== "null" && email.threadId !== "") {
        url += `threadId=${email.threadId}`;
      } else {
        url += `subject=${encodeURIComponent(email.subject)}`;
      }

      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        currentThreadEmails = data.length > 0 ? data : [email];
        setThreadEmails(currentThreadEmails);
        
        // Setup initial expand states: expand first and last, collapse middle if > 2 messages
        const initialExpanded: Record<string, boolean> = {};
        if (currentThreadEmails.length <= 2) {
          currentThreadEmails.forEach((e: Email) => {
            initialExpanded[e.id] = true;
          });
        } else {
          currentThreadEmails.forEach((e: Email, idx: number) => {
            initialExpanded[e.id] = (idx === 0 || idx === currentThreadEmails.length - 1);
          });
        }
        setExpandedEmails(initialExpanded);
      } else {
        setThreadEmails([email]);
        setExpandedEmails({ [email.id]: true });
      }
    } catch (err) {
      console.error("Failed to fetch thread emails:", err);
      setThreadEmails([email]);
      setExpandedEmails({ [email.id]: true });
    } finally {
      setThreadLoading(false);
    }

    if (!email.isRead && email.direction === "Received") {
      try {
        const res = await fetch(`/api/emails/${email.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isRead: true }),
        });
        if (res.ok) {
          // Update local states
          setEmails((prev) =>
            prev.map((e) => (e.id === email.id ? { ...e, isRead: true } : e))
          );
          setThreadEmails((prev) =>
            prev.map((e) => (e.id === email.id ? { ...e, isRead: true } : e))
          );
          setSelectedEmail({ ...email, isRead: true });
          fetchFolderCounts();
        }
      } catch (err) {
        console.error("Failed to mark email as read:", err);
      }
    }
  };

  // Star / Unstar
  const handleToggleStar = async (email: Email, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const nextVal = !email.isStarred;
      const res = await fetch(`/api/emails/${email.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isStarred: nextVal }),
      });
      if (res.ok) {
        setEmails((prev) =>
          prev.map((item) => (item.id === email.id ? { ...item, isStarred: nextVal } : item))
        );
        setThreadEmails((prev) =>
          prev.map((item) => (item.id === email.id ? { ...item, isStarred: nextVal } : item))
        );
        if (selectedEmail?.id === email.id) {
          setSelectedEmail({ ...selectedEmail, isStarred: nextVal });
        }
        showToast(nextVal ? "Email starred" : "Email unstarred", "grade", "success");
        fetchFolderCounts();
      }
    } catch (err) {
      console.error("Star toggle error:", err);
    }
  };

  // Archive / Unarchive
  const handleToggleArchive = async (email: Email) => {
    try {
      const nextVal = !email.isArchived;
      const res = await fetch(`/api/emails/${email.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: nextVal }),
      });
      if (res.ok) {
        showToast(nextVal ? "Email archived" : "Email moved back to Inbox", "archive", "success");
        setEmails((prev) => prev.filter((item) => item.id !== email.id));
        setThreadEmails((prev) =>
          prev.map((item) => (item.id === email.id ? { ...item, isArchived: nextVal } : item))
        );
        if (selectedEmail?.id === email.id) {
          setSelectedEmail({ ...selectedEmail, isArchived: nextVal });
        }
        fetchFolderCounts();
      }
    } catch (err) {
      console.error("Archive toggle error:", err);
    }
  };

  // Mark Unread
  const handleMarkUnread = async (email: Email) => {
    try {
      const res = await fetch(`/api/emails/${email.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isRead: false }),
      });
      if (res.ok) {
        showToast("Marked as unread", "mail", "success");
        setEmails((prev) =>
          prev.map((item) => (item.id === email.id ? { ...item, isRead: false } : item))
        );
        setThreadEmails((prev) =>
          prev.map((item) => (item.id === email.id ? { ...item, isRead: false } : item))
        );
        if (selectedEmail?.id === email.id) {
          setSelectedEmail({ ...selectedEmail, isRead: false });
        }
        fetchFolderCounts();
      }
    } catch (err) {
      console.error("Mark unread error:", err);
    }
  };

  // Delete Email
  const handleDeleteEmail = async (email: Email) => {
    if (confirm("Are you sure you want to permanently delete this email log entry?")) {
      try {
        const res = await fetch(`/api/emails/${email.id}`, {
          method: "DELETE",
        });
        if (res.ok) {
          showToast("Email entry deleted permanently", "delete", "warning");
          setEmails((prev) => prev.filter((item) => item.id !== email.id));
          setThreadEmails((prev) => prev.filter((item) => item.id !== email.id));
          if (selectedEmail?.id === email.id) {
            setSelectedEmail(null);
          }
          fetchFolderCounts();
        }
      } catch (err) {
        console.error("Delete email error:", err);
      }
    }
  };

  // Associate email to case
  const handleLinkToCase = async (email: Email, targetCaseId: string) => {
    try {
      const res = await fetch(`/api/emails/${email.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: targetCaseId || null }),
      });
      if (res.ok) {
        const updated = await res.json();
        showToast(targetCaseId ? "Email linked to case successfully" : "Email case link removed", "link", "success");
        
        const matchingCase = cases.find(c => c.id === targetCaseId);
        const caseData = matchingCase ? { id: targetCaseId, name: matchingCase.name, caseNumber: matchingCase.caseNumber } : null;

        setEmails((prev) =>
          prev.map((item) => (item.id === email.id ? { ...item, caseId: targetCaseId, case: caseData } : item))
        );
        setThreadEmails((prev) =>
          prev.map((item) => (item.id === email.id ? { ...item, caseId: targetCaseId, case: caseData } : item))
        );
        if (selectedEmail?.id === email.id) {
          setSelectedEmail({ ...selectedEmail, caseId: targetCaseId, case: caseData });
        }
      }
    } catch (err) {
      console.error("Link to case error:", err);
    }
  };

  // Save Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/emails/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signature: settingsSig,
          defaultFooter: settingsFooter,
          autoReplyEnabled: settingsAutoEnabled,
          autoReplySubject: settingsAutoSubject,
          autoReplyBody: settingsAutoBody,
          gmailConnected: settingsGmailConnected,
          gmailEmail: settingsGmailEmail,
          gmailMethod: settingsGmailMethod,
          gmailAppPassword: settingsGmailAppPassword,
          spamFilterEnabled: settingsSpamFilterEnabled,
          spamFilterKeywords: settingsSpamFilterKeywords,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setSettings(data);
        setShowSettings(false);
        showToast("Email settings saved successfully", "check_circle", "success");
        // Refetch emails to reflect changes immediately
        fetchEmails();
        fetchFolderCounts();
      }
    } catch (err) {
      console.error("Failed to save settings:", err);
      showToast("Failed to save settings", "error", "error");
    }
  };

  // Sync Gmail messages
  const handleSyncGmail = async () => {
    try {
      setIsSyncingGmail(true);
      const res = await fetch("/api/emails/gmail-sync", {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        showToast(data.message || "Gmail synced successfully!", "sync", "success");
        useNotificationStore.getState().addNotification({
          title: "Gmail Synchronized",
          description: data.message || "Inbox synchronized with Gmail server successfully.",
          type: "EMAIL",
          link: "/inbox"
        });
        await fetchEmails();
        await fetchFolderCounts();
      } else {
        const err = await res.json();
        showToast(err.error || "Failed to sync Gmail", "error", "error");
      }
    } catch (error) {
      console.error("Gmail sync failed:", error);
      showToast("Gmail sync failed. Please check network.", "error", "error");
    } finally {
      setIsSyncingGmail(false);
    }
  };

  // Trigger simulated client email
  const handleSimulateIncoming = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/emails/receive-mock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: simFrom,
          subject: simSubject,
          body: simBody,
          caseId: simCaseId || null,
        }),
      });

      if (res.ok) {
        const result = await res.json();
        showToast("Simulated Incoming Email Received!", "mail", "success");
        useNotificationStore.getState().addNotification({
          title: "New Email Received",
          description: `From: ${simFrom} - Subject: ${simSubject}`,
          type: "EMAIL",
          link: "/inbox"
        });
        if (result.autoReplySent) {
          showToast("Automated reply generated and dispatched!", "auto_renew", "info");
          useNotificationStore.getState().addNotification({
            title: "Automated Reply Sent",
            description: `Sent automated reply to ${simFrom} regarding "${simSubject}".`,
            type: "EMAIL",
            link: "/inbox"
          });
        }
        setShowSimulator(false);
        fetchEmails();
        fetchFolderCounts();
      }
    } catch (err) {
      console.error("Failed to simulate incoming email:", err);
    }
  };

  // Dynamic template replacement based on selected case
  const handleSelectTemplate = (templateKey: string) => {
    setActiveTemplate(templateKey);
    if (templateKey) {
      showToast("Template selected and connected with case details", "insert_drive_file", "info");
    }
  };

  // Submit Compose (Send Now, Schedule, Save Draft)
  const handleComposeSubmit = async (e: React.FormEvent, statusOverride?: "Draft" | "Scheduled" | "Sent") => {
    e.preventDefault();
    setIsSending(true);

    try {
      const emailStatus = statusOverride || (isScheduled ? "Scheduled" : "Sent");
      
      if (emailStatus === "Scheduled" && !composeScheduleDate) {
        showToast("Please specify a date and time for scheduled send", "warning", "error");
        setIsSending(false);
        return;
      }

      const res = await fetch("/api/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: composeTo,
          subject: composeSubject,
          body: composeBody,
          status: emailStatus,
          scheduledFor: emailStatus === "Scheduled" ? composeScheduleDate : null,
          caseId: composeCaseId || null,
          signature: composeSignature,
          disclaimer: composeDisclaimer,
          threadId: replyThreadId,
          parentMessageId: replyParentMessageId,
        }),
      });

      if (res.ok) {
        const item = await res.json();
        if (emailStatus === "Sent") {
          if (item.status === "Failed") {
            showToast(`Email queued, but SMTP failed: ${item.errorMessage}`, "error", "error");
            useNotificationStore.getState().addNotification({
              title: "Email Dispatch Failed",
              description: `Failed to send email to ${composeTo}: ${item.errorMessage}`,
              type: "EMAIL",
              link: "/inbox"
            });
          } else {
            showToast("Email dispatched successfully via SMTP", "check_circle", "success");
            useNotificationStore.getState().addNotification({
              title: "Email Dispatched",
              description: `Email to ${composeTo} sent successfully: "${composeSubject}"`,
              type: "EMAIL",
              link: "/inbox"
            });
          }
        } else if (emailStatus === "Scheduled") {
          showToast(`Email scheduled for ${new Date(composeScheduleDate).toLocaleString()}`, "schedule", "success");
          useNotificationStore.getState().addNotification({
            title: "Email Scheduled",
            description: `Email to ${composeTo} scheduled for ${new Date(composeScheduleDate).toLocaleString()}: "${composeSubject}"`,
            type: "EMAIL",
            link: "/inbox"
          });
        } else {
          showToast("Draft saved successfully in outbox", "drafts", "success");
          useNotificationStore.getState().addNotification({
            title: "Email Draft Saved",
            description: `Draft saved for ${composeTo}: "${composeSubject}"`,
            type: "EMAIL",
            link: "/inbox"
          });
        }
        
        setShowCompose(false);
        // Reset compose form
        setComposeTo("");
        setComposeSubject("");
        setComposeBody("");
        setComposeCaseId("");
        setIsScheduled(false);
        setComposeScheduleDate("");
        setReplyThreadId(null);
        setReplyParentMessageId(null);

        fetchEmails();
        fetchFolderCounts();

        // Refresh thread if selected
        if (selectedEmail) {
          let threadUrl = `/api/emails?`;
          if (selectedEmail.threadId && selectedEmail.threadId !== "null" && selectedEmail.threadId !== "") {
            threadUrl += `threadId=${selectedEmail.threadId}`;
          } else {
            threadUrl += `subject=${encodeURIComponent(selectedEmail.subject)}`;
          }
          const threadRes = await fetch(threadUrl);
          if (threadRes.ok) {
            const threadData = await threadRes.json();
            setThreadEmails(threadData);
            
            const updatedExpanded = { ...expandedEmails };
            threadData.forEach((e: Email) => {
              if (e.id === threadData[threadData.length - 1].id) {
                updatedExpanded[e.id] = true;
              }
            });
            setExpandedEmails(updatedExpanded);
          }
        }
      } else {
        const errJson = await res.json();
        showToast(`Failed to process: ${errJson.error || "Unknown error"}`, "error", "error");
      }
    } catch (err) {
      console.error("Compose send error:", err);
      showToast("Failed to compile or dispatch email", "error", "error");
    } finally {
      setIsSending(false);
    }
  };

  // Load a Draft into composer
  const handleEditDraft = (email: Email) => {
    setComposeTo(email.to);
    setComposeSubject(email.subject);
    setComposeBody(email.body);
    setComposeCaseId(email.caseId || "");
    setShowCompose(true);
    // Delete this draft after loaded or when they save again
    // For demonstration, we keep it, but they can delete or resave.
  };

  // Reply preset composer
  const handleReplyEmail = (email: Email) => {
    setReplyThreadId(email.threadId || null);
    setReplyParentMessageId(email.gmailMessageId || null);
    setComposeTo(email.direction === "Sent" ? email.to : email.from);
    setComposeSubject(email.subject.startsWith("Re:") ? email.subject : `Re: ${email.subject}`);
    const timeFormatted = new Date(email.sentAt).toLocaleString();
    setComposeBody(`\n\n\n--- On ${timeFormatted}, ${email.from} wrote:\n> ${email.body.split("\n").join("\n> ")}`);
    setComposeCaseId(email.caseId || "");
    setShowCompose(true);
  };

  // Mark all unread emails in active folder as read
  const handleMarkAllRead = async () => {
    try {
      const unreadEmails = emails.filter((e) => !e.isRead && e.direction === "Received");
      if (unreadEmails.length === 0) {
        showToast("No unread emails in this folder", "done_all", "info");
        return;
      }

      const promises = unreadEmails.map((email) =>
        fetch(`/api/emails/${email.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isRead: true }),
        })
      );

      await Promise.all(promises);

      // Update local states
      setEmails((prev) =>
        prev.map((e) => (e.direction === "Received" ? { ...e, isRead: true } : e))
      );
      if (selectedEmail && selectedEmail.direction === "Received") {
        setSelectedEmail({ ...selectedEmail, isRead: true });
      }

      showToast("All messages marked as read", "done_all", "success");
      fetchFolderCounts();
    } catch (err) {
      console.error("Failed to mark all as read:", err);
      showToast("Failed to mark all as read", "error", "error");
    }
  };

  const getFilteredEmails = () => {
    if (activeCategory === "all") return emails;
    
    return emails.filter((email) => {
      const subjectLower = (email.subject || "").toLowerCase();
      const bodyLower = (email.body || "").toLowerCase();
      
      // Matter Related Rule
      if (activeCategory === "matters") {
        const hasCaseId = email.caseId !== null;
        const matchesCaseNumber = !!(subjectLower.match(/\b\d{4}-\d{4}\b/) || bodyLower.match(/\b\d{4}-\d{4}\b/));
        const hasLegalKeywords = ["case", "court", "matter", "retainer", "attorney", "litigation", "legal", "hearing", "motion", "discovery", "agreement", "contract"].some(kw => subjectLower.includes(kw) || bodyLower.includes(kw));
        return hasCaseId || matchesCaseNumber || hasLegalKeywords;
      }
      
      // Invoice & Billing Rule
      if (activeCategory === "invoices") {
        const hasPdf = email.attachmentPath !== null && email.attachmentPath.toLowerCase().endsWith(".pdf");
        const hasInvoiceKeywords = ["invoice", "inv-", "payment", "billing", "receipt", "unpaid", "due", "fee", "rate", "charge", "subtotal", "tax", "total"].some(kw => subjectLower.includes(kw) || bodyLower.includes(kw));
        return hasPdf || hasInvoiceKeywords;
      }
      
      // Firm Related Rule
      if (activeCategory === "firm") {
        const isInternal = email.from.endsWith("@lexdocx.com") || email.to.endsWith("@lexdocx.com");
        
        const isMatter = email.caseId !== null || 
                         !!(subjectLower.match(/\b\d{4}-\d{4}\b/) || bodyLower.match(/\b\d{4}-\d{4}\b/)) || 
                         ["case", "court", "matter", "retainer", "attorney", "litigation", "legal", "hearing", "motion", "discovery", "agreement", "contract"].some(kw => subjectLower.includes(kw) || bodyLower.includes(kw));
                         
        const isInvoice = (email.attachmentPath !== null && email.attachmentPath.toLowerCase().endsWith(".pdf")) || 
                          ["invoice", "inv-", "payment", "billing", "receipt", "unpaid", "due", "fee", "rate", "charge", "subtotal", "tax", "total"].some(kw => subjectLower.includes(kw) || bodyLower.includes(kw));
        
        return isInternal || (!isMatter && !isInvoice);
      }
      
      return true;
    });
  };

  const getCategoryCounts = () => {
    let mattersCount = 0;
    let invoicesCount = 0;
    let firmCount = 0;
    
    emails.forEach((email) => {
      const subjectLower = (email.subject || "").toLowerCase();
      const bodyLower = (email.body || "").toLowerCase();
      
      const isMatter = email.caseId !== null || 
                       !!(subjectLower.match(/\b\d{4}-\d{4}\b/) || bodyLower.match(/\b\d{4}-\d{4}\b/)) || 
                       ["case", "court", "matter", "retainer", "attorney", "litigation", "legal", "hearing", "motion", "discovery", "agreement", "contract"].some(kw => subjectLower.includes(kw) || bodyLower.includes(kw));
                       
      const isInvoice = (email.attachmentPath !== null && email.attachmentPath.toLowerCase().endsWith(".pdf")) || 
                        ["invoice", "inv-", "payment", "billing", "receipt", "unpaid", "due", "fee", "rate", "charge", "subtotal", "tax", "total"].some(kw => subjectLower.includes(kw) || bodyLower.includes(kw));
      
      const isInternal = email.from.endsWith("@lexdocx.com") || email.to.endsWith("@lexdocx.com");
      
      if (isMatter) mattersCount++;
      if (isInvoice) invoicesCount++;
      if (isInternal || (!isMatter && !isInvoice)) firmCount++;
    });
    
    return {
      all: emails.length,
      matters: mattersCount,
      invoices: invoicesCount,
      firm: firmCount
    };
  };

  return (
    <>
      <header className={`fixed top-0 right-0 h-16 flex justify-between items-center px-gutter bg-white border-b border-[#e4e2e5] shadow-sm z-40 transition-all duration-300 ${isCollapsed ? 'left-[72px]' : 'left-[280px]'}`}>
        <div className="flex items-center gap-sm min-w-0">
          <button
            onClick={toggleSidebar}
            className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
          >
            <span className="material-symbols-outlined text-[18px] text-[#44474e]">{isCollapsed ? 'menu_open' : 'menu'}</span>
          </button>
          <h2 className="text-base font-bold text-[#031635] truncate shrink-0">Email Communications Center</h2>
          <div className="hidden lg:flex items-center gap-sm shrink-0 border-l border-outline-variant/60 pl-md ml-xs">
            {settings.gmailConnected ? (
              <div className="flex items-center gap-xs">
                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-sm py-xs rounded-full flex items-center gap-1 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Gmail Connected: {settings.gmailEmail}
                </span>
                <button
                  onClick={handleSyncGmail}
                  disabled={isSyncingGmail}
                  className="bg-primary text-white font-bold border-none px-sm py-xs rounded hover:opacity-90 active:scale-95 transition-all cursor-pointer flex items-center gap-xs text-[10px] uppercase tracking-wide disabled:opacity-50 shadow-sm"
                >
                  <span className={`material-symbols-outlined text-[14px] ${isSyncingGmail ? "animate-spin" : ""}`}>
                    sync
                  </span>
                  {isSyncingGmail ? "Syncing..." : "Sync Gmail"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowSettings(true);
                  showToast("Please scroll down to the Gmail Integration section to connect your account.", "info", "info");
                }}
                className="bg-surface border border-outline-variant text-secondary font-bold px-sm py-xs rounded hover:bg-surface-container-high active:scale-95 transition-all cursor-pointer flex items-center gap-xs text-[10px] uppercase tracking-wide"
              >
                <span className="material-symbols-outlined text-[14px] text-red-500">link_off</span>
                Connect Gmail Account
              </button>
            )}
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
          <button
            onClick={() => setShowSimulator(true)}
            className="bg-secondary text-white font-bold border-none px-sm py-xs rounded hover:opacity-90 active:scale-95 transition-all cursor-pointer flex items-center gap-xs text-[11px] uppercase tracking-wide"
          >
            <span className="material-symbols-outlined text-[16px]">settings_input_component</span>
            Email Simulator
          </button>
          <ProfileMenu />
        </div>
      </header>

      <main className={`mt-16 h-[calc(100vh-64px)] flex overflow-hidden transition-all duration-300 ${isCollapsed ? 'ml-[72px]' : 'ml-[280px]'}`}>
        
        {/* Pane 1: Folders Menu — collapsible */}
        <section className={`bg-white border-r border-[#e4e2e5] flex flex-col justify-between py-sm shrink-0 transition-all duration-300 overflow-hidden ${
          foldersCollapsed 
            ? (inboxColumnSize === 'compact' ? 'w-12' : 'w-14') 
            : (inboxColumnSize === 'compact' ? 'w-40' : 'w-52')
        }`}>
          <div className="flex flex-col gap-0.5">
            {/* Collapse toggle + Compose */}
            <div className={`flex items-center px-2 py-1 mb-1 ${foldersCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
              {!foldersCollapsed && (
                <button
                  onClick={() => setShowCompose(true)}
                  className="flex-1 bg-[#031635] text-white hover:bg-[#1a2b4b] rounded-lg py-2 px-3 font-bold text-xs shadow-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer border-none"
                >
                  <span className="material-symbols-outlined text-[17px]">edit</span>
                  Compose
                </button>
              )}
              <button
                onClick={() => setFoldersCollapsed(v => !v)}
                className="w-8 h-8 rounded-lg border border-[#e4e2e5] bg-[#f5f3f6] hover:bg-[#efedf0] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                title={foldersCollapsed ? 'Expand folder pane' : 'Collapse to icons'}
              >
                <span className="material-symbols-outlined text-[16px] text-[#44474e]">{foldersCollapsed ? 'chevron_right' : 'chevron_left'}</span>
              </button>
            </div>

            {foldersCollapsed && (
              <button
                onClick={() => setShowCompose(true)}
                className="mx-auto w-9 h-9 bg-[#031635] text-white hover:bg-[#1a2b4b] rounded-lg flex items-center justify-center cursor-pointer border-none mb-1 shadow-sm transition-colors"
                title="Compose"
              >
                <span className="material-symbols-outlined text-[18px]">edit</span>
              </button>
            )}

            <nav className="flex flex-col gap-0.5 px-1.5">
              {[
                { key: "inbox", label: "Inbox", icon: "inbox", badge: folderCounts.inbox },
                { key: "sent", label: "Sent Mail", icon: "send", badge: 0 },
                { key: "drafts", label: "Drafts", icon: "drafts", badge: folderCounts.drafts },
                { key: "scheduled", label: "Scheduled", icon: "schedule", badge: folderCounts.scheduled },
                { key: "starred", label: "Starred", icon: "grade", badge: folderCounts.starred },
                { key: "archive", label: "Archive", icon: "archive", badge: 0 },
              ].map((folder) => {
                const isActive = activeFolder === folder.key;
                return (
                  <button
                    key={folder.key}
                    onClick={() => { setActiveFolder(folder.key as any); setSelectedEmail(null); }}
                    title={foldersCollapsed ? folder.label : undefined}
                    className={`w-full flex items-center rounded-lg text-left transition-all cursor-pointer border-none ${
                      foldersCollapsed ? 'justify-center py-2.5 px-0' : 'justify-between px-3 py-2'
                    } ${
                      isActive
                        ? 'bg-[#031635]/[0.06] text-[#031635] font-bold border-l-4 border-[#bd8a12]'
                        : 'bg-transparent text-[#44474e] hover:text-[#031635] hover:bg-[#f5f3f6] border-l-4 border-transparent'
                    }`}
                  >
                    <div className={`flex items-center ${foldersCollapsed ? '' : 'gap-2.5'}`}>
                      <span className={`material-symbols-outlined text-[19px] ${ isActive ? 'text-[#bd8a12]' : 'text-[#75777f]'}`}>{folder.icon}</span>
                      {!foldersCollapsed && <span className="text-[13px] font-medium">{folder.label}</span>}
                    </div>
                    {!foldersCollapsed && folder.badge > 0 && (
                      <span className="px-1.5 py-[1px] bg-[#031635] text-white rounded-full text-[10px] font-bold">
                        {folder.badge}
                      </span>
                    )}
                    {foldersCollapsed && folder.badge > 0 && (
                      <span className="absolute top-0.5 right-0.5 w-2 h-2 bg-[#bd8a12] rounded-full" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="px-1.5">
            <button
              onClick={() => setShowSettings(true)}
              title={foldersCollapsed ? 'Settings' : undefined}
              className={`w-full flex items-center rounded-lg text-[#75777f] hover:text-[#031635] hover:bg-[#f5f3f6] border-none bg-transparent cursor-pointer transition-colors ${
                foldersCollapsed ? 'justify-center py-2.5 px-0' : 'gap-2.5 px-3 py-2'
              }`}
            >
              <span className="material-symbols-outlined text-[19px]">settings</span>
              {!foldersCollapsed && <span className="text-[13px] font-medium">Settings &amp; Auto-Reply</span>}
            </button>
          </div>
        </section>

        {/* Pane 2: Email List & Search */}
        <section className={`bg-surface border-r border-outline-variant flex flex-col shrink-0 transition-all duration-300 ${
          inboxColumnSize === 'compact' ? 'w-60' : 'w-80'
        }`}>
          <div className="p-sm border-b border-outline-variant space-y-xs">
            {/* Search */}
            <div className="relative">
              <input
                className="w-full bg-surface border border-outline-variant rounded-lg pl-9 pr-4 py-xs text-[12px] font-bold focus:ring-2 focus:ring-primary/20 outline-none transition-all shadow-sm"
                placeholder="Search emails..."
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[16px]">
                search
              </span>
            </div>

            {/* Matter Filter */}
            <select
              className="w-full border border-outline-variant p-xs rounded focus:ring-primary-container outline-none text-xs bg-surface cursor-pointer font-semibold text-secondary"
              value={caseFilterId}
              onChange={(e) => setCaseFilterId(e.target.value)}
            >
              <option value="">-- All Legal Matters --</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.caseNumber})
                </option>
              ))}
            </select>
          </div>

          {/* Folder Header Status & Controls */}
          <div className="px-sm py-xs border-b border-outline-variant/50 flex justify-between items-center bg-surface-container-lowest/50 gap-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-secondary">
              {activeFolder} ({emails.length})
            </span>
            <div className="flex gap-xs items-center">
              <button
                type="button"
                onClick={() => setInboxColumnSize(inboxColumnSize === 'compact' ? 'comfortable' : 'compact')}
                className="p-xs text-secondary hover:text-primary hover:bg-surface-container-high rounded transition-all cursor-pointer border-none bg-transparent flex items-center"
                title={inboxColumnSize === 'compact' ? "Switch to Comfortable View" : "Switch to Compact View"}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {inboxColumnSize === 'compact' ? 'density_medium' : 'density_small'}
                </span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await fetchEmails();
                  await fetchFolderCounts();
                  showToast("Inbox refreshed", "refresh", "success");
                }}
                className="p-xs text-secondary hover:text-primary hover:bg-surface-container-high rounded transition-all cursor-pointer border-none bg-transparent flex items-center"
                title="Refresh Inbox"
              >
                <span className="material-symbols-outlined text-[16px]">refresh</span>
              </button>
              {activeFolder === "inbox" && emails.some((e) => !e.isRead) && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="px-xs py-[2px] text-secondary hover:text-primary hover:bg-surface-container-high rounded text-[10px] font-bold border border-outline-variant/60 bg-transparent cursor-pointer flex items-center gap-0.5"
                  title="Mark All Read"
                >
                  <span className="material-symbols-outlined text-[12px]">done_all</span>
                  Mark All Read
                </button>
              )}
            </div>
          </div>

          {/* Subsection Categorization Tabs */}
          <div className="px-sm py-xs bg-surface-container-lowest border-b border-outline-variant/50 flex gap-xs select-none">
            {[
              { key: "all", label: "All", icon: "mail" },
              { key: "matters", label: "Matters", icon: "gavel" },
              { key: "invoices", label: "Invoices", icon: "receipt_long" },
              { key: "firm", label: "Firm", icon: "corporate_fare" },
            ].map((tab) => {
              const count = getCategoryCounts()[tab.key as "all" | "matters" | "invoices" | "firm"];
              const isActive = activeCategory === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveCategory(tab.key as any);
                    setSelectedEmail(null); // Clear selection when changing categories
                  }}
                  className={`flex-1 py-1 rounded flex items-center justify-center gap-1 border-none cursor-pointer transition-all text-[10px] font-bold ${
                    isActive
                      ? "bg-primary text-on-primary shadow-sm"
                      : "bg-transparent text-secondary hover:text-primary hover:bg-surface-container-high/40"
                  }`}
                  title={`${tab.label} communications`}
                >
                  <span className="material-symbols-outlined text-[12px]">{tab.icon}</span>
                  <span>{tab.label}</span>
                  {count > 0 && (
                    <span className={`px-[4px] py-[0.5px] rounded-full text-[8px] font-bold ${
                      isActive ? "bg-white text-primary" : "bg-primary-container text-on-primary-container"
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-outline-variant/30">
            {loading ? (
              <div className="py-lg text-center text-xs text-on-surface-variant">Loading emails...</div>
            ) : getFilteredEmails().length === 0 ? (
              <div className="py-lg text-center text-xs text-on-surface-variant italic">No emails found in this category.</div>
            ) : (
              getFilteredEmails().map((email) => {
                const isSelected = selectedEmail?.id === email.id;
                const isUnread = !email.isRead && email.direction === "Received";

                return (
                  <div
                    key={email.id}
                    onClick={() => handleSelectEmail(email)}
                    className={`cursor-pointer transition-colors relative flex flex-col ${
                      inboxColumnSize === 'compact' ? 'p-xs gap-[2px]' : 'p-sm gap-xs'
                    } ${
                      isSelected
                        ? "bg-surface-container text-primary font-semibold border-r-4 border-primary"
                        : isUnread
                        ? "bg-surface-container-low font-bold text-on-surface"
                        : "hover:bg-surface-container-low/30 text-on-surface-variant"
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <span className={`truncate ${inboxColumnSize === 'compact' ? 'text-[11px] max-w-[8rem]' : 'text-xs max-w-[12rem]'}`}>
                        {email.direction === "Sent" ? `To: ${email.to}` : email.from}
                      </span>
                      <span className={`${inboxColumnSize === 'compact' ? 'text-[9px]' : 'text-[10px]'} text-on-surface-variant shrink-0 font-mono`}>
                        {new Date(email.sentAt).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="flex items-center gap-xs">
                      {isUnread && (
                        <span className={`rounded-full bg-primary shrink-0 ${inboxColumnSize === 'compact' ? 'w-1.5 h-1.5' : 'w-2 h-2'}`}></span>
                      )}
                      <span className={`truncate font-bold text-on-surface ${inboxColumnSize === 'compact' ? 'text-[11px]' : 'text-xs'}`}>
                        {email.subject || "(No Subject)"}
                      </span>
                    </div>

                    <p className={`${inboxColumnSize === 'compact' ? 'text-[10px] line-clamp-1 leading-snug' : 'text-[11px] line-clamp-2 leading-relaxed'} text-on-surface-variant`}>
                      {email.body}
                    </p>

                    <div className="flex justify-between items-center mt-xs">
                      <div className="flex gap-xs items-center">
                        {email.case && (
                          <span className={`bg-secondary-container text-on-secondary-container rounded text-[9px] font-bold uppercase truncate ${
                            inboxColumnSize === 'compact' ? 'px-[4px] py-[1px] max-w-[5rem]' : 'px-xs py-[2px] max-w-[8rem]'
                          }`}>
                            {email.case.caseNumber}
                          </span>
                        )}
                        {email.status === "Scheduled" && (
                          <span className={`bg-amber-100 text-amber-800 rounded text-[9px] font-bold uppercase flex items-center gap-0.5 ${
                            inboxColumnSize === 'compact' ? 'px-[4px] py-[1px]' : 'px-xs py-[2px]'
                          }`}>
                            <span className="material-symbols-outlined text-[10px]">schedule</span>
                            Sched
                          </span>
                        )}
                        {email.status === "Draft" && (
                          <span className={`bg-gray-100 text-gray-800 rounded text-[9px] font-bold uppercase ${
                            inboxColumnSize === 'compact' ? 'px-[4px] py-[1px]' : 'px-xs py-[2px]'
                          }`}>
                            Draft
                          </span>
                        )}
                      </div>

                      <button
                        onClick={(e) => handleToggleStar(email, e)}
                        className="material-symbols-outlined text-[16px] border-none bg-transparent cursor-pointer"
                        style={{
                          color: email.isStarred ? "#eab308" : "var(--color-outline-variant)",
                          fontVariationSettings: email.isStarred ? "'FILL' 1" : "'FILL' 0",
                        }}
                      >
                        grade
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Pane 3: Reading Pane / Email Details */}
        <section className="flex-1 bg-surface-container-lowest overflow-y-auto custom-scrollbar p-md flex flex-col justify-between">
          {selectedEmail ? (
            <div className="space-y-md text-left flex flex-col h-full justify-between">
              <div className="space-y-md">
                {/* Thread Header */}
                <div className="flex justify-between items-center border-b border-outline-variant pb-sm flex-wrap gap-sm">
                  <div className="space-y-xs min-w-0">
                    <h3 className="text-headline-md font-bold text-primary truncate max-w-[28rem]" title={selectedEmail.subject}>
                      {selectedEmail.subject || "(No Subject)"}
                    </h3>
                    {selectedEmail.case && (
                      <span className="inline-block px-xs py-[2px] bg-secondary-container text-on-secondary-container rounded text-[10px] font-bold uppercase">
                        Case: {selectedEmail.case.name} ({selectedEmail.case.caseNumber})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-sm flex-wrap">
                    {/* Thread Case Association */}
                    <div className="flex items-center gap-xs border border-outline-variant/65 rounded-lg px-sm py-[4px] bg-surface-container-lowest shadow-sm hover:border-primary/50 transition-all">
                      <span className="material-symbols-outlined text-[18px] text-primary">link</span>
                      <span className="text-xs text-on-surface-variant font-bold">Associate Case:</span>
                      <select
                        className="border-none p-0 outline-none text-xs bg-transparent cursor-pointer font-bold text-primary focus:ring-0"
                        value={selectedEmail.caseId || ""}
                        onChange={(e) => handleLinkThreadToCase(e.target.value)}
                      >
                        <option value="">-- No Specific Case --</option>
                        {cases.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.caseNumber})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Expand/Collapse All */}
                    <button
                      onClick={() => {
                        const newExpanded: Record<string, boolean> = {};
                        threadEmails.forEach((e) => {
                          newExpanded[e.id] = true;
                        });
                        setExpandedEmails(newExpanded);
                      }}
                      className="text-secondary hover:text-primary text-[10px] font-bold bg-transparent border border-outline-variant px-xs py-[2px] rounded cursor-pointer transition-colors"
                      title="Expand All"
                    >
                      Expand All
                    </button>
                    <button
                      onClick={() => {
                        const newExpanded: Record<string, boolean> = {};
                        threadEmails.forEach((e, idx) => {
                          newExpanded[e.id] = idx === threadEmails.length - 1;
                        });
                        setExpandedEmails(newExpanded);
                      }}
                      className="text-secondary hover:text-primary text-[10px] font-bold bg-transparent border border-outline-variant px-xs py-[2px] rounded cursor-pointer transition-colors"
                      title="Collapse All"
                    >
                      Collapse All
                    </button>
                  </div>
                </div>

                {/* Conversation Messages */}
                <div className="space-y-sm mt-md">
                  {threadLoading ? (
                    <div className="py-xl text-center text-xs text-on-surface-variant">Loading thread messages...</div>
                  ) : (
                    threadEmails.map((email, idx) => {
                      const isExpanded = expandedEmails[email.id];
                      const initials = getInitials(email.from);
                      const avatarColor = getAvatarColor(email.from);
                      const isInternal = email.from.endsWith("@lexdocx.com") || email.direction === "Sent";
                      const cardBorderColor = isInternal ? "border-primary-container/60" : "border-outline-variant/50";
                      const cardBg = isInternal ? "bg-primary-container/5" : "bg-white";

                      if (!isExpanded) {
                        return (
                          <div
                            key={email.id}
                            onClick={() => toggleEmailExpand(email.id)}
                            className={`border ${cardBorderColor} ${cardBg} hover:bg-surface-container-high/40 rounded-xl p-sm cursor-pointer transition-all flex items-center justify-between shadow-sm`}
                          >
                            <div className="flex items-center gap-sm min-w-0 flex-1">
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold border shrink-0 ${avatarColor}`}>
                                {initials}
                              </div>
                              <span className="text-xs font-bold text-primary truncate max-w-[10rem]">
                                {isInternal ? "Marcus Thorne (You)" : email.from.replace(/<.*>/, '').trim()}
                              </span>
                              <span className="text-[11px] text-on-surface-variant truncate flex-1 pr-md">
                                {email.body.substring(0, 100)}...
                              </span>
                            </div>
                            <div className="flex items-center gap-xs shrink-0">
                              <span className="text-[10px] text-on-surface-variant font-mono">
                                {new Date(email.sentAt).toLocaleDateString()} {new Date(email.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              <button
                                onClick={(e) => handleToggleStar(email, e)}
                                className="material-symbols-outlined text-[16px] border-none bg-transparent cursor-pointer ml-xs"
                                style={{
                                  color: email.isStarred ? "#eab308" : "var(--color-outline-variant)",
                                  fontVariationSettings: email.isStarred ? "'FILL' 1" : "'FILL' 0",
                                }}
                              >
                                grade
                              </button>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={email.id}
                          className={`border ${cardBorderColor} ${cardBg} rounded-xl shadow-sm overflow-hidden`}
                        >
                          {/* Card Header */}
                          <div
                            onClick={() => toggleEmailExpand(email.id)}
                            className="p-md border-b border-outline-variant/20 flex justify-between items-start flex-wrap gap-xs cursor-pointer hover:bg-surface-container-low/20 transition-colors"
                          >
                            <div className="flex gap-sm items-start">
                              <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold border shrink-0 ${avatarColor}`}>
                                {initials}
                              </div>
                              <div className="space-y-[2px]">
                                <h4 className="text-xs font-bold text-primary">
                                  {email.from}
                                </h4>
                                <p className="text-[10px] text-on-surface-variant">
                                  <span className="font-semibold text-secondary">To:</span> {email.to}
                                </p>
                              </div>
                            </div>
                            
                            <div className="flex items-center gap-xs">
                              <span className="text-[10px] text-on-surface-variant font-mono mr-sm">
                                {new Date(email.sentAt).toLocaleString()}
                              </span>
                              
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleStar(email, e);
                                }}
                                className="material-symbols-outlined text-[18px] border-none bg-transparent cursor-pointer p-xs hover:bg-surface-container-high rounded"
                                style={{
                                  color: email.isStarred ? "#eab308" : "var(--color-outline-variant)",
                                  fontVariationSettings: email.isStarred ? "'FILL' 1" : "'FILL' 0",
                                }}
                              >
                                grade
                              </button>

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleReplyEmail(email);
                                }}
                                className="material-symbols-outlined text-[18px] text-secondary hover:text-primary border-none bg-transparent cursor-pointer p-xs hover:bg-surface-container-high rounded"
                                title="Reply to this message"
                              >
                                reply
                              </button>

                              {email.direction === "Received" && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMarkUnread(email);
                                  }}
                                  className="material-symbols-outlined text-[18px] text-secondary hover:text-primary border-none bg-transparent cursor-pointer p-xs hover:bg-surface-container-high rounded"
                                  title="Mark unread"
                                >
                                  mail
                                </button>
                              )}

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteEmail(email);
                                }}
                                className="material-symbols-outlined text-[18px] text-error hover:bg-error-container/20 border-none bg-transparent cursor-pointer p-xs rounded"
                                title="Delete message log"
                              >
                                delete
                              </button>
                            </div>
                          </div>

                          {/* Card Body */}
                          <div className="p-md space-y-md bg-white">
                            <div className="whitespace-pre-wrap font-sans text-xs text-on-surface leading-relaxed max-w-none">
                              {email.body}
                            </div>

                            {/* Status */}
                            <div className="flex justify-end items-center border-t border-outline-variant/30 pt-sm mt-sm">
                              <div className="flex items-center gap-xs">
                                <span className="text-[10px] text-on-surface-variant font-semibold">Status:</span>
                                {email.status === "Delivered" ? (
                                  <span className="px-xs py-[2px] bg-green-100 text-green-700 rounded text-[9px] font-bold uppercase flex items-center gap-0.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span>
                                    Delivered
                                  </span>
                                ) : email.status === "Failed" ? (
                                  <span className="px-xs py-[2px] bg-red-100 text-red-700 rounded text-[9px] font-bold uppercase flex items-center gap-0.5" title={email.errorMessage || "SMTP Connection Failed"}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                                    Failed
                                  </span>
                                ) : email.status === "Scheduled" ? (
                                  <span className="px-xs py-[2px] bg-amber-100 text-amber-800 rounded text-[9px] font-bold uppercase flex items-center gap-0.5">
                                    <span className="material-symbols-outlined text-[10px] animate-pulse">schedule</span>
                                    Scheduled: {email.scheduledFor ? new Date(email.scheduledFor).toLocaleString() : "N/A"}
                                  </span>
                                ) : (
                                  <span className="px-xs py-[2px] bg-gray-100 text-gray-700 rounded text-[9px] font-bold uppercase">
                                    Draft
                                  </span>
                                )}
                              </div>
                            </div>

                            {email.status === "Failed" && email.errorMessage && (
                              <div className="p-xs bg-red-50 text-red-800 border border-red-200 rounded text-[10px] font-mono whitespace-pre-wrap leading-tight">
                                <strong>SMTP Error:</strong> {email.errorMessage}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Inline Quick Reply Editor */}
                {!threadLoading && threadEmails.length > 0 && (
                  <div className="mt-md border border-outline-variant rounded-xl p-md bg-surface-container shadow-sm space-y-sm">
                    {!isQuickReplyExpanded ? (
                      <div
                        onClick={() => setIsQuickReplyExpanded(true)}
                        className="bg-white border border-outline-variant p-sm rounded-lg text-xs text-on-surface-variant cursor-pointer hover:bg-surface-container-high/40 transition-colors flex items-center gap-xs font-semibold"
                      >
                        <span className="material-symbols-outlined text-[18px] text-secondary">reply</span>
                        Reply to this thread...
                      </div>
                    ) : (
                      <div className="space-y-sm text-left animate-in fade-in zoom-in-95 duration-150">
                        <div className="flex justify-between items-center">
                          <span className="text-[11px] font-bold text-primary flex items-center gap-xs">
                            <span className="material-symbols-outlined text-[16px]">reply</span>
                            Quick Reply (To: {
                              (() => {
                                const lastEmail = threadEmails[threadEmails.length - 1];
                                return lastEmail.direction === "Sent" ? lastEmail.to : lastEmail.from;
                              })()
                            })
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const lastEmail = threadEmails[threadEmails.length - 1];
                              handleReplyEmail(lastEmail);
                              setIsQuickReplyExpanded(false);
                            }}
                            className="text-secondary hover:text-primary text-[10px] font-bold bg-transparent border border-outline-variant px-sm py-[2px] rounded cursor-pointer transition-colors flex items-center gap-xs"
                          >
                            <span className="material-symbols-outlined text-[12px]">open_in_full</span>
                            Full Composer
                          </button>
                        </div>

                        <textarea
                          rows={4}
                          className="w-full border border-outline-variant p-sm rounded-lg text-xs outline-none bg-white font-sans resize-y custom-scrollbar"
                          placeholder="Type your reply here..."
                          value={quickReplyBody}
                          onChange={(e) => setQuickReplyBody(e.target.value)}
                        />

                        {/* Signature & Disclaimer Checkboxes */}
                        <div className="flex gap-md flex-wrap items-center">
                          <label className="flex items-center gap-xs cursor-pointer select-none text-[10px] font-bold text-secondary">
                            <input
                              type="checkbox"
                              checked={quickReplySignatureEnabled}
                              onChange={(e) => setQuickReplySignatureEnabled(e.target.checked)}
                              className="w-3.5 h-3.5 cursor-pointer"
                            />
                            Append Signature
                          </label>
                          <label className="flex items-center gap-xs cursor-pointer select-none text-[10px] font-bold text-secondary">
                            <input
                              type="checkbox"
                              checked={quickReplyDisclaimerEnabled}
                              onChange={(e) => setQuickReplyDisclaimerEnabled(e.target.checked)}
                              className="w-3.5 h-3.5 cursor-pointer"
                            />
                            Append Legal Disclaimer
                          </label>
                        </div>

                        <div className="flex justify-between items-center pt-sm border-t border-outline-variant/30">
                          <button
                            type="button"
                            className="text-error font-bold hover:underline bg-transparent border-none cursor-pointer text-[11px]"
                            onClick={() => {
                              setQuickReplyBody("");
                              setIsQuickReplyExpanded(false);
                            }}
                          >
                            Discard
                          </button>
                          <button
                            type="button"
                            onClick={handleSendQuickReply}
                            disabled={isQuickReplying || !quickReplyBody.trim()}
                            className="bg-primary text-white px-md py-[6px] rounded-lg text-[11px] font-bold hover:opacity-90 flex items-center gap-xs shadow-md border-none cursor-pointer disabled:opacity-50"
                          >
                            {isQuickReplying ? "Sending..." : (
                              <>
                                <span className="material-symbols-outlined text-[14px]">send</span>
                                Send Reply
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center text-on-surface-variant p-lg space-y-sm">
              <span className="material-symbols-outlined text-[64px] text-outline-variant">email</span>
              <h4 className="font-headline-md text-headline-md text-primary font-bold">Select an Email</h4>
              <p className="text-body-sm max-w-sm">Choose an email log from the folder list to review legal communications, link cases, or reply.</p>
            </div>
          )}
        </section>
      </main>

      {/* Compose Email Modal */}
      <Modal isOpen={showCompose} onClose={() => {
        setShowCompose(false);
        setReplyThreadId(null);
        setReplyParentMessageId(null);
      }} title="Compose Law Firm Communication" icon="edit" size="lg">
        <form onSubmit={handleComposeSubmit} className="space-y-md text-left">
          
          {/* Recipient Row */}
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Recipient (To)</label>
            <div className="flex flex-col sm:flex-row gap-sm">
              <input
                type="email"
                className="flex-1 border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface"
                placeholder="name@example.com"
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                required
              />
              <select
                className="border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface cursor-pointer font-bold text-secondary sm:max-w-[14rem] min-w-[10rem]"
                onChange={(e) => {
                  if (e.target.value) setComposeTo(e.target.value);
                }}
                defaultValue=""
              >
                <option value="">-- Quick Contact --</option>
                <optgroup label="Clients">
                  <option value="billing@lexingtoncap.com">Lexington Cap (billing@lexingtoncap.com)</option>
                  <option value="arthur.harrison@gmail.com">Arthur Harrison (arthur.harrison@gmail.com)</option>
                  <option value="c.henderson@globalandsouth.com">Global &amp; South (c.henderson@globalandsouth.com)</option>
                </optgroup>
                <optgroup label="Associates">
                  <option value="m.thorne@lexdocx.com">Marcus Thorne (m.thorne@lexdocx.com)</option>
                  <option value="e.vance@lexdocx.com">Elisa Vance (e.vance@lexdocx.com)</option>
                  <option value="j.miller@lexdocx.com">Jessica Miller (j.miller@lexdocx.com)</option>
                  <option value="s.jenkins@lexdocx.com">Sarah Jenkins (s.jenkins@lexdocx.com)</option>
                  <option value="a.sterling@lexdocx.com">Arthur Sterling (a.sterling@lexdocx.com)</option>
                </optgroup>
              </select>
            </div>
          </div>

          {/* Subject Row */}
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Subject</label>
            <input
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface"
              placeholder="Enter email subject"
              type="text"
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
              required
            />
          </div>

          {/* Matter / Case and Templates side-by-side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Associate Matter/Case</label>
              <select
                className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface cursor-pointer font-bold"
                value={composeCaseId}
                onChange={(e) => setComposeCaseId(e.target.value)}
              >
                <option value="">-- No Specific Matter --</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.caseNumber})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Legal Templates</label>
              <select
                className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface cursor-pointer text-primary font-bold bg-secondary-container/30"
                onChange={(e) => handleSelectTemplate(e.target.value)}
                value={activeTemplate}
              >
                <option value="">-- Choose Template to Auto-Populate --</option>
                <option value="status_update">Case Status Update</option>
                <option value="doc_request">Document Request</option>
                <option value="retainer">Retainer Agreement</option>
                <option value="invoice_followup">Invoice Payment Reminder</option>
              </select>
            </div>
          </div>

          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Body</label>
            <textarea
              rows={6}
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface font-sans resize-y custom-scrollbar"
              placeholder="Compose your legal correspondence..."
              value={composeBody}
              onChange={(e) => {
                setComposeBody(e.target.value);
                setActiveTemplate(""); // Stop auto-replacing text if user manually edits
              }}
              required
            />
          </div>

          {/* Signature & Disclaimer Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold flex items-center gap-xs">
                <span className="material-symbols-outlined text-[16px] text-secondary">signature</span>
                Email Signature (Editable)
              </label>
              <textarea
                rows={3}
                className="w-full border border-outline-variant p-sm rounded-lg text-[11px] outline-none bg-surface resize-none font-sans custom-scrollbar"
                placeholder="Custom signature for this email..."
                value={composeSignature}
                onChange={(e) => setComposeSignature(e.target.value)}
              />
            </div>
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold flex items-center gap-xs">
                <span className="material-symbols-outlined text-[16px] text-secondary">gavel</span>
                Legal Disclaimer (Editable)
              </label>
              <textarea
                rows={3}
                className="w-full border border-outline-variant p-sm rounded-lg text-[10px] outline-none bg-surface resize-none font-sans leading-tight custom-scrollbar"
                placeholder="Custom confidentiality footer for this email..."
                value={composeDisclaimer}
                onChange={(e) => setComposeDisclaimer(e.target.value)}
              />
            </div>
          </div>

          {/* Scheduling controls */}
          <div className="p-sm border border-outline-variant rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-md bg-surface-container-lowest">
            <label className="flex items-center gap-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isScheduled}
                onChange={(e) => setIsScheduled(e.target.checked)}
                className="w-4 h-4 cursor-pointer"
              />
              <span className="font-bold text-xs text-primary flex items-center gap-xs">
                <span className="material-symbols-outlined text-[16px]">schedule</span>
                Schedule Send (Future dispatch)
              </span>
            </label>

            {isScheduled && (
              <input
                type="datetime-local"
                value={composeScheduleDate}
                onChange={(e) => setComposeScheduleDate(e.target.value)}
                className="border border-outline-variant p-xs rounded focus:ring-primary-container outline-none text-xs bg-surface font-semibold"
                required={isScheduled}
              />
            )}
          </div>

          {/* Buttons */}
          <div className="flex justify-between items-center pt-sm border-t border-outline-variant">
            <button
              type="button"
              className="text-error font-label-md hover:underline bg-transparent border-none cursor-pointer text-xs font-bold"
              onClick={() => {
                setShowCompose(false);
                setReplyThreadId(null);
                setReplyParentMessageId(null);
              }}
            >
              Cancel
            </button>
            <div className="flex gap-sm">
              <button
                type="button"
                className="text-secondary font-label-md border border-outline-variant rounded-lg px-md py-xs text-xs font-bold hover:bg-surface-container-low transition-colors cursor-pointer bg-surface"
                onClick={(e) => handleComposeSubmit(e, "Draft")}
                disabled={isSending}
              >
                Save Draft
              </button>
              <button
                type="submit"
                className="bg-primary text-white px-lg py-xs rounded-lg font-label-md text-xs font-bold hover:opacity-90 flex items-center gap-xs shadow-md border-none cursor-pointer"
                disabled={isSending}
              >
                {isSending ? (
                  "Processing..."
                ) : isScheduled ? (
                  <>
                    <span className="material-symbols-outlined text-[16px]">schedule</span>
                    Schedule Send
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[16px]">send</span>
                    Send Now
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Settings Modal */}
      <Modal isOpen={showSettings} onClose={() => setShowSettings(false)} title="Email & Auto-Reply Settings" icon="settings">
        <form onSubmit={handleSaveSettings} className="space-y-md text-left">
          
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Email Signature</label>
            <textarea
              rows={4}
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface font-sans resize-none"
              placeholder="e.g. Best regards, Marcus Thorne..."
              value={settingsSig}
              onChange={(e) => setSettingsSig(e.target.value)}
            />
          </div>

          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Default Footer (Legal Disclaimer)</label>
            <textarea
              rows={3}
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface font-sans resize-none text-[11px] leading-snug"
              placeholder="e.g. CONFIDENTIALITY NOTICE..."
              value={settingsFooter}
              onChange={(e) => setSettingsFooter(e.target.value)}
            />
          </div>

          <div className="border border-[#e4e2e5] rounded-xl bg-white shadow-sm overflow-hidden">
            <label className="flex items-center justify-between p-md cursor-pointer select-none hover:bg-[#f5f3f6] transition-colors">
              <div className="flex items-center gap-sm">
                <div className="w-9 h-9 rounded-lg bg-[#031635]/[0.06] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px] text-[#031635]">schedule_send</span>
                </div>
                <div>
                  <p className="font-bold text-sm text-[#031635]">Out of Office / Automatic Replies</p>
                  <p className="text-[11px] text-[#75777f] mt-0.5">Enable automated replies when clients email you.</p>
                </div>
              </div>
              <div className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${settingsAutoEnabled ? 'bg-[#031635]' : 'bg-[#c5c6cf]'}`}>
                <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${settingsAutoEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                <input type="checkbox" checked={settingsAutoEnabled} onChange={(e) => setSettingsAutoEnabled(e.target.checked)} className="sr-only" />
              </div>
            </label>

            {settingsAutoEnabled && (
              <div className="border-t border-[#e4e2e5] p-md space-y-md animate-in slide-in-from-top-1 bg-[#fbf8fc]">
                <div>
                  <label className="text-[11px] font-bold text-[#44474e] uppercase tracking-wider block mb-1.5">Auto-Reply Subject</label>
                  <input
                    className="w-full border border-[#c5c6cf] p-sm rounded-lg text-sm outline-none bg-white font-medium focus:border-[#031635] transition-colors"
                    placeholder="e.g. Out of Office — Return date: June 20th"
                    type="text"
                    value={settingsAutoSubject}
                    onChange={(e) => setSettingsAutoSubject(e.target.value)}
                    required={settingsAutoEnabled}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#44474e] uppercase tracking-wider block mb-1.5">Auto-Reply Message Body</label>
                  <textarea
                    rows={4}
                    className="w-full border border-[#c5c6cf] p-sm rounded-lg text-sm outline-none bg-white font-sans resize-none focus:border-[#031635] transition-colors"
                    placeholder="Thank you for your email. I am currently out of office and will respond upon my return..."
                    value={settingsAutoBody}
                    onChange={(e) => setSettingsAutoBody(e.target.value)}
                    required={settingsAutoEnabled}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Email Relevance & Spam Filter Card */}
          <div className="border border-[#e4e2e5] rounded-xl bg-white shadow-sm overflow-hidden">
            <label className="flex items-center justify-between p-md cursor-pointer select-none hover:bg-[#f5f3f6] transition-colors">
              <div className="flex items-center gap-sm">
                <div className="w-9 h-9 rounded-lg bg-green-50 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px] text-green-600">filter_alt</span>
                </div>
                <div>
                  <p className="font-bold text-sm text-[#031635]">Law Firm Relevance Filter</p>
                  <p className="text-[11px] text-[#75777f] mt-0.5">Only show emails linked to Cases/Matters or Invoices, filtering out generic spam.</p>
                </div>
              </div>
              <div className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${settingsSpamFilterEnabled ? 'bg-green-600' : 'bg-[#c5c6cf]'}`}>
                <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${settingsSpamFilterEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                <input type="checkbox" checked={settingsSpamFilterEnabled} onChange={(e) => setSettingsSpamFilterEnabled(e.target.checked)} className="sr-only" />
              </div>
            </label>

            {settingsSpamFilterEnabled && (
              <div className="border-t border-[#e4e2e5] p-md animate-in slide-in-from-top-1 bg-[#fbf8fc]">
                <label className="text-[11px] font-bold text-[#44474e] uppercase tracking-wider block mb-1.5">Custom Inclusion Keywords</label>
                <input
                  className="w-full border border-[#c5c6cf] p-sm rounded-lg text-sm outline-none bg-white font-medium focus:border-[#031635] transition-colors"
                  placeholder="e.g. deposition, hearing, arbitration, contract"
                  type="text"
                  value={settingsSpamFilterKeywords}
                  onChange={(e) => setSettingsSpamFilterKeywords(e.target.value)}
                />
                <p className="text-[10px] text-[#75777f] mt-2 leading-relaxed">
                  Emails containing these keywords in subject or body will also be included in your Inbox.
                </p>
              </div>
            )}
          </div>

          {/* Gmail Account Integration Card */}
          <div className="border border-[#e4e2e5] rounded-xl bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between p-md">
              <div className="flex items-center gap-sm">
                <div className="w-9 h-9 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px] text-red-500">mail</span>
                </div>
                <div>
                  <p className="font-bold text-sm text-[#031635]">Gmail Account Integration</p>
                  <p className="text-[11px] text-[#75777f] mt-0.5">Sync your firm Gmail account with the inbox.</p>
                </div>
              </div>
              <label className="flex items-center gap-xs cursor-pointer select-none">
                <span className="text-[11px] font-semibold text-[#75777f]">Enable Sync</span>
                <div className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${settingsGmailConnected ? 'bg-red-500' : 'bg-[#c5c6cf]'}`}>
                  <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${settingsGmailConnected ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  <input
                    type="checkbox"
                    checked={settingsGmailConnected}
                    onChange={(e) => {
                      setSettingsGmailConnected(e.target.checked);
                      if (!e.target.checked) {
                        setSettingsGmailAppPassword("");
                      }
                    }}
                    className="sr-only"
                  />
                </div>
              </label>
            </div>

            {settingsGmailConnected && (
              <div className="border-t border-[#e4e2e5] p-md space-y-md animate-in slide-in-from-top-1 bg-[#fbf8fc]">
                <div>
                  <label className="text-[11px] font-bold text-[#44474e] uppercase tracking-wider block mb-1.5">Authentication Method</label>
                  <select
                    className="w-full border border-[#c5c6cf] p-sm rounded-lg text-sm outline-none bg-white cursor-pointer font-medium text-[#031635] focus:border-[#031635] transition-colors"
                    value={settingsGmailMethod}
                    onChange={(e) => setSettingsGmailMethod(e.target.value as any)}
                  >
                    <option value="OAuth">Google OAuth Consent (Recommended)</option>
                    <option value="AppPassword">Gmail App Password (Direct IMAP)</option>
                  </select>
                </div>

                {settingsGmailMethod === "AppPassword" ? (
                  <div>
                    <label className="text-[11px] font-bold text-[#44474e] uppercase tracking-wider block mb-1.5">Gmail App Password</label>
                    <input
                      className="w-full border border-[#c5c6cf] p-sm rounded-lg text-sm outline-none bg-white font-mono focus:border-[#031635] transition-colors"
                      placeholder="xxxx xxxx xxxx xxxx"
                      type="password"
                      value={settingsGmailAppPassword}
                      onChange={(e) => setSettingsGmailAppPassword(e.target.value)}
                      required={settingsGmailConnected && settingsGmailMethod === "AppPassword"}
                    />
                    <p className="text-[10px] text-[#75777f] mt-2 leading-relaxed">
                      Generate a 16-character App Password under Google Account → Security → 2-Step Verification.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#e4e2e5] bg-white p-md flex flex-col md:flex-row items-start md:items-center justify-between gap-md">
                    <div className="space-y-1 flex-1">
                      <span className="text-sm font-bold text-[#031635] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px] text-green-600">shield</span>
                        Secure OAuth Sandboxed Connection
                      </span>
                      <p className="text-[11px] text-[#75777f] leading-relaxed">
                        Connect your Gmail securely via Google OAuth. Since this is a sandboxed local environment, a full Google Auth dialog simulation is provided.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch("/api/auth/google/url");
                          if (res.ok) {
                            const data = await res.json();
                            if (data.url) {
                              window.location.href = data.url;
                            } else {
                              showToast("Failed to retrieve Google Auth URL.", "error", "error");
                            }
                          } else {
                            showToast("Failed to initiate Google connection.", "error", "error");
                          }
                        } catch (err) {
                          console.error("Failed to connect to Google Auth URL:", err);
                          showToast("Error connecting to Google.", "error", "error");
                        }
                      }}
                      className="bg-[#031635] hover:bg-[#1a2b4b] text-white font-bold px-md py-sm rounded-lg text-sm border-none cursor-pointer flex items-center gap-sm shrink-0 shadow-sm transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]">account_circle</span>
                      Connect with Google
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-sm pt-sm border-t border-outline-variant">
            <button type="button" className="text-secondary font-label-md hover:underline px-md py-xs bg-transparent border-none cursor-pointer" onClick={() => setShowSettings(false)}>Cancel</button>
            <button type="submit" className="bg-primary text-white px-lg py-xs rounded-lg font-label-md hover:opacity-90 shadow-md border-none cursor-pointer">Save Settings</button>
          </div>
        </form>
      </Modal>

      {/* Visual Google OAuth Consent Simulator */}
      <Modal isOpen={showGoogleOAuth} onClose={() => setShowGoogleOAuth(false)} title="Sign in with Google" icon="account_circle">
        <div className="p-sm text-left space-y-md">
          {/* Mock Google Header */}
          <div className="text-center space-y-xs">
            <h3 className="font-bold text-lg text-primary flex items-center justify-center gap-xs">
              <span className="text-[#4285F4] font-semibold text-2xl font-sans">G</span>
              <span className="text-[#EA4335] font-semibold text-2xl font-sans">o</span>
              <span className="text-[#FBBC05] font-semibold text-2xl font-sans">o</span>
              <span className="text-[#4285F4] font-semibold text-2xl font-sans">g</span>
              <span className="text-[#34A853] font-semibold text-2xl font-sans">l</span>
              <span className="text-[#EA4335] font-semibold text-2xl font-sans">e</span>
            </h3>
            <p className="text-xs text-secondary font-semibold">Sign in to grant LexDocx access to your Gmail account</p>
          </div>

          <div className="border border-outline-variant/60 rounded-xl p-md bg-surface-container-low space-y-sm">
            <span className="text-[11px] font-bold text-secondary uppercase tracking-wider block">Choose an account:</span>
            
            {[
              { email: "m.thorne@lexdocx.com", name: "Marcus Thorne (Partner)", desc: "Current Attorney Session" },
              { email: "billing@lexingtoncap.com", name: "Robert Lexington (Client)", desc: "Linked Client Account" },
              { email: "parasv4734@gmail.com", name: "Paras Verma (Admin)", desc: "Configured Admin Address" }
            ].map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setSettingsGmailEmail(acc.email);
                  setSettingsGmailConnected(true);
                  setSettingsGmailMethod("OAuth");
                  setShowGoogleOAuth(false);
                  showToast(`Successfully authenticated as ${acc.name}!`, "check_circle", "success");
                }}
                className="w-full flex items-center justify-between p-sm border border-outline-variant/50 rounded-lg bg-surface hover:bg-surface-container-high transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-sm">
                  <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-xs font-bold font-sans">
                    {acc.name[0]}
                  </div>
                  <div className="space-y-[1px]">
                    <span className="text-xs font-bold text-primary block leading-tight">{acc.name}</span>
                    <span className="text-[10px] text-on-surface-variant block">{acc.email}</span>
                  </div>
                </div>
                <span className="text-[9px] font-semibold bg-surface-container-high text-secondary px-xs py-[2px] rounded font-mono">
                  {acc.desc}
                </span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                const customEmail = prompt("Enter your custom Gmail Address:", "attorney@gmail.com");
                if (customEmail) {
                  setSettingsGmailEmail(customEmail);
                  setSettingsGmailConnected(true);
                  setSettingsGmailMethod("OAuth");
                  setShowGoogleOAuth(false);
                  showToast(`Successfully authenticated as ${customEmail}!`, "check_circle", "success");
                }
              }}
              className="w-full flex items-center gap-sm p-sm border border-dashed border-outline-variant rounded-lg bg-transparent hover:bg-surface-container-low transition-colors text-left cursor-pointer text-xs font-bold text-secondary"
            >
              <span className="material-symbols-outlined text-[16px]">add_circle</span>
              Use another custom Gmail account...
            </button>
          </div>

          <div className="text-[10px] text-on-surface-variant leading-relaxed bg-surface-container-lowest p-sm border border-outline-variant/60 rounded-lg">
            ⚠️ <strong>Permissions Requested:</strong> LexDocx will have read, write, send, and permanent delete permissions for your Gmail email messages. This is a local sandbox sync and does not store credentials outside your local SQLite database.
          </div>

          <div className="flex justify-between items-center text-[10px] text-secondary font-semibold">
            <span>Google Developer Sandbox</span>
            <button
              type="button"
              className="text-error hover:underline cursor-pointer border-none bg-transparent"
              onClick={() => setShowGoogleOAuth(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>

      {/* Simulator Modal */}
      <Modal isOpen={showSimulator} onClose={() => setShowSimulator(false)} title="Simulate Client Email Dispatch" icon="settings_input_component">
        <form onSubmit={handleSimulateIncoming} className="space-y-md text-left">
          <p className="text-xs text-on-surface-variant">Use this control panel to simulate receiving a new email from a client to test outbox alerts, auto-replies, and case association features.</p>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Sender (Client)</label>
              <select
                className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface cursor-pointer font-bold text-secondary"
                value={simFrom}
                onChange={(e) => setSimFrom(e.target.value)}
              >
                <option value="billing@lexingtoncap.com">Robert Lexington (billing@lexingtoncap.com)</option>
                <option value="arthur.harrison@gmail.com">Arthur Harrison (arthur.harrison@gmail.com)</option>
                <option value="c.henderson@globalandsouth.com">Charles Henderson (c.henderson@globalandsouth.com)</option>
                <option value="client@example.com">Unknown Client (client@example.com)</option>
              </select>
            </div>

            <div>
              <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Link to Case (Optional)</label>
              <select
                className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface cursor-pointer font-bold text-secondary"
                value={simCaseId}
                onChange={(e) => setSimCaseId(e.target.value)}
              >
                <option value="">-- Let Scanner Auto-Link (Scan Subject/Body) --</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.caseNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Subject Line</label>
            <input
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface font-semibold"
              placeholder="e.g. Question on Lexington vs. Allied Tech case [2024-0892]"
              type="text"
              value={simSubject}
              onChange={(e) => setSimSubject(e.target.value)}
              required
            />
            <p className="text-[10px] text-on-surface-variant mt-base">
              💡 <em>Tip: Include a case number (e.g. <code>2024-0892</code> or <code>2024-1102</code>) in the subject line to test auto-linking!</em>
            </p>
          </div>

          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs font-bold">Email Message Content</label>
            <textarea
              rows={5}
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface font-sans resize-none"
              placeholder="Type client message here..."
              value={simBody}
              onChange={(e) => setSimBody(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-sm pt-sm border-t border-outline-variant">
            <button type="button" className="text-secondary font-label-md hover:underline px-md py-xs bg-transparent border-none cursor-pointer" onClick={() => setShowSimulator(false)}>Cancel</button>
            <button type="submit" className="bg-secondary text-white px-lg py-xs rounded-lg font-label-md hover:opacity-90 shadow-md border-none cursor-pointer flex items-center gap-xs">
              <span className="material-symbols-outlined text-[16px]">mail</span>
              Dispatch Incoming Mail
            </button>
          </div>
        </form>
      </Modal>
      <SearchOverlay isOpen={showSearch} onClose={() => setShowSearch(false)} />
    </>
  );
}
