import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";

const BACKEND_BASE = "http://127.0.0.1:8000";

function serialise(data: any): any {
  return JSON.parse(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? Number(v) : v)));
}

// GET /api/clm/contracts/[id]/ai-review
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    const { id } = await params;
    const cleanId = id.replace(/-/g, "");

    // Check access
    const contracts = await prisma.$queryRawUnsafe(
      `SELECT CAST(id AS TEXT) as id, associate_id, matter_id FROM clm_contracts WHERE id = ?`,
      cleanId
    ) as any[];

    if (!contracts || contracts.length === 0) {
      return NextResponse.json({ error: "Contract not found" }, { status: 404 });
    }
    const contract = contracts[0];
    if (user.role !== "ADMIN" && contract.associate_id !== user.id) {
      const assignments = await prisma.$queryRawUnsafe(
        `SELECT id FROM CaseTeamAssignment WHERE caseId = ? AND associateId = ? AND revokedAt IS NULL`,
        contract.matter_id, user.id
      ) as any[];
      if (!assignments || assignments.length === 0) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    // Try to check active_reviews via backend (non-fatal)
    try {
      const backendRes = await fetch(`${BACKEND_BASE}/contracts/${cleanId}/ai-review`, {
        headers: { Authorization: request.headers.get("Authorization") || "" },
        signal: AbortSignal.timeout(3000),
      });
      if (backendRes.ok) {
        const data = await backendRes.json();
        if (data.status === "pending") {
          return NextResponse.json({ status: "pending" });
        }
      }
    } catch {
      // Backend offline — fall through to SQLite lookup
    }

    // Read from SQLite
    const reviews = await prisma.$queryRawUnsafe(
      `SELECT CAST(id AS TEXT) as id, CAST(contract_id AS TEXT) as contract_id, review_json, overall_risk, CAST(reviewed_at AS TEXT) as reviewed_at
       FROM clm_contract_ai_reviews
       WHERE contract_id = ?
       ORDER BY reviewed_at DESC
       LIMIT 1`,
      cleanId
    ) as any[];

    if (!reviews || reviews.length === 0) {
      return NextResponse.json({ status: "idle" });
    }

    const review = reviews[0];
    let reviewJson: any = {};
    if (typeof review.review_json === "string") {
      try { reviewJson = JSON.parse(review.review_json); } catch { reviewJson = {}; }
    } else {
      reviewJson = review.review_json || {};
    }

    return NextResponse.json(serialise({
      status: "completed",
      overall_risk: review.overall_risk,
      flagged_clauses: reviewJson.flagged_clauses || [],
      summary: reviewJson.summary || "",
    }));
  } catch (error: any) {
    console.error("GET /api/clm/contracts/[id]/ai-review error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
