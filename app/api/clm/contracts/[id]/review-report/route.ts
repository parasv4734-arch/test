import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

const BACKEND_BASE = "http://127.0.0.1:8000";

// GET /api/clm/contracts/[id]/review-report
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAuth(request);
    const { id } = await params;

    // Retrieve token from Authorization header or search params
    let token = "";
    const authHeader = request.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7);
    } else {
      const queryToken = request.nextUrl.searchParams.get("token");
      if (queryToken) {
        token = queryToken;
      }
    }

    const backendRes = await fetch(`${BACKEND_BASE}/contracts/${id}/review-report?token=${token}`, {
      method: "GET",
    });

    if (!backendRes.ok) {
      const data = await backendRes.json().catch(() => ({}));
      return NextResponse.json(
        { detail: data.detail || "Failed to generate PDF report from backend." },
        { status: backendRes.status }
      );
    }

    const fileBuffer = await backendRes.arrayBuffer();
    const contentDisposition = backendRes.headers.get("Content-Disposition") || "attachment; filename=AI_Review_Report.pdf";

    return new NextResponse(Buffer.from(fileBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition
      }
    });
  } catch (error: any) {
    console.error("GET /api/clm/contracts/[id]/review-report error:", error);
    return NextResponse.json(
      { detail: "AI review engine is offline. Please make sure the backend server is running." },
      { status: 503 }
    );
  }
}
