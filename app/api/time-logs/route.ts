import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { timeLogsScope } from "@/lib/rbac";

// GET /api/time-logs — List time log entries (scoped by role)
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const logs = await prisma.timeLogEntry.findMany({
      where: timeLogsScope(user),
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(logs);
  } catch (error: any) {
    console.error("GET /api/time-logs error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch time logs" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// POST /api/time-logs — Create a new time log entry
export async function POST(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const body = await request.json();
    const { code, description, hours, rate, caseId } = body;

    if (!code || !description || !hours) {
      return NextResponse.json({ error: "code, description, and hours are required" }, { status: 400 });
    }

    // Enforce case assignment for Associates (Axiom B / Axiom E)
    if (user.role !== "ADMIN" && caseId) {
      const assignment = await prisma.caseTeamAssignment.findFirst({
        where: {
          caseId,
          associateId: user.id,
          revokedAt: null
        }
      });
      if (!assignment) {
        return NextResponse.json({ error: "Forbidden - You are not assigned to this case" }, { status: 403 });
      }
    }

    // Determine target associate (Admin can log for anyone, Associate logs for self)
    const targetAssociateId = user.role === "ADMIN" ? (body.associateId || user.id) : user.id;

    const entry = await prisma.timeLogEntry.create({
      data: {
        date: new Date().toLocaleDateString("en-US", {
          month: "short",
          day: "2-digit",
          year: "numeric",
        }),
        code,
        description,
        hours,
        rate: rate || 450,
        caseId: caseId || null,
        associateId: targetAssociateId,
      },
    });

    return NextResponse.json(entry, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/time-logs error:", error);
    return NextResponse.json({ error: error.message || "Failed to create time log" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// PATCH /api/time-logs — Update an existing time log entry
export async function PATCH(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const body = await request.json();
    const { id, ...data } = body;

    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    const existing = await prisma.timeLogEntry.findUnique({
      where: { id }
    });

    if (!existing) {
      return NextResponse.json({ error: "Time log not found" }, { status: 404 });
    }

    // Security check: Associates can only edit their own logs
    if (user.role !== "ADMIN" && existing.associateId !== user.id) {
      return NextResponse.json({ error: "Time log not found" }, { status: 404 }); // Hide existence
    }

    // Enforce case assignment for Associates on update if caseId is changing
    if (user.role !== "ADMIN" && data.caseId && data.caseId !== existing.caseId) {
      const assignment = await prisma.caseTeamAssignment.findFirst({
        where: {
          caseId: data.caseId,
          associateId: user.id,
          revokedAt: null
        }
      });
      if (!assignment) {
        return NextResponse.json({ error: "Forbidden - You are not assigned to this case" }, { status: 403 });
      }
    }

    const updated = await prisma.timeLogEntry.update({
      where: { id },
      data,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("PATCH /api/time-logs error:", error);
    return NextResponse.json({ error: error.message || "Failed to update time log" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// DELETE /api/time-logs — Delete a time log entry
export async function DELETE(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "id parameter is required" }, { status: 400 });
    }

    const existing = await prisma.timeLogEntry.findUnique({
      where: { id }
    });

    if (!existing) {
      return NextResponse.json({ error: "Time log not found" }, { status: 404 });
    }

    // Security check: Associates can only delete their own logs
    if (user.role !== "ADMIN" && existing.associateId !== user.id) {
      return NextResponse.json({ error: "Time log not found" }, { status: 404 }); // Hide existence
    }

    await prisma.timeLogEntry.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE /api/time-logs error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete time log" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}
