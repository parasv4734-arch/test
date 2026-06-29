"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useNotificationStore } from "@/lib/store/notificationStore";
import { useToast } from "@/components/Toast";

export default function NotificationMenu() {
  const router = useRouter();
  const { showToast } = useToast();
  const { notifications, markAsRead, markAllAsRead, clearAll, initialize } = useNotificationStore();
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    initialize();
    setMounted(true);

    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [initialize]);

  const unreadCount = mounted ? notifications.filter(n => !n.read).length : 0;

  const handleNotificationClick = (id: string, link: string) => {
    markAsRead(id);
    setShowDropdown(false);
    router.push(link);
  };

  const getIcon = (type: string) => {
    switch (type) {
      case "EMAIL": return "mail";
      case "EVENT": return "gavel";
      case "BILLING": return "payments";
      default: return "notifications";
    }
  };

  const getIconStyle = (type: string) => {
    switch (type) {
      case "EMAIL": return "bg-blue-100 text-blue-700 border-blue-200";
      case "EVENT": return "bg-amber-100 text-amber-700 border-amber-200";
      case "BILLING": return "bg-emerald-100 text-emerald-700 border-emerald-200";
      default: return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  return (
    <div className="relative flex items-center shrink-0" ref={dropdownRef}>
      <button
        type="button"
        className="relative p-xs text-on-surface-variant hover:text-primary transition-colors flex items-center justify-center w-8 h-8 rounded-full hover:bg-surface-container-high cursor-pointer border-none bg-transparent"
        onClick={() => setShowDropdown(!showDropdown)}
        title="Notifications"
      >
        <span className="material-symbols-outlined text-[20px]">notifications</span>
        {mounted && unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-4 h-4 bg-error text-white font-mono text-[9px] font-black rounded-full flex items-center justify-center ring-2 ring-surface animate-bounce">
            {unreadCount}
          </span>
        )}
      </button>

      {mounted && showDropdown && (
        <div className="absolute right-0 top-10 w-80 bg-surface border border-outline-variant rounded-xl shadow-2xl z-[70] overflow-hidden py-1 animate-in slide-in-from-top-2 duration-200">
          <div className="px-md py-sm border-b border-outline-variant bg-surface-container-lowest flex justify-between items-center text-left">
            <div>
              <p className="text-xs font-bold text-primary">System Alerts</p>
              <p className="text-[9px] text-on-surface-variant font-semibold uppercase tracking-wider">{unreadCount} unread</p>
            </div>
            <div className="flex gap-sm">
              <button 
                type="button"
                className="text-[9px] text-primary font-bold hover:underline bg-transparent border-none cursor-pointer"
                onClick={() => { markAllAsRead(); showToast("All notifications marked as read", "check_circle", "success"); }}
              >
                Read All
              </button>
              <button 
                type="button"
                className="text-[9px] text-error font-bold hover:underline bg-transparent border-none cursor-pointer"
                onClick={() => { clearAll(); showToast("Cleared all alerts", "delete", "warning"); }}
              >
                Clear All
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto custom-scrollbar divide-y divide-outline-variant/30">
            {notifications.length === 0 ? (
              <div className="p-md text-center text-xs text-on-surface-variant italic">
                No new notifications.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => handleNotificationClick(n.id, n.link)}
                  className={`p-sm flex items-start gap-sm cursor-pointer hover:bg-surface-container-low transition-colors text-left ${n.read ? 'opacity-65' : 'border-l-3 border-primary'}`}
                >
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${getIconStyle(n.type)}`}>
                    <span className="material-symbols-outlined text-[16px]">{getIcon(n.type)}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-primary truncate">{n.title}</p>
                    <p className="text-[10px] text-on-surface-variant line-clamp-2 leading-relaxed">{n.description}</p>
                    <p className="text-[9px] text-outline font-medium mt-[2px]">{n.time}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
