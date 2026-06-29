import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

// GET /api/clm/settings/letterhead — Check if custom letterhead exists
export async function GET() {
  try {
    const uploadDir = path.join(process.cwd(), "public", "uploads");
    const filePath = path.join(uploadDir, "letterhead.png");

    if (fs.existsSync(filePath)) {
      return NextResponse.json({
        exists: true,
        url: `/uploads/letterhead.png?t=${Date.now()}`
      });
    }

    return NextResponse.json({ exists: false, url: null });
  } catch (error: any) {
    console.error("GET /api/clm/settings/letterhead error:", error);
    return NextResponse.json({ error: "Failed to check letterhead status" }, { status: 500 });
  }
}

// POST /api/clm/settings/letterhead — Upload/Update custom letterhead
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as Blob | null;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    const uploadDir = path.join(process.cwd(), "public", "uploads");
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filePath = path.join(uploadDir, "letterhead.png");
    fs.writeFileSync(filePath, buffer);

    return NextResponse.json({
      success: true,
      exists: true,
      url: `/uploads/letterhead.png?t=${Date.now()}`
    });
  } catch (error: any) {
    console.error("POST /api/clm/settings/letterhead error:", error);
    return NextResponse.json({ error: "Failed to upload letterhead" }, { status: 500 });
  }
}

// DELETE /api/clm/settings/letterhead — Remove custom letterhead (fallback to default text)
export async function DELETE() {
  try {
    const filePath = path.join(process.cwd(), "public", "uploads", "letterhead.png");

    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return NextResponse.json({ success: true, message: "Custom letterhead removed" });
    }

    return NextResponse.json({ success: true, message: "No custom letterhead existed" });
  } catch (error: any) {
    console.error("DELETE /api/clm/settings/letterhead error:", error);
    return NextResponse.json({ error: "Failed to remove letterhead" }, { status: 500 });
  }
}
