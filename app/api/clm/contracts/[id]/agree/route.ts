import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    if (user.role !== "ADMIN" && user.role !== "ASSOCIATE") {
      return NextResponse.json({ error: "Only admins and associates can agree to changes" }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();

    const apiBase = process.env.BACKEND_API_BASE || "http://127.0.0.1:8000";
    const authHeader = request.headers.get("authorization") || "";

    const res = await fetch(`${apiBase}/contracts/${id}/agree-changes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const errText = await res.text();
      let errorDetail = "Failed to agree to changes in backend";
      try {
        const errJson = JSON.parse(errText);
        errorDetail = errJson.detail || errorDetail;
      } catch {}
      return NextResponse.json({ error: errorDetail }, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("POST /api/clm/contracts/[id]/agree error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
