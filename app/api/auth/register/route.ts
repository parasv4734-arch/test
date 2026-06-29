import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";

export async function POST(request: NextRequest) {
  try {
    const { email, firstName, lastName, corporateUsername, password, title } = await request.json();

    if (!email || !firstName || !lastName || !corporateUsername || !password || !title) {
      return NextResponse.json({ error: "All registration fields are required" }, { status: 400 });
    }

    // Check if email or username already exists
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email },
          { corporateUsername }
        ]
      }
    });

    if (existingUser) {
      return NextResponse.json({ error: "Corporate username or email is already registered" }, { status: 400 });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user in the database. Since they are setting their title to Senior Partner or Junior Partner, role is ADMIN.
    const user = await prisma.user.create({
      data: {
        email,
        firstName,
        lastName,
        corporateUsername,
        hashedPassword,
        role: "ADMIN",
        title,
        isTemporaryPassword: false, // Self-registered users set their own password
        isActive: true
      }
    });

    return NextResponse.json({
      message: "User registered successfully",
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        corporateUsername: user.corporateUsername,
        role: user.role,
        title: user.title
      }
    });
  } catch (error) {
    console.error("POST /api/auth/register error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
