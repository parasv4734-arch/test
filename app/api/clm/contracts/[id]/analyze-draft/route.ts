import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

const BACKEND_BASE = "http://127.0.0.1:8000";

// POST /api/clm/contracts/[id]/analyze-draft
// Proxies file upload + analysis trigger to FastAPI backend.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAuth(request);
    const { id } = await params;

    // Forward the multipart form data as-is
    const formData = await request.formData();

    const backendRes = await fetch(`${BACKEND_BASE}/contracts/${id}/analyze-draft`, {
      method: "POST",
      headers: { Authorization: request.headers.get("Authorization") || "" },
      body: formData,
    });

    const data = await backendRes.json().catch(() => ({}));

    if (!backendRes.ok) {
      return NextResponse.json(
        { detail: data.detail || "Upload or analysis failed." },
        { status: backendRes.status }
      );
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error("POST /api/clm/contracts/[id]/analyze-draft error:", error);
    return NextResponse.json(
      { detail: "AI review engine is offline. Please make sure the backend server is running." },
      { status: 503 }
    );
  }
}
