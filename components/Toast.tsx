"use client";

import { useState, useEffect, useCallback, createContext, useContext, ReactNode } from "react";

interface ToastMessage {
  id: number;
  message: string;
  icon?: string;
  type?: "success" | "info" | "warning" | "error";
}

interface ToastContextType {
  showToast: (message: string, icon?: string, type?: "success" | "info" | "warning" | "error") => void;
}

const ToastContext = createContext<ToastContextType>({ showToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

let _toastId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((message: string, icon?: string, type: "success" | "info" | "warning" | "error" = "info") => {
    const id = ++_toastId;
    setToasts((prev) => [...prev, { id, message, icon, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-6 right-6 z-[200] flex flex-col gap-sm pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-sm px-md py-sm rounded-xl shadow-2xl border backdrop-blur-xl animate-in slide-in-from-bottom duration-300 ${
              toast.type === "success"
                ? "bg-on-tertiary-container/95 text-white border-on-tertiary-container/30"
                : toast.type === "error"
                ? "bg-error/95 text-on-error border-error/30"
                : toast.type === "warning"
                ? "bg-tertiary-fixed-dim/95 text-on-tertiary-fixed-variant border-tertiary/30"
                : "bg-primary/95 text-on-primary border-primary/30"
            }`}
          >
            {toast.icon && (
              <span className="material-symbols-outlined text-[20px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                {toast.icon}
              </span>
            )}
            <span className="font-label-md text-label-md">{toast.message}</span>
            <button
              className="ml-sm opacity-60 hover:opacity-100 transition-opacity"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
