import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { provisionAssociate } from "@/lib/services/provisioning";

export async function POST(request: NextRequest) {
  try {
    const adminUser = await verifyAuth(request);
    if (adminUser.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden - Admin access required" }, { status: 403 });
    }

    const body = await request.json();
    const { firstName, lastName, personalEmail, role, practiceArea, phone } = body;

    if (!firstName || !lastName || !personalEmail) {
      return NextResponse.json({ error: "First name, last name, and personal email are required" }, { status: 400 });
    }

    const associate = await provisionAssociate({
      firstName,
      lastName,
      personalEmail,
      title: role || "Associate",
      practiceArea: practiceArea || "Civil Litigation",
      phone: phone || "",
      adminId: adminUser.id
    });

    // Enforce Axiom E/Security: Do not return password fields (raw or hashed) in the response
    return NextResponse.json({
      id: associate.id,
      email: associate.email,
      personalEmail: associate.personalEmail,
      firstName: associate.firstName,
      lastName: associate.lastName,
      corporateUsername: associate.corporateUsername,
      role: associate.role,
      title: associate.title,
      practiceArea: associate.practiceArea,
      phone: associate.phone,
      avatar: associate.avatar,
      isTemporaryPassword: associate.isTemporaryPassword,
      isActive: associate.isActive,
      createdByAdminId: associate.createdByAdminId,
      createdAt: associate.createdAt
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/admin/associates error:", error);
    return NextResponse.json({ error: error.message || "Failed to provision associate" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}
