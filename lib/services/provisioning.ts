import { prisma } from "../db";
import { sendEmail } from "../email";
import bcrypt from "bcryptjs";

interface ProvisionParams {
  firstName: string;
  lastName: string;
  personalEmail: string;
  title: string;
  practiceArea: string;
  phone: string;
  adminId: string;
}

/**
 * Formats name to corporate username: {firstname}{4-digit number}
 * e.g., elisa1234
 */
function generateUsername(firstName: string): string {
  const cleanName = firstName.toLowerCase().replace(/[^a-z]/g, "") || "user";
  const randomDigits = Math.floor(1000 + Math.random() * 9000).toString(); // 4 digits
  return `${cleanName}${randomDigits}`;
}

/**
 * Generates a temporary password in the format: {firstname}{3-digit number}
 * e.g., elisa123
 */
function generateTempPassword(firstName: string): string {
  const cleanName = firstName.toLowerCase().replace(/[^a-z]/g, "") || "user";
  const randomDigits = Math.floor(100 + Math.random() * 900).toString(); // 3 digits
  return `${cleanName}${randomDigits}`;
}

export async function provisionAssociate({
  firstName,
  lastName,
  personalEmail,
  title,
  practiceArea,
  phone,
  adminId
}: ProvisionParams) {
  // 1. Generate unique corporate username with collision checks (up to 5 attempts)
  let username = "";
  for (let i = 0; i < 5; i++) {
    username = generateUsername(firstName);
    const existing = await prisma.user.findUnique({
      where: { corporateUsername: username }
    });
    if (!existing) break;
  }

  if (!username) {
    throw new Error("Username collision after 5 attempts");
  }

  // 2. Generate secure temporary password
  const tempPassword = generateTempPassword(firstName);

  // 3. Hash password
  const hashedPassword = await bcrypt.hash(tempPassword, 10);

  const emailDomain = process.env.FIRM_EMAIL_DOMAIN || "lexdocx.com";
  const corporateEmail = `${username}@${emailDomain}`;
  const defaultAvatar = "https://lh3.googleusercontent.com/aida-public/AB6AXuAZQXwLhsWKcvbdt7dgBTRv376jHzdO9jAGlNIVvW8QKuMZ_1p4NlRA0tOH8qho2hcf1O0Sjy_aAoc8e01QpxnfmPrrIiynUiFYuRhhwvCSzEP1DwF2SdhL4sCtXaRJJWEbm7U7B4fgf51rP2v8PeRBiPDG8wOpvNY68v7a_GRytTmUkcxK-WEMUO7g2Jlh9hQBaa3dou42GA0boxSYubLgnLBLfRgKpD1l_KeTds8-3ytlGDYSLGVX2CuJg2go0t7RQozWq8StNonn";

  // 4. Save User record
  const newUser = await prisma.user.create({
    data: {
      email: corporateEmail,
      personalEmail,
      firstName,
      lastName,
      corporateUsername: username,
      role: "ASSOCIATE",
      title,
      practiceArea,
      phone,
      avatar: defaultAvatar,
      hashedPassword,
      isTemporaryPassword: true,
      createdByAdminId: adminId,
      isActive: true,
      stitchUserId: `stitch_${username}`
    }
  });

  // 5. Fire onboarding email asynchronously (does not block API response)
  const loginUrl = process.env.NEXT_PUBLIC_LOGIN_URL || "http://localhost:3000/login";
  const emailSubject = "LexDocx — Your Account Credentials";
  const emailBody = `Dear ${firstName} ${lastName},

Welcome to LexDocx! Your account has been successfully provisioned by the administrator.

Use these credentials to log in for the first time:

Portal: ${loginUrl}
Corporate Email: ${corporateEmail}
Temporary Password: ${tempPassword}

⚠️ For security reasons, you must change this password upon your first login.

This email is confidential and intended solely for the recipient. Do not forward.

Sincerely,
LexDocx Legal Admin Team`;

  sendEmail({
    to: personalEmail,
    subject: emailSubject,
    body: emailBody,
    skipDbRecord: false
  }).catch((err) => {
    console.error("[Provisioning Service] Async onboarding email dispatch failed:", err);
  });

  return newUser;
}
