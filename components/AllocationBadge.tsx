"use client";

import React from "react";

export type AllocationStatus = "idle" | "allocating" | "allocated" | "error";

const CONFIG: Record<AllocationStatus, { label: string; color: string }> = {
  idle:       { label: "—",                               color: "#9CA3AF" },
  allocating: { label: "⏳ Processing...",                 color: "#F59E0B" },
  allocated:  { label: "✅ Pushed to Associate Dashboard", color: "#10B981" },
  error:      { label: "❌ Allocation Failed",             color: "#EF4444" },
};

interface AllocationBadgeProps {
  status: AllocationStatus;
}

export default function AllocationBadge({ status }: AllocationBadgeProps) {
  const { label, color } = CONFIG[status];
  return (
    <span
      className="inline-block px-3 py-1 rounded-full text-white font-semibold text-xs mt-2 transition-all duration-300"
      style={{ backgroundColor: color }}
    >
      {label}
    </span>
  );
}
