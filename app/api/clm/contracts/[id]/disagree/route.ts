import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    if (user.role !== "ADMIN" && user.role !== "ASSOCIATE") {
      return NextResponse.json({ error: "Only admins and associates can decline changes" }, { status: 403 });
    }

    const { id } = await params;

    const apiBase = process.env.BACKEND_API_BASE || "http://localhost:8000";
    const authHeader = request.headers.get("authorization") || "";

    const res = await fetch(`${apiBase}/contracts/${id}/disagree-changes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader
      }
    });

    if (!res.ok) {
      const errText = await res.text();
      let errorDetail = "Failed to decline changes in backend";
      try {
        const errJson = JSON.parse(errText);
        errorDetail = errJson.detail || errorDetail;
      } catch {}
      return NextResponse.json({ error: errorDetail }, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("POST /api/clm/contracts/[id]/disagree error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
