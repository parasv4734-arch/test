import { NextRequest, NextResponse } from "next/server";
import { syncService } from "@/lib/services/syncService";

export async function POST(request: NextRequest) {
  try {
    const result = await syncService.syncCalendar("default");
    if (result.success) {
      return NextResponse.json(result);
    } else {
      return NextResponse.json({ error: result.error || "Sync failed" }, { status: 500 });
    }
  } catch (error) {
    console.error("POST /api/calendar/sync-inbound error:", error);
    return NextResponse.json({ error: "Internal server error during sync" }, { status: 500 });
  }
}
