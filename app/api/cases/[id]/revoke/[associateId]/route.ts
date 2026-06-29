import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; associateId: string }> }
) {
  try {
    const user = await verifyAuth(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden - Admin access required" }, { status: 403 });
    }

    const { id, associateId } = await params;

    const existing = await prisma.caseTeamAssignment.findFirst({
      where: {
        caseId: id,
        associateId
      }
    });

    if (existing) {
      await prisma.caseTeamAssignment.update({
        where: { id: existing.id },
        data: {
          revokedAt: new Date()
        }
      });
    }

    return NextResponse.json({ status: "revoked" });
  } catch (error: any) {
    console.error("DELETE /api/cases/[id]/revoke/[associateId] error:", error);
    return NextResponse.json({ error: error.message || "Failed to revoke associate" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// Support POST method as fallback
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; associateId: string }> }
) {
  return DELETE(request, { params });
}
