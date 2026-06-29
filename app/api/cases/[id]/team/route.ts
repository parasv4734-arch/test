import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

// POST /api/cases/[id]/team — Assign/allocate associate to case (ADMIN only)
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden - Admin access required" }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    const { associateId } = body;

    if (!associateId) {
      return NextResponse.json({ error: "associateId is required" }, { status: 400 });
    }

    // Verify target user exists and has ASSOCIATE systemRole
    const targetUser = await prisma.user.findUnique({
      where: { id: associateId }
    });
    if (!targetUser || targetUser.role !== "ASSOCIATE") {
      return NextResponse.json({ error: "Target user is not an Associate" }, { status: 400 });
    }

    // Check if already assigned
    const existing = await prisma.caseTeamAssignment.findFirst({
      where: {
        caseId: id,
        associateId
      },
    });

    if (existing) {
      if (existing.revokedAt === null) {
        return NextResponse.json({ status: "already_allocated", matter_id: id, associate_id: associateId });
      } else {
        // Un-revoke (re-allocate)
        const updated = await prisma.caseTeamAssignment.update({
          where: { id: existing.id },
          data: {
            revokedAt: null,
            allocatedById: user.id,
            allocatedAt: new Date()
          },
          include: { associate: true }
        });
        return NextResponse.json(updated, { status: 200 });
      }
    }

    const assignment = await prisma.caseTeamAssignment.create({
      data: {
        caseId: id,
        associateId,
        allocatedById: user.id
      },
      include: {
        associate: true,
        case: true,
      },
    });

    return NextResponse.json(assignment, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/cases/[id]/team error:", error);
    return NextResponse.json({ error: error.message || "Failed to assign associate" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// DELETE /api/cases/[id]/team — Remove/revoke associate from case (ADMIN only)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden - Admin access required" }, { status: 403 });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const associateId = searchParams.get("associateId");

    if (!associateId) {
      return NextResponse.json({ error: "associateId query param required" }, { status: 400 });
    }

    // Soft-revoke (update revokedAt instead of deleting)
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

    return NextResponse.json({ success: true, status: "revoked" });
  } catch (error: any) {
    console.error("DELETE /api/cases/[id]/team error:", error);
    return NextResponse.json({ error: error.message || "Failed to remove associate" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}
