"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function CauseListBoardRedirectPage() {
  const router = useRouter();
  
  useEffect(() => {
    router.replace('/settings/court-board');
  }, [router]);

  return null;
}
