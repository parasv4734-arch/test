"use client";

import React, { useState } from "react";
import { useGlobalTimer } from "./TimerContext";
import { useToast } from "./Toast";
import Modal from "./Modal";
import { useCases } from "@/lib/hooks/useDatabase";

export default function HeaderStopwatch() {
  const { showToast } = useToast();
  const {
    seconds,
    isRunning: timerRunning,
    activeMatter,
    timerCode,
    timerNotes,
    setTimerCode,
    setTimerNotes,
    startTimer,
    toggleTimer,
    resetTimer,
    addTimeLogEntry,
  } = useGlobalTimer();

  const [showTimerModal, setShowTimerModal] = useState(false);
  const { cases } = useCases();
  const [localMatter, setLocalMatter] = useState("");
  const [localCode, setLocalCode] = useState(timerCode);
  const [localNotes, setLocalNotes] = useState(timerNotes);

  React.useEffect(() => {
    if (cases.length > 0 && !localMatter) {
      setLocalMatter(`${cases[0].name} - #${cases[0].caseNumber}`);
    }
  }, [cases, localMatter]);

  const formatTime = (s: number) => {
    const hrs = Math.floor(s / 3600).toString().padStart(2, "0");
    const mins = Math.floor((s % 3600) / 60).toString().padStart(2, "0");
    const secs = (s % 60).toString().padStart(2, "0");
    return `${hrs}:${mins}:${secs}`;
  };

  const handleLogTimerTime = () => {
    if (seconds <= 0) {
      showToast("No time tracked on timer to log", "warning", "warning");
      return;
    }
    // Calculate hours with minimum billing increment of 0.1 hours
    const hoursVal = Math.max(0.1, parseFloat((seconds / 3600).toFixed(2)));
    const description = `${timerNotes} (${activeMatter || "General Review"})`;
    
    const matchingCase = cases.find((c) => c.name === activeMatter);
    const caseId = matchingCase ? matchingCase.id : undefined;

    addTimeLogEntry(timerCode, description, hoursVal.toFixed(2), caseId);
    resetTimer(); // Reset context stopwatch
    
    showToast(
      `Logged ${hoursVal.toFixed(2)} hrs for ${timerCode} to Automated Time-Log`,
      "more_time",
      "success"
    );
  };

  return (
    <div className="flex items-center gap-md">
      <div
        className="flex items-center gap-xs bg-primary-container/10 px-sm py-xs rounded-lg border border-primary/20 cursor-pointer"
        id="stopwatch"
        onClick={() => {
          // Pre-populate modal local state from global context
          setLocalCode(timerCode);
          setLocalNotes(timerNotes);
          setShowTimerModal(true);
        }}
      >
        <span
          className="material-symbols-outlined text-primary scale-75"
          style={{ fontVariationSettings: "'FILL' 1" }}
        >
          timer
        </span>
        <div className="flex flex-col text-left">
          <span className="font-label-md text-label-md text-primary" id="timer-display">
            {formatTime(seconds)}
          </span>
          {activeMatter && (
            <span className="text-[8px] text-on-surface-variant max-w-[100px] truncate" title={activeMatter}>
              {activeMatter}
            </span>
          )}
        </div>
        <button
          className={`text-white text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider hover:opacity-90 transition-opacity border-none cursor-pointer ${
            timerRunning ? "bg-error" : "bg-on-tertiary-container"
          }`}
          onClick={(e) => {
            e.stopPropagation();
            toggleTimer();
            showToast(
              timerRunning ? `Timer paused at ${formatTime(seconds)}` : "Timer resumed",
              timerRunning ? "pause_circle" : "play_circle",
              timerRunning ? "warning" : "success"
            );
          }}
        >
          {timerRunning ? "Stop" : "Start"}
        </button>
      </div>
      {seconds > 0 && (
        <button
          className="bg-primary text-on-primary hover:bg-primary/90 px-sm py-xs rounded-lg font-bold text-xs flex items-center gap-xs cursor-pointer shadow-sm animate-in zoom-in-95 duration-150 border-none shrink-0"
          onClick={handleLogTimerTime}
        >
          <span className="material-symbols-outlined text-[14px]">more_time</span> Log Time
        </button>
      )}

      {/* Start Billing Timer Modal */}
      <Modal
        isOpen={showTimerModal}
        onClose={() => setShowTimerModal(false)}
        title="Start Billing Timer"
        icon="timer"
      >
        <div className="space-y-md text-left">
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">
              Matter
            </label>
            <select
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface"
              value={localMatter}
              onChange={(e) => setLocalMatter(e.target.value)}
            >
              {cases.map((c) => (
                <option key={c.id} value={`${c.name} - #${c.caseNumber}`}>
                  {c.name} - #{c.caseNumber}
                </option>
              ))}
              {cases.length === 0 && (
                <option value="">No active cases</option>
              )}
            </select>
          </div>
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">
              Activity Code
            </label>
            <select
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none bg-surface"
              value={localCode}
              onChange={(e) => setLocalCode(e.target.value)}
            >
              <option value="L110">L110 - Strategic Consultation</option>
              <option value="L120">L120 - Teleconference</option>
              <option value="L190">L190 - Coordination Meeting</option>
              <option value="L240">L240 - Motion Drafting</option>
              <option value="L310">L310 - Deposition Preparation</option>
              <option value="L410">L410 - Trial Representation</option>
            </select>
          </div>
          <div>
            <label className="font-label-md text-label-md text-on-surface-variant block mb-xs">
              Notes
            </label>
            <textarea
              className="w-full border border-outline-variant p-sm rounded-lg text-body-sm outline-none resize-none bg-surface"
              rows={2}
              placeholder="Optional description..."
              value={localNotes}
              onChange={(e) => setLocalNotes(e.target.value)}
            ></textarea>
          </div>
          <div className="flex justify-end gap-sm">
            <button
              className="text-secondary font-label-md hover:underline px-md py-xs bg-transparent border-none cursor-pointer"
              onClick={() => setShowTimerModal(false)}
            >
              Cancel
            </button>
            <button
              className="bg-primary text-on-primary px-lg py-xs rounded-lg font-label-md hover:opacity-90 flex items-center gap-xs border-none cursor-pointer"
              onClick={() => {
                setShowTimerModal(false);
                // Save configurations globally
                setTimerCode(localCode);
                setTimerNotes(localNotes);
                startTimer(localMatter.split(" - ")[0], localCode, localNotes);
                showToast(
                  "Timer started for " + localMatter.split(" - ")[0],
                  "timer",
                  "success"
                );
              }}
            >
              <span className="material-symbols-outlined text-[18px]">play_arrow</span>
              Start
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
