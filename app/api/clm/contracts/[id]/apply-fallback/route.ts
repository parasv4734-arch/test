import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

const BACKEND_BASE = "http://127.0.0.1:8000";

// POST /api/clm/contracts/[id]/apply-fallback
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAuth(request);
    const { id } = await params;
    const body = await request.json();

    const backendRes = await fetch(`${BACKEND_BASE}/contracts/${id}/apply-fallback`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: request.headers.get("Authorization") || ""
      },
      body: JSON.stringify(body),
    });

    const data = await backendRes.json().catch(() => ({}));

    if (!backendRes.ok) {
      return NextResponse.json(
        { detail: data.detail || "Failed to apply fallback clause." },
        { status: backendRes.status }
      );
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error("POST /api/clm/contracts/[id]/apply-fallback error:", error);
    return NextResponse.json(
      { detail: "AI review engine is offline. Please make sure the backend server is running." },
      { status: 503 }
    );
  }
}
