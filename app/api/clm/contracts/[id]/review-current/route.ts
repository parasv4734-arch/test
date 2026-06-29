import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

const BACKEND_BASE = "http://127.0.0.1:8000";

// POST /api/clm/contracts/[id]/review-current
// Proxies to FastAPI backend which runs the multi-agent AI review as a background task.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAuth(request);
    const { id } = await params;

    const backendRes = await fetch(`${BACKEND_BASE}/contracts/${id}/review-current`, {
      method: "POST",
      headers: { Authorization: request.headers.get("Authorization") || "" },
    });

    const data = await backendRes.json().catch(() => ({}));

    if (!backendRes.ok) {
      return NextResponse.json(
        { detail: data.detail || "Failed to trigger current draft review." },
        { status: backendRes.status }
      );
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error("POST /api/clm/contracts/[id]/review-current error:", error);
    return NextResponse.json(
      { detail: "AI review engine is offline. Please make sure the backend server is running." },
      { status: 503 }
    );
  }
}
