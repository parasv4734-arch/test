"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useCases, useCalendarEvents, useAssociates } from "@/lib/hooks/useDatabase";

interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function SearchOverlay({ isOpen, onClose }: SearchOverlayProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const { cases } = useCases();
  const { events } = useCalendarEvents();
  const { associates } = useAssociates();

  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!isOpen) return null;

  const query = searchQuery.trim().toLowerCase();

  // 1. Filter Cases
  const matchedCases = query
    ? cases.filter(c => 
        c.name.toLowerCase().includes(query) || 
        c.caseNumber.toLowerCase().includes(query) ||
        (c.client?.name || "").toLowerCase().includes(query) ||
        c.practiceArea.toLowerCase().includes(query)
      )
    : [];

  // 2. Filter Events
  const matchedEvents = query
    ? events.filter(e => 
        e.title.toLowerCase().includes(query) || 
        (e.description || "").toLowerCase().includes(query) ||
        (e.location || "").toLowerCase().includes(query) ||
        e.associate.toLowerCase().includes(query) ||
        e.matterId.toLowerCase().includes(query)
      )
    : [];

  // 3. Filter Associates
  const matchedAssociates = query
    ? associates.filter(a => 
        a.name.toLowerCase().includes(query) || 
        a.role.toLowerCase().includes(query) || 
        a.practiceArea.toLowerCase().includes(query)
      )
    : [];

  const totalResults = matchedCases.length + matchedEvents.length + matchedAssociates.length;

  const handleNavigate = (path: string) => {
    onClose();
    setSearchQuery("");
    router.push(path);
  };

  return (
    <div 
      className="fixed inset-0 bg-[#031635]/20 backdrop-blur-sm z-[100] flex items-start justify-center pt-[15vh]" 
      onClick={onClose}
    >
      <div 
        className="bg-surface w-[560px] rounded-xl shadow-2xl border border-outline-variant overflow-hidden animate-in zoom-in-95 duration-200" 
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-sm p-md border-b border-outline-variant bg-surface-container-lowest">
          <span className="material-symbols-outlined text-primary text-[22px]">search</span>
          <input
            ref={searchInputRef}
            className="flex-1 text-body-md outline-none bg-transparent font-medium text-primary placeholder:text-outline"
            placeholder="Search cases, events, team members..."
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <kbd className="px-2 py-0.5 bg-surface-container-low border border-outline-variant rounded text-[10px] font-mono text-secondary">ESC</kbd>
        </div>

        {/* Search Results Area */}
        <div className="p-md text-left max-h-[400px] overflow-y-auto custom-scrollbar">
          {query ? (
            <div>
              {totalResults > 0 ? (
                <div className="space-y-md">
                  {/* Cases Results */}
                  {matchedCases.length > 0 && (
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-secondary font-bold mb-xs">Cases & Matters ({matchedCases.length})</p>
                      <div className="space-y-1">
                        {matchedCases.map(c => (
                          <button
                            key={c.id}
                            type="button"
                            className="w-full flex items-center justify-between p-sm rounded-lg hover:bg-surface-container-low transition-colors text-left bg-transparent border-none cursor-pointer"
                            onClick={() => handleNavigate("/case-manager")}
                          >
                            <div className="flex items-center gap-sm min-w-0">
                              <span className="material-symbols-outlined text-primary text-[18px]">work</span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-primary truncate">{c.name}</p>
                                <p className="text-[10px] text-on-surface-variant font-medium">#{c.caseNumber} &bull; {c.client?.name || "No Client"}</p>
                              </div>
                            </div>
                            <span className="material-symbols-outlined text-outline text-[16px]">chevron_right</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Events Results */}
                  {matchedEvents.length > 0 && (
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-secondary font-bold mb-xs">Calendar & Deadlines ({matchedEvents.length})</p>
                      <div className="space-y-1">
                        {matchedEvents.map(e => (
                          <button
                            key={e.id}
                            type="button"
                            className="w-full flex items-center justify-between p-sm rounded-lg hover:bg-surface-container-low transition-colors text-left bg-transparent border-none cursor-pointer"
                            onClick={() => handleNavigate("/calendar")}
                          >
                            <div className="flex items-center gap-sm min-w-0">
                              <span className="material-symbols-outlined text-primary text-[18px]">gavel</span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-primary truncate">{e.title}</p>
                                <p className="text-[10px] text-on-surface-variant font-medium">{e.date} &bull; Case #{e.matterId}</p>
                              </div>
                            </div>
                            <span className="material-symbols-outlined text-outline text-[16px]">chevron_right</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Associates Results */}
                  {matchedAssociates.length > 0 && (
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-secondary font-bold mb-xs">Team Members ({matchedAssociates.length})</p>
                      <div className="space-y-1">
                        {matchedAssociates.map(a => (
                          <button
                            key={a.id}
                            type="button"
                            className="w-full flex items-center justify-between p-sm rounded-lg hover:bg-surface-container-low transition-colors text-left bg-transparent border-none cursor-pointer"
                            onClick={() => handleNavigate("/case-manager")}
                          >
                            <div className="flex items-center gap-sm min-w-0">
                              <span className="material-symbols-outlined text-primary text-[18px]">person</span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-primary truncate">{a.name}</p>
                                <p className="text-[10px] text-on-surface-variant font-medium">{a.role} &bull; {a.practiceArea}</p>
                              </div>
                            </div>
                            <span className="material-symbols-outlined text-outline text-[16px]">chevron_right</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-md text-center text-xs text-on-surface-variant italic">
                  No matches found for "{searchQuery}".
                </div>
              )}
            </div>
          ) : (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-secondary font-bold mb-xs">Quick Navigation Links</p>
              <div className="grid grid-cols-2 gap-sm">
                <button 
                  type="button"
                  className="flex items-center gap-sm p-sm rounded-lg hover:bg-surface-container-low border border-outline-variant bg-surface transition-all text-left cursor-pointer"
                  onClick={() => handleNavigate("/dashboard")}
                >
                  <span className="material-symbols-outlined text-primary text-[18px]">dashboard</span>
                  <span className="text-xs font-bold text-primary">Dashboard</span>
                </button>
                <button 
                  type="button"
                  className="flex items-center gap-sm p-sm rounded-lg hover:bg-surface-container-low border border-outline-variant bg-surface transition-all text-left cursor-pointer"
                  onClick={() => handleNavigate("/inbox")}
                >
                  <span className="material-symbols-outlined text-primary text-[18px]">email</span>
                  <span className="text-xs font-bold text-primary">Inbox</span>
                </button>
                <button 
                  type="button"
                  className="flex items-center gap-sm p-sm rounded-lg hover:bg-surface-container-low border border-outline-variant bg-surface transition-all text-left cursor-pointer"
                  onClick={() => handleNavigate("/case-manager")}
                >
                  <span className="material-symbols-outlined text-primary text-[18px]">work</span>
                  <span className="text-xs font-bold text-primary">Cases & Matters</span>
                </button>
                <button 
                  type="button"
                  className="flex items-center gap-sm p-sm rounded-lg hover:bg-surface-container-low border border-outline-variant bg-surface transition-all text-left cursor-pointer"
                  onClick={() => handleNavigate("/billing")}
                >
                  <span className="material-symbols-outlined text-primary text-[18px]">payments</span>
                  <span className="text-xs font-bold text-primary">Billing & Ledger</span>
                </button>
                <button 
                  type="button"
                  className="flex items-center gap-sm p-sm rounded-lg hover:bg-surface-container-low border border-outline-variant bg-surface transition-all text-left cursor-pointer"
                  onClick={() => handleNavigate("/calendar")}
                >
                  <span className="material-symbols-outlined text-primary text-[18px]">calendar_today</span>
                  <span className="text-xs font-bold text-primary">Calendar</span>
                </button>
                <button 
                  type="button"
                  className="flex items-center gap-sm p-sm rounded-lg hover:bg-surface-container-low border border-outline-variant bg-surface transition-all text-left cursor-pointer"
                  onClick={() => handleNavigate("/command-hub")}
                >
                  <span className="material-symbols-outlined text-primary text-[18px]">analytics</span>
                  <span className="text-xs font-bold text-primary">AI Workspace</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
