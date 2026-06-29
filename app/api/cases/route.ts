import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { sendEmail } from "@/lib/email";
import { verifyAuth } from "@/lib/auth";
import { casesScope } from "@/lib/rbac";

// GET /api/cases — List all cases with client and team data
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const cases = await prisma.case.findMany({
      where: casesScope(user),
      include: {
        client: true,
        files: true,
        teamAssignments: {
          include: {
            associate: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(cases);
  } catch (error: any) {
    console.error("GET /api/cases error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch cases" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden - Admin access required" }, { status: 403 });
    }

    let name = "";
    let practiceArea = "";
    let clientName = "";
    let clientEmail = "";
    let clientPhone = "";
    let clientAddress = "";
    let associateId = "";
    let files: File[] = [];

    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      name = formData.get("name") as string || "";
      practiceArea = formData.get("practiceArea") as string || formData.get("type") as string || "";
      clientName = formData.get("clientName") as string || formData.get("client") as string || "";
      clientEmail = formData.get("clientEmail") as string || "";
      clientPhone = formData.get("clientPhone") as string || "";
      clientAddress = formData.get("clientAddress") as string || "";
      associateId = formData.get("associateId") as string || "";
      files = formData.getAll("files") as File[];
    } else {
      const body = await request.json();
      name = body.name || "";
      practiceArea = body.practiceArea || body.type || "";
      clientName = body.clientName || body.client || "";
      clientEmail = body.clientEmail || "";
      clientPhone = body.clientPhone || "";
      clientAddress = body.clientAddress || "";
      associateId = body.associateId || "";
    }

    if (!name || !clientName || !clientEmail || !clientPhone || !clientAddress) {
      return NextResponse.json({ error: "All matter and client details are required" }, { status: 400 });
    }

    // Generate case number: YYYY-XXXX
    const currentYear = new Date().getFullYear().toString();
    const randomSuffix = Math.floor(1000 + Math.random() * 9000).toString();
    const caseNumber = `${currentYear}-${randomSuffix}`;

    // Create or find client
    let client = await prisma.client.findFirst({
      where: { email: clientEmail },
    });

    if (!client) {
      client = await prisma.client.create({
        data: {
          name: clientName,
          email: clientEmail,
          phone: clientPhone,
          address: clientAddress,
        },
      });
    }

    // Create case
    const newCase = await prisma.case.create({
      data: {
        caseNumber,
        name,
        practiceArea: practiceArea || "Civil Litigation",
        clientId: client.id,
        createdById: user.id,
        visibility: "ADMIN_ONLY",
      },
    });

    // Handle initial team assignment
    let assignedAssociate = null;
    if (associateId) {
      assignedAssociate = await prisma.user.findUnique({
        where: { id: associateId },
      });
      if (assignedAssociate) {
        await prisma.caseTeamAssignment.create({
          data: {
            caseId: newCase.id,
            associateId: associateId,
          },
        });
      }
    }

    // Handle file uploads
    const uploadedFileNames: string[] = [];
    if (files.length > 0) {
      const uploadDir = path.join(process.cwd(), "public", "uploads", "cases", newCase.id);
      fs.mkdirSync(uploadDir, { recursive: true });

      for (const file of files) {
        if (file && file.name && file.size > 0) {
          const bytes = await file.arrayBuffer();
          const buffer = Buffer.from(bytes);
          const filePath = path.join(uploadDir, file.name);
          fs.writeFileSync(filePath, buffer);

          await prisma.caseFile.create({
            data: {
              fileName: file.name,
              fileSize: file.size,
              mimeType: file.type || "application/octet-stream",
              filePath: `/uploads/cases/${newCase.id}/${file.name}`,
              caseId: newCase.id,
            },
          });
          uploadedFileNames.push(file.name);
        }
      }
    }

    // Send email notification to client
    const emailSubject = `New Legal Matter Opened: ${name} [${caseNumber}]`;
    const emailBody = `Dear ${clientName},

We are pleased to inform you that a new legal matter has been successfully opened in our system.

Matter Details:
- Case Title: ${name}
- Case Number: ${caseNumber}
- Practice Area: ${practiceArea}
- Date Opened: ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}

${assignedAssociate ? `Assigned Case Team Associate:
- Name: ${assignedAssociate.firstName} ${assignedAssociate.lastName}
- Role: ${assignedAssociate.role}
- Email: ${assignedAssociate.email}
- Phone: ${assignedAssociate.phone}

${assignedAssociate.firstName} ${assignedAssociate.lastName} has been assigned to lead your case team and will be in touch with you shortly.
` : `Assigned Case Team Associate:
- No associate has been assigned to your case team yet. A team member will be assigned shortly and will contact you.
`}
${uploadedFileNames.length > 0 ? `
Uploaded Case Documents:
${uploadedFileNames.map(name => `- ${name}`).join("\n")}
` : ""}
If you have any questions, please feel free to contact our office.

Sincerely,
LexDocx Legal Team`;

    try {
      await sendEmail({
        to: clientEmail,
        subject: emailSubject,
        body: emailBody,
        caseId: newCase.id,
      });
    } catch (emailErr) {
      console.error("Failed to send case open email:", emailErr);
    }

    // Fetch case with full details to return
    const caseResult = await prisma.case.findUnique({
      where: { id: newCase.id },
      include: {
        client: true,
        files: true,
        teamAssignments: {
          include: { associate: true },
        },
      },
    });

    return NextResponse.json(caseResult, { status: 201 });
  } catch (error) {
    console.error("POST /api/cases error:", error);
    return NextResponse.json({ error: "Failed to create case" }, { status: 500 });
  }
}

