import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";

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
    const associateId = body.associate_id || body.associateId;

    if (!associateId) {
      return NextResponse.json({ error: "associate_id is required" }, { status: 400 });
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
        return NextResponse.json({ status: "already_allocated", matter_id: id, associate_id: associateId }, { status: 200 });
      } else {
        // Un-revoke
        const updated = await prisma.caseTeamAssignment.update({
          where: { id: existing.id },
          data: {
            revokedAt: null,
            allocatedById: user.id,
            allocatedAt: new Date()
          }
        });
        return NextResponse.json({ status: "allocated", matter_id: id, associate_id: associateId }, { status: 200 });
      }
    }

    await prisma.caseTeamAssignment.create({
      data: {
        caseId: id,
        associateId,
        allocatedById: user.id
      }
    });

    return NextResponse.json({ status: "allocated", matter_id: id, associate_id: associateId }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/cases/[id]/allocate error:", error);
    return NextResponse.json({ error: error.message || "Failed to allocate associate" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}
