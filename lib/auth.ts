import { NextRequest } from "next/server";
import { SignJWT, jwtVerify, importSPKI } from "jose";
import { prisma } from "./db";

const LOCAL_JWT_SECRET = process.env.JWT_SECRET || "lexdocx-local-jwt-secret-key-1234567890-secure-key";
const localSecret = new TextEncoder().encode(LOCAL_JWT_SECRET);

export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  [key: string]: any;
}

/**
 * Signs a local JWT token (HS256) for developers or local fallbacks.
 */
export async function signLocalToken(payload: JWTPayload): Promise<string> {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(localSecret);
}

/**
 * Decodes and verifies a local JWT token.
 */
export async function verifyLocalToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, localSecret);
  return payload as unknown as JWTPayload;
}

/**
 * Decodes and verifies a Stitch-issued JWT token (RS256).
 */
export async function verifyStitchToken(token: string): Promise<any> {
  const publicKeyPem = process.env.STITCH_PUBLIC_KEY;
  const appId = process.env.STITCH_APP_ID;
  const projectId = process.env.STITCH_PROJECT_ID || "17397635443448735608";

  // If no public key is configured, decode without signature verification for development ease
  if (!publicKeyPem) {
    const parts = token.split(".");
    if (parts.length !== 3) {
      throw new Error("Invalid JWT format");
    }
    const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf-8"));
    return payload;
  }

  // Real RS256 Stitch public key verification
  try {
    const publicKey = await importSPKI(publicKeyPem, "RS256");
    const { payload } = await jwtVerify(token, publicKey, {
      audience: appId,
    });

    // Check project binding
    const payloadProjectId = payload.project_id || payload.projectId || (payload.custom_data as any)?.project_id;
    if (payloadProjectId !== projectId) {
      throw new Error("Token does not belong to LEXDOCX Stitch project.");
    }

    return payload;
  } catch (err: any) {
    throw new Error(`Stitch token validation failed: ${err.message}`);
  }
}

/**
 * Main verification middleware function for Next.js API Routes.
 * Extracts Bearer token, determines if it is Stitch or local, and retrieves the User.
 */
export async function verifyAuth(req: NextRequest) {
  let token = "";
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  } else {
    const queryToken = req.nextUrl.searchParams.get("token");
    if (queryToken) {
      token = queryToken;
    }
  }

  if (!token) {
    throw new Error("Authentication failed: Missing or invalid Authorization header or token query parameter");
  }

  let userId: string | null = null;
  let email: string | null = null;
  let isStitch = false;

  try {
    // Determine token type: Stitch JWTs typically have long payloads and are RS256 signed.
    // Let's attempt to verify locally first. If that fails, try Stitch.
    try {
      const decodedLocal = await verifyLocalToken(token);
      userId = decodedLocal.userId;
      email = decodedLocal.email;
    } catch {
      // Not a local token or invalid. Let's try Stitch.
      const decodedStitch = await verifyStitchToken(token);
      isStitch = true;
      // Stitch tokens usually map identity via the sub claim
      userId = decodedStitch.sub || null;
      email = decodedStitch.email || (decodedStitch.custom_data as any)?.email || null;
    }

    if (!userId && !email) {
      throw new Error("Could not extract user identity from token");
    }

    // Resolve user from DB
    let user = null;
    if (isStitch && userId) {
      // Try to find user by stitchUserId
      user = await prisma.user.findUnique({
        where: { stitchUserId: userId },
      });
    }

    // Fallback: search by corporate username or email
    if (!user && email) {
      user = await prisma.user.findUnique({
        where: { email },
      });
    }

    if (!user) {
      throw new Error("User not found in system");
    }

    if (!user.isActive) {
      throw new Error("User account is inactive");
    }

    return user;
  } catch (err: any) {
    throw new Error(`Authentication failed: ${err.message}`);
  }
}

/**
 * Signs a 7-day JWT token for client e-signature access.
 */
export async function signESignToken(contractId: string, counterpartyEmail: string): Promise<string> {
  return await new SignJWT({
    contractId,
    counterpartyEmail,
    role: "Client",
    type: "esign"
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(localSecret);
}
