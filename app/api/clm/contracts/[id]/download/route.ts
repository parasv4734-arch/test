import { NextRequest, NextResponse } from "next/server";
import { verifyAuth, verifyLocalToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import fs from "fs";
import path from "path";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const cleanId = id.replace(/-/g, "");
    let isClientESign = false;
    let user = null;

    // Check for token in Authorization header or query parameter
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

    if (token) {
      try {
        const decoded = await verifyLocalToken(token);
        if (decoded && decoded.type === "esign" && decoded.contractId.replace(/-/g, "") === cleanId) {
          isClientESign = true;
        }
      } catch (e) {
        // Ignore and fall back to verifyAuth
      }
    }

    if (!isClientESign) {
      user = await verifyAuth(request);
    }

    // Fetch contract from SQLite via queryRawUnsafe to check access
    const contracts = await prisma.$queryRawUnsafe(
      `SELECT CAST(id AS TEXT) as id, title, document_path, pdf_path, associate_id, matter_id FROM clm_contracts WHERE id = ?`,
      cleanId
    ) as any[];

    if (!contracts || contracts.length === 0) {
      return NextResponse.json({ error: "Contract not found" }, { status: 404 });
    }

    const contract = contracts[0];

    // Enforce RBAC ownership / assigned access for Associate users
    if (!isClientESign && user) {
      if (user.role !== "ADMIN" && contract.associate_id !== user.id) {
        const assignments = await prisma.$queryRawUnsafe(
          `SELECT id FROM CaseTeamAssignment WHERE caseId = ? AND associateId = ? AND revokedAt IS NULL`,
          contract.matter_id, user.id
        ) as any[];
        if (!assignments || assignments.length === 0) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    }

    const rawPath = contract.pdf_path || contract.document_path;
    if (!rawPath) {
      return NextResponse.json({ error: "Contract file path not specified" }, { status: 404 });
    }

    // Normalize path by replacing backslashes and removing relative prefixes
    const cleanPath = rawPath.replace(/\\/g, "/").replace(/^\//, "");
    
    // Set up search directories for finding the file
    const possiblePaths = [
      path.join(process.cwd(), "public", cleanPath),
      path.join(process.cwd(), cleanPath),
      path.join(process.cwd(), "backend", cleanPath),
      path.join(process.cwd(), "backend/media", cleanPath.replace(/^media\//, "")),
      path.join(process.cwd(), "public/contracts", path.basename(cleanPath))
    ];

    let filePath = "";
    for (const p of possiblePaths) {
      if (fs.existsSync(p) && !fs.statSync(p).isDirectory()) {
        filePath = p;
        break;
      }
    }

    if (!filePath) {
      return NextResponse.json({ 
        error: "Contract document file could not be found on server disk.",
        searched: possiblePaths.map(p => path.relative(process.cwd(), p))
      }, { status: 404 });
    }

    const fileBuffer = fs.readFileSync(filePath);
    const mediaType = filePath.endsWith(".pdf") 
      ? "application/pdf" 
      : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    
    const ext = filePath.endsWith(".pdf") ? "pdf" : "docx";
    const safeTitle = (contract.title || "contract").replace(/[^a-zA-Z0-9]/g, "_");

    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": mediaType,
        "Content-Disposition": `attachment; filename="${safeTitle}_executed.${ext}"`
      }
    });

  } catch (error: any) {
    console.error("GET /api/clm/contracts/[id]/download error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to download contract" },
      { status: error.message?.includes("Authentication") ? 401 : 500 }
    );
  }
}
