import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // Check if case exists
    const existingCase = await prisma.case.findUnique({
      where: { id },
    });

    if (!existingCase) {
      return NextResponse.json({ error: "Case not found" }, { status: 404 });
    }

    const formData = await request.formData();
    const files = formData.getAll("files") as File[];

    if (files.length === 0) {
      return NextResponse.json({ error: "No files provided" }, { status: 400 });
    }

    const uploadDir = path.join(process.cwd(), "public", "uploads", "cases", id);
    fs.mkdirSync(uploadDir, { recursive: true });

    const createdFiles = [];

    for (const file of files) {
      if (file && file.name && file.size > 0) {
        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);
        const filePath = path.join(uploadDir, file.name);
        fs.writeFileSync(filePath, buffer);

        const newFile = await prisma.caseFile.create({
          data: {
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type || "application/octet-stream",
            filePath: `/uploads/cases/${id}/${file.name}`,
            caseId: id,
          },
        });
        createdFiles.push(newFile);
      }
    }

    return NextResponse.json({ success: true, files: createdFiles });
  } catch (error) {
    console.error("POST /api/cases/[id]/files error:", error);
    return NextResponse.json({ error: "Failed to upload files" }, { status: 500 });
  }
}
