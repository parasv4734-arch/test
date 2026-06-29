"use client";

import { useEffect } from "react";
import GlobalErrorFallback from "@/components/GlobalErrorFallback";

export default function GlobalAppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Next.js App Router Global Error:", error);
  }, [error]);

  return <GlobalErrorFallback error={error} resetErrorBoundary={reset} />;
}
