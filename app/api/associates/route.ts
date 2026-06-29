import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { provisionAssociate } from "@/lib/services/provisioning";

// GET /api/associates — List all associates with case load counts (authenticated users only)
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    
    const associates = await prisma.user.findMany({
      where: {
        role: "ASSOCIATE",
        isActive: true,
        ...(user.role === "ASSOCIATE" ? { id: user.id } : {})
      },
      include: {
        teamAssignments: {
          where: {
            revokedAt: null
          },
          include: {
            case: {
              include: {
                client: true,
                files: true,
              },
            },
          },
        },
      },
      orderBy: { firstName: "asc" },
    });

    const withCaseLoad = associates.map((a) => ({
      id: a.id,
      name: `${a.firstName} ${a.lastName}`,
      role: a.title || "Associate",
      practiceArea: a.practiceArea || "Civil Litigation",
      email: a.email,
      phone: a.phone || "",
      avatar: a.avatar || "https://lh3.googleusercontent.com/aida-public/AB6AXuAZQXwLhsWKcvbdt7dgBTRv376jHzdO9jAGlNIVvW8QKuMZ_1p4NlRA0tOH8qho2hcf1O0Sjy_aAoc8e01QpxnfmPrrIiynUiFYuRhhwvCSzEP1DwF2SdhL4sCtXaRJJWEbm7U7B4fgf51rP2v8PeRBiPDG8wOpvNY68v7a_GRytTmUkcxK-WEMUO7g2Jlh9hQBaa3dou42GA0boxSYubLgnLBLfRgKpD1l_KeTds8-3ytlGDYSLGVX2CuJg2go0t7RQozWq8StNonn",
      maxCaseLoad: a.maxCaseLoad,
      activeCases: a.teamAssignments.length,
      cases: `${a.teamAssignments.length}/${a.maxCaseLoad} cases`,
    }));

    return NextResponse.json(withCaseLoad);
  } catch (error: any) {
    console.error("GET /api/associates error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch associates" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// POST /api/associates — Register/provision a new associate (ADMIN only)
export async function POST(request: NextRequest) {
  try {
    const adminUser = await verifyAuth(request);
    if (adminUser.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden - Admin access required" }, { status: 403 });
    }

    const body = await request.json();
    const { name, role, practiceArea, email, phone, personalEmail } = body;

    if (!name || !email) {
      return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
    }

    // Split name into first and last
    const nameParts = name.trim().split(/\s+/);
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || "Associate";

    const associate = await provisionAssociate({
      firstName,
      lastName,
      personalEmail: personalEmail || email,
      title: role || "Associate",
      practiceArea: practiceArea || "Civil Litigation",
      phone: phone || "",
      adminId: adminUser.id
    });

    return NextResponse.json({
      id: associate.id,
      name: `${associate.firstName} ${associate.lastName}`,
      role: associate.title,
      practiceArea: associate.practiceArea,
      email: associate.email,
      phone: associate.phone,
      avatar: associate.avatar,
      isTemporaryPassword: associate.isTemporaryPassword
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/associates error:", error);
    return NextResponse.json({ error: error.message || "Failed to create associate" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}
