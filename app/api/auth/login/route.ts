import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { signLocalToken } from "@/lib/auth";
import bcrypt from "bcryptjs";

export async function POST(request: NextRequest) {
  try {
    const { username, password } = await request.json();

    if (!username || !password) {
      return NextResponse.json({ error: "Username and password are required" }, { status: 400 });
    }

    // Find user by corporateUsername or email
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { corporateUsername: username },
          { email: username }
        ]
      }
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Invalid credentials or inactive account" }, { status: 401 });
    }

    // Check password
    if (!user.hashedPassword) {
      return NextResponse.json({ error: "Authentication method not supported for this account" }, { status: 401 });
    }

    const isMatch = await bcrypt.compare(password, user.hashedPassword);
    if (!isMatch) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    // Generate local JWT token
    const token = await signLocalToken({
      userId: user.id,
      email: user.email,
      role: user.role
    });

    return NextResponse.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        corporateUsername: user.corporateUsername,
        role: user.role,
        title: user.title,
        practiceArea: user.practiceArea,
        avatar: user.avatar,
        isTemporaryPassword: user.isTemporaryPassword
      }
    });
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
