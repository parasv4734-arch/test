"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store/authStore";
import { useToast } from "@/components/Toast";

export default function ProfileMenu() {
  const router = useRouter();
  const { showToast } = useToast();
  const { user, clearAuth } = useAuthStore();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setShowProfileMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = () => {
    clearAuth();
    showToast("Logged out successfully.", "logout", "info");
    router.push("/login");
  };

  return (
    <div className="relative flex items-center shrink-0" ref={profileMenuRef}>
      <img
        alt="User Profile"
        className="w-8 h-8 rounded-full border border-outline-variant cursor-pointer hover:ring-2 hover:ring-primary/30 transition-all object-cover"
        src={user?.avatar || "https://lh3.googleusercontent.com/aida-public/AB6AXuBv43YV7yUac2Iit22_qd9nfOF2RPFXhdQ7MWjJ0AUoU0KlFE_NQr6zcnAwqgUgIEL3Av7CFRiVqmdHvosqEeBYWav4V3vqRbH34LHiGEQR0h3oGqb8VVhsSqP0jJJFq9CZLIjWzOnXO6Z38Yqp9rDiOBuchDufHIUBbctJC7wEKs11ICUlx58BjErq-MCSd3snn40Hl9-Kro0IFdDuYg2qh_3FgoqhWVvAXk0UQJGmgyuuHPBi5p4pq57BQSAMHyhlNznqhMrHV2w5"}
        onClick={() => setShowProfileMenu(!showProfileMenu)}
      />
      {showProfileMenu && (
        <div className="absolute right-0 top-10 w-56 bg-surface border border-outline-variant rounded-xl shadow-2xl z-[70] overflow-hidden py-1 animate-in slide-in-from-top-2 duration-200">
          <div className="px-md py-sm border-b border-outline-variant bg-surface-container-lowest text-left">
            <p className="text-xs font-bold text-primary truncate">
              {user?.firstName ? `${user.firstName} ${user.lastName || ""}` : "User Profile"}
            </p>
            <p className="text-[10px] text-on-surface-variant truncate">{user?.email || ""}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-xs px-md py-sm text-left hover:bg-rose-500/10 text-rose-500 font-bold cursor-pointer border-none bg-transparent transition-all text-xs"
          >
            <span className="material-symbols-outlined text-[16px]">logout</span>
            <span>Logout</span>
          </button>
        </div>
      )}
    </div>
  );
}
