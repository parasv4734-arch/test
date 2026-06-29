import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

const BACKEND_BASE = "http://127.0.0.1:8000";

// POST /api/clm/contracts/upload-draft
// Proxies custom draft file upload + parsing to FastAPI backend.
export async function POST(request: NextRequest) {
  try {
    await verifyAuth(request);

    // Forward the multipart form data as-is
    const formData = await request.formData();

    const backendRes = await fetch(`${BACKEND_BASE}/contracts/upload-draft`, {
      method: "POST",
      headers: { Authorization: request.headers.get("Authorization") || "" },
      body: formData,
    });

    const data = await backendRes.json().catch(() => ({}));

    if (!backendRes.ok) {
      return NextResponse.json(
        { error: data.detail || "Upload or text extraction failed." },
        { status: backendRes.status }
      );
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error("POST /api/clm/contracts/upload-draft error:", error);
    return NextResponse.json(
      { error: "AI review engine is offline. Please make sure the backend server is running." },
      { status: 503 }
    );
  }
}
