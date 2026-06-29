"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function MeetingRoomPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/dashboard");
  }, [router]);

  return null;
}
