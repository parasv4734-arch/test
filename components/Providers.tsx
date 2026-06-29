"use client";

import { ToastProvider } from "./Toast";
import { TimerProvider } from "./TimerContext";
import ErrorBoundary from "./ErrorBoundary";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <TimerProvider>
          {children}
        </TimerProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
