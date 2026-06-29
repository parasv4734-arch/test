import { googleAuthService } from "@/lib/services/googleAuthService";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code");

    if (!code) {
      return NextResponse.json({ error: "Missing authorization code" }, { status: 400 });
    }

    await googleAuthService.exchangeCode(code);
    
    // Redirect back to Inbox page
    return NextResponse.redirect(new URL("/inbox", request.url));
  } catch (error: any) {
    console.error("GET /api/auth/google/callback error:", error);
    return NextResponse.json(
      { error: error.message || "OAuth authentication failed" },
      { status: 500 }
    );
  }
}
