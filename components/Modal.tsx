"use client";

import { ReactNode } from "react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon?: string;
  children: ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
}

export default function Modal({ isOpen, onClose, title, icon, children, size = "md" }: ModalProps) {
  if (!isOpen) return null;

  const sizeClasses = {
    sm: "max-w-[24rem]",
    md: "max-w-[32rem]",
    lg: "max-w-[40rem]",
    xl: "max-w-[48rem]",
    "2xl": "max-w-[64rem]",
  };

  const maxWidthClass = sizeClasses[size] || sizeClasses.md;

  return (
    <div className="fixed inset-0 bg-primary/30 backdrop-blur-sm z-[100] flex items-center justify-center p-sm" onClick={onClose}>
      <div
        className={`bg-surface rounded-xl shadow-2xl ${maxWidthClass} w-full max-h-[90vh] flex flex-col border border-outline-variant animate-in zoom-in-95 duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-md pb-sm border-b border-outline-variant/30 shrink-0">
          <div className="flex items-center gap-sm">
            {icon && (
              <span className="material-symbols-outlined text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>
                {icon}
              </span>
            )}
            <h2 className="font-headline-md text-headline-md text-primary">{title}</h2>
          </div>
          <button
            className="p-xs hover:bg-surface-container-high rounded-full transition-colors cursor-pointer border-none bg-transparent flex items-center"
            onClick={onClose}
          >
            <span className="material-symbols-outlined text-on-surface-variant">close</span>
          </button>
        </div>
        <div className="p-md overflow-y-auto custom-scrollbar flex-1 min-h-0">
          {children}
        </div>
      </div>
    </div>
  );
}
