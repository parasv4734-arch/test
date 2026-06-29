import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { casesScope } from "@/lib/rbac";

// GET /api/cases/[id] — Get single case with full details
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    const { id } = await params;

    const caseData = await prisma.case.findFirst({
      where: {
        id,
        ...casesScope(user)
      },
      include: {
        client: true,
        teamAssignments: {
          include: { associate: true },
        },
        timeLogs: true,
        files: true,
      },
    });

    if (!caseData) {
      // Do not leak existence of matter (Axiom E/Error Fallback contracts)
      return NextResponse.json({ error: "Case not found" }, { status: 404 });
    }

    return NextResponse.json(caseData);
  } catch (error: any) {
    console.error("GET /api/cases/[id] error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch case" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// PATCH /api/cases/[id] — Update case
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    const { id } = await params;
    const body = await request.json();

    // Check if the case exists
    const existingCase = await prisma.case.findUnique({
      where: { id },
      include: {
        teamAssignments: true
      }
    });

    if (!existingCase) {
      return NextResponse.json({ error: "Case not found" }, { status: 404 });
    }

    // Role check: Only ADMIN can modify cases.
    if (user.role !== "ADMIN") {
      const isAssigned = existingCase.teamAssignments.some(ta => ta.associateId === user.id && ta.revokedAt === null);
      if (!isAssigned) {
        return NextResponse.json({ error: "Case not found" }, { status: 404 });
      }
      return NextResponse.json({ error: "Forbidden - Admin access required to edit cases" }, { status: 403 });
    }

    const updated = await prisma.case.update({
      where: { id },
      data: body,
      include: {
        client: true,
        teamAssignments: {
          include: { associate: true },
        },
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("PATCH /api/cases/[id] error:", error);
    return NextResponse.json({ error: error.message || "Failed to update case" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// DELETE /api/cases/[id] — Delete/archive case
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    const { id } = await params;

    // Check if the case exists
    const existingCase = await prisma.case.findUnique({
      where: { id },
      include: {
        teamAssignments: true
      }
    });

    if (!existingCase) {
      return NextResponse.json({ error: "Case not found" }, { status: 404 });
    }

    // Role check: Only ADMIN can delete cases.
    if (user.role !== "ADMIN") {
      const isAssigned = existingCase.teamAssignments.some(ta => ta.associateId === user.id && ta.revokedAt === null);
      if (!isAssigned) {
        return NextResponse.json({ error: "Case not found" }, { status: 404 });
      }
      return NextResponse.json({ error: "Forbidden - Admin access required to delete cases" }, { status: 403 });
    }

    await prisma.case.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE /api/cases/[id] error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete case" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}
