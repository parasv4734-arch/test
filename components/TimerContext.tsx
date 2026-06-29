"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useTimeLogs } from "@/lib/hooks/useDatabase";

export interface TimeLogEntry {
  id: string;
  date: string;
  code: string;
  description: string;
  hours: string;
  rate: number;
  caseId?: string | null;
}

interface TimerContextType {
  seconds: number;
  isRunning: boolean;
  activeMatter: string;
  timerCode: string;
  timerNotes: string;
  setTimerCode: (code: string) => void;
  setTimerNotes: (notes: string) => void;
  startTimer: (matterCode?: string, code?: string, notes?: string) => void;
  stopTimer: () => void;
  toggleTimer: () => void;
  resetTimer: () => void;
  timeLogData: TimeLogEntry[];
  updateTimeLogEntry: (id: string, data: Partial<TimeLogEntry>) => Promise<void>;
  deleteTimeLogEntry: (id: string) => Promise<void>;
  addTimeLogEntry: (code: string, description: string, hours: string, caseId?: string) => void;
  timeLogLoading: boolean;
  refetchTimeLogs: () => Promise<void>;
}

const TimerContext = createContext<TimerContextType | undefined>(undefined);

export function useGlobalTimer() {
  const context = useContext(TimerContext);
  if (!context) {
    throw new Error("useGlobalTimer must be used within a TimerProvider");
  }
  return context;
}

export function TimerProvider({ children }: { children: React.ReactNode }) {
  const [seconds, setSeconds] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [activeMatter, setActiveMatter] = useState("General Case Review");
  const [timerCode, setTimerCode] = useState("L110");
  const [timerNotes, setTimerNotes] = useState("Strategic Consultation");
  const {
    timeLogs,
    loading: timeLogLoading,
    refetch: refetchTimeLogs,
    createTimeLog,
    updateTimeLog,
    deleteTimeLog,
  } = useTimeLogs();

  // Map database type to context type
  const timeLogData: TimeLogEntry[] = timeLogs.map((log) => ({
    id: log.id,
    date: log.date,
    code: log.code,
    description: log.description,
    hours: log.hours,
    rate: log.rate,
    caseId: log.caseId,
  }));

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isRunning) {
      interval = setInterval(() => {
        setSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isRunning]);

  const startTimer = (matterCode?: string, code?: string, notes?: string) => {
    if (matterCode) setActiveMatter(matterCode);
    if (code) setTimerCode(code);
    if (notes) setTimerNotes(notes);
    setIsRunning(true);
  };

  const stopTimer = () => {
    setIsRunning(false);
  };

  const toggleTimer = () => {
    setIsRunning((prev) => !prev);
  };

  const resetTimer = () => {
    setSeconds(0);
    setIsRunning(false);
  };

  const addTimeLogEntry = async (code: string, description: string, hours: string, caseId?: string) => {
    try {
      await createTimeLog({ code, description, hours, rate: 450, caseId });
    } catch (err) {
      console.error("Failed to add time log entry:", err);
    }
  };

  const updateTimeLogEntry = async (id: string, data: Partial<TimeLogEntry>) => {
    try {
      await updateTimeLog(id, data);
    } catch (err) {
      console.error("Failed to update time log entry:", err);
    }
  };

  const deleteTimeLogEntry = async (id: string) => {
    try {
      await deleteTimeLog(id);
    } catch (err) {
      console.error("Failed to delete time log entry:", err);
    }
  };

  const refetchLogsWrapper = async () => {
    await refetchTimeLogs();
  };

  return (
    <TimerContext.Provider
      value={{
        seconds,
        isRunning,
        activeMatter,
        timerCode,
        timerNotes,
        setTimerCode,
        setTimerNotes,
        startTimer,
        stopTimer,
        toggleTimer,
        resetTimer,
        timeLogData,
        updateTimeLogEntry,
        deleteTimeLogEntry,
        addTimeLogEntry,
        timeLogLoading,
        refetchTimeLogs: refetchLogsWrapper,
      }}
    >
      {children}
    </TimerContext.Provider>
  );
}
