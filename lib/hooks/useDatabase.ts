"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuthStore } from "../store/authStore";
import { useNotificationStore } from "../store/notificationStore";

function getHeaders(isMultipart = false): HeadersInit {
  const token = useAuthStore.getState().token || (typeof window !== "undefined" ? localStorage.getItem("lexdocx_token") : null);
  const headers: Record<string, string> = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  if (!isMultipart) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

// ─── Types matching Prisma schema ───

export interface ClientData {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
}

export interface AssociateData {
  id: string;
  name: string;
  role: string;
  practiceArea: string;
  email: string;
  phone: string;
  avatar: string;
  maxCaseLoad: number;
  activeCases: number;
  cases: string; // "X/Y cases"
}

export interface CaseTeamAssignment {
  id: string;
  caseId: string;
  associateId: string;
  associate: AssociateData;
}

export interface CaseData {
  id: string;
  caseNumber: string;
  name: string;
  practiceArea: string;
  status: string;
  billingMethod: string;
  dateOpened: string;
  description: string | null;
  clientId: string;
  client: ClientData;
  teamAssignments: CaseTeamAssignment[];
}

export interface TimeLogData {
  id: string;
  date: string;
  code: string;
  description: string;
  hours: string;
  rate: number;
  caseId: string | null;
}

export interface CalendarEventData {
  id: string;
  title: string;
  date: string;
  time: string | null;
  matterId: string;
  associate: string;
  type: string;
  location?: string;
  description?: string;
  googleEventId?: string | null;
  caseId?: string | null;
  associateId?: string;
  clientId?: string | null;
  additionalAssociates?: string | null;
  additionalClients?: string | null;
  additionalEmails?: string | null;
  reminders?: Array<{
    id: string;
    triggerMinutesBefore: number;
    channel: string;
    isTriggered: boolean;
  }>;
}

// ─── useCases Hook ───

export function useCases() {
  const [cases, setCases] = useState<CaseData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCases = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/cases", {
        headers: getHeaders()
      });
      if (!res.ok) throw new Error("Failed to fetch cases");
      const data = await res.json();
      setCases(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCases();
  }, [fetchCases]);

  const createCase = useCallback(
    async (caseData: FormData | {
      name: string;
      practiceArea: string;
      clientName: string;
      clientEmail: string;
      clientPhone: string;
      clientAddress: string;
      associateId?: string;
    }) => {
      const isFormData = caseData instanceof FormData;
      const res = await fetch("/api/cases", {
        method: "POST",
        headers: getHeaders(isFormData),
        body: isFormData ? caseData : JSON.stringify(caseData),
      });
      if (!res.ok) throw new Error("Failed to create case");
      const newCase = await res.json();
      await fetchCases(); // Refetch to get complete data
      useNotificationStore.getState().addNotification({
        title: "New Case Created",
        description: `Case "${newCase.name}" (${newCase.practiceArea}) registered under Matter #${newCase.caseNumber}.`,
        type: "ALERT",
        link: "/case-manager"
      });
      return newCase;
    },
    [fetchCases]
  );

  const assignTeamMember = useCallback(
    async (caseId: string, associateId: string) => {
      const res = await fetch(`/api/cases/${caseId}/team`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({ associateId }),
      });
      if (!res.ok) throw new Error("Failed to assign associate");
      await fetchCases();
    },
    [fetchCases]
  );

  const removeTeamMember = useCallback(
    async (caseId: string, associateId: string) => {
      const res = await fetch(
        `/api/cases/${caseId}/team?associateId=${associateId}`,
        { 
          method: "DELETE",
          headers: getHeaders()
        }
      );
      if (!res.ok) throw new Error("Failed to remove associate");
      await fetchCases();
    },
    [fetchCases]
  );

  const uploadCaseFiles = useCallback(
    async (caseId: string, files: FileList | File[]) => {
      const formData = new FormData();
      for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i]);
      }

      const res = await fetch(`/api/cases/${caseId}/files`, {
        method: "POST",
        headers: getHeaders(true),
        body: formData,
      });

      if (!res.ok) throw new Error("Failed to upload files");
      await fetchCases();
    },
    [fetchCases]
  );

  const updateCase = useCallback(
    async (caseId: string, data: Partial<Pick<CaseData, "status" | "name" | "practiceArea" | "description" | "billingMethod">>) => {
      const res = await fetch(`/api/cases/${caseId}`, {
        method: "PATCH",
        headers: getHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to update case");
      const updated = await res.json();
      await fetchCases();
      return updated;
    },
    [fetchCases]
  );

  return {
    cases,
    loading,
    error,
    refetch: fetchCases,
    createCase,
    assignTeamMember,
    removeTeamMember,
    uploadCaseFiles,
    updateCase,
  };
}

// ─── useClients Hook ───

export function useClients() {
  const [clients, setClients] = useState<ClientData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchClients = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/clients", {
        headers: getHeaders()
      });
      if (!res.ok) throw new Error("Failed to fetch clients");
      const data = await res.json();
      setClients(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  return {
    clients,
    loading,
    error,
    refetch: fetchClients,
  };
}

// ─── useAssociates Hook ───

export function useAssociates() {
  const [associates, setAssociates] = useState<AssociateData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAssociates = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/associates", {
        headers: getHeaders()
      });
      if (!res.ok) throw new Error("Failed to fetch associates");
      const data = await res.json();
      setAssociates(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAssociates();
  }, [fetchAssociates]);

  const createAssociate = useCallback(
    async (data: {
      name: string;
      role: string;
      practiceArea: string;
      email: string;
      phone: string;
      personalEmail?: string;
    }) => {
      const res = await fetch("/api/associates", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create associate");
      const newAssociate = await res.json();
      await fetchAssociates();
      return newAssociate;
    },
    [fetchAssociates]
  );

  return {
    associates,
    loading,
    error,
    refetch: fetchAssociates,
    createAssociate,
  };
}

// ─── useTimeLogs Hook ───

export function useTimeLogs() {
  const [timeLogs, setTimeLogs] = useState<TimeLogData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTimeLogs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/time-logs", {
        headers: getHeaders()
      });
      if (!res.ok) throw new Error("Failed to fetch time logs");
      const data = await res.json();
      setTimeLogs(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTimeLogs();
  }, [fetchTimeLogs]);

  const createTimeLog = useCallback(
    async (data: {
      code: string;
      description: string;
      hours: string;
      rate?: number;
      caseId?: string;
    }) => {
      const res = await fetch("/api/time-logs", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create time log");
      const newEntry = await res.json();
      await fetchTimeLogs();
      useNotificationStore.getState().addNotification({
        title: "Time Log Created",
        description: `Logged ${data.hours} hours under Billing Code ${data.code}.`,
        type: "BILLING",
        link: "/billing"
      });
      return newEntry;
    },
    [fetchTimeLogs]
  );

  const updateTimeLog = useCallback(
    async (id: string, data: Partial<TimeLogData>) => {
      const res = await fetch("/api/time-logs", {
        method: "PATCH",
        headers: getHeaders(),
        body: JSON.stringify({ id, ...data }),
      });
      if (!res.ok) throw new Error("Failed to update time log");
      await fetchTimeLogs();
      useNotificationStore.getState().addNotification({
        title: "Time Log Updated",
        description: `Time log entry updated successfully.`,
        type: "BILLING",
        link: "/billing"
      });
    },
    [fetchTimeLogs]
  );

  const deleteTimeLog = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/time-logs?id=${id}`, {
        method: "DELETE",
        headers: getHeaders()
      });
      if (!res.ok) throw new Error("Failed to delete time log");
      await fetchTimeLogs();
      useNotificationStore.getState().addNotification({
        title: "Time Log Deleted",
        description: `A logged time entry was deleted.`,
        type: "BILLING",
        link: "/billing"
      });
    },
    [fetchTimeLogs]
  );

  return {
    timeLogs,
    loading,
    error,
    refetch: fetchTimeLogs,
    createTimeLog,
    updateTimeLog,
    deleteTimeLog,
  };
}

// ─── useCalendarEvents Hook ───

export function useCalendarEvents() {
  const [events, setEvents] = useState<CalendarEventData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchEvents = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/calendar", {
        headers: getHeaders()
      });
      if (!res.ok) throw new Error("Failed to fetch calendar events");
      const data = await res.json();
      setEvents(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const createEvent = useCallback(
    async (data: {
      title: string;
      date: string;
      time?: string;
      matterId: string;
      associate: string;
      type: string;
      location?: string | null;
      description?: string | null;
      additionalAssociates?: string | null;
      additionalClients?: string | null;
      additionalEmails?: string | null;
      sendEmails?: boolean;
      reminders?: number[];
    }) => {
      const res = await fetch("/api/calendar", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create event");
      const newEvent = await res.json();
      await fetchEvents();
      useNotificationStore.getState().addNotification({
        title: "New Event Scheduled",
        description: `Event "${data.title}" scheduled for ${data.date} at ${data.time || "All Day"}.`,
        type: "EVENT",
        link: "/calendar"
      });
      return newEvent;
    },
    [fetchEvents]
  );

  const deleteEvent = useCallback(
    async (id: string, sendEmails = true) => {
      const res = await fetch(`/api/calendar?id=${id}&sendEmails=${sendEmails}`, {
        method: "DELETE",
        headers: getHeaders()
      });
      if (!res.ok) throw new Error("Failed to delete event");
      await fetchEvents();
      useNotificationStore.getState().addNotification({
        title: "Event Removed",
        description: `A scheduled event/deadline was deleted from the calendar database.`,
        type: "EVENT",
        link: "/calendar"
      });
    },
    [fetchEvents]
  );

  const updateEvent = useCallback(
    async (id: string, data: {
      title?: string;
      date?: string;
      time?: string | null;
      matterId?: string;
      associate?: string;
      type?: string;
      location?: string | null;
      description?: string | null;
      additionalAssociates?: string | null;
      additionalClients?: string | null;
      additionalEmails?: string | null;
      sendEmails?: boolean;
      reminders?: number[];
    }) => {
      const res = await fetch("/api/calendar", {
        method: "PATCH",
        headers: getHeaders(),
        body: JSON.stringify({ id, ...data }),
      });
      if (!res.ok) throw new Error("Failed to update event");
      const updated = await res.json();
      await fetchEvents();
      useNotificationStore.getState().addNotification({
        title: "Event Updated",
        description: `Event "${updated.title || "details"}" was updated in the calendar.`,
        type: "EVENT",
        link: "/calendar"
      });
      return updated;
    },
    [fetchEvents]
  );

  return {
    events,
    loading,
    error,
    refetch: fetchEvents,
    createEvent,
    deleteEvent,
    updateEvent,
  };
}
