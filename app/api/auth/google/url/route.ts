import { googleAuthService } from "@/lib/services/googleAuthService";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const url = googleAuthService.getAuthUrl();
    return NextResponse.json({ url });
  } catch (error) {
    console.error("GET /api/auth/google/url error:", error);
    return NextResponse.json({ error: "Failed to generate OAuth URL" }, { status: 500 });
  }
}
