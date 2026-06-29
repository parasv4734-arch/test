import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";

// GET /api/emails/settings — Retrieve the global settings
export async function GET() {
  try {
    let settings = await prisma.emailSettings.findUnique({
      where: { id: "default" },
    });

    if (!settings) {
      // Create default if not exists
      settings = await prisma.emailSettings.create({
        data: {
          id: "default",
          signature: "Best regards,\n\n**Marcus Thorne**\nSenior Partner, LexDocx Enterprise Partners\nm.thorne@lexdocx.com | +1 (555) 019-2834",
          defaultFooter: "CONFIDENTIALITY NOTICE: This electronic mail transmission, including any attachments, is intended only for the use of the individual or entity named above. It contains information that is confidential and/or privileged. If you are not the intended recipient, any disclosure, copying, distribution or action taken in reliance on this information is strictly prohibited.",
          autoReplyEnabled: false,
          autoReplySubject: "Automatic Reply: Out of Office",
          autoReplyBody: "Thank you for contacting LexDocx. Our attorneys have received your email. If this is regarding an active litigation matter, we will review and reply within 24 business hours.\n\nFor urgent matters, please call our main office line.",
          gmailConnected: false,
          gmailEmail: "",
          gmailMethod: "OAuth",
          gmailAppPassword: "",
          gmailAccessToken: "",
          gmailRefreshToken: "",
          spamFilterEnabled: false,
          spamFilterKeywords: "",
        },
      });
    }

    return NextResponse.json(settings);
  } catch (error) {
    console.error("GET /api/emails/settings error:", error);
    return NextResponse.json({ error: "Failed to fetch email settings" }, { status: 500 });
  }
}

// POST /api/emails/settings — Save/Update global settings
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { 
      signature, 
      defaultFooter, 
      autoReplyEnabled, 
      autoReplySubject, 
      autoReplyBody,
      gmailConnected,
      gmailEmail,
      gmailMethod,
      gmailAppPassword,
      gmailAccessToken,
      gmailRefreshToken,
      spamFilterEnabled,
      spamFilterKeywords
    } = body;

    const updateData: any = {};
    if (signature !== undefined) updateData.signature = signature;
    if (defaultFooter !== undefined) updateData.defaultFooter = defaultFooter;
    if (autoReplyEnabled !== undefined) updateData.autoReplyEnabled = autoReplyEnabled;
    if (autoReplySubject !== undefined) updateData.autoReplySubject = autoReplySubject;
    if (autoReplyBody !== undefined) updateData.autoReplyBody = autoReplyBody;
    
    if (gmailConnected !== undefined) updateData.gmailConnected = gmailConnected;
    if (gmailEmail !== undefined) updateData.gmailEmail = gmailEmail;
    if (gmailMethod !== undefined) updateData.gmailMethod = gmailMethod;
    if (gmailAppPassword !== undefined) updateData.gmailAppPassword = gmailAppPassword;
    if (gmailAccessToken !== undefined) updateData.gmailAccessToken = gmailAccessToken;
    if (gmailRefreshToken !== undefined) updateData.gmailRefreshToken = gmailRefreshToken;

    if (spamFilterEnabled !== undefined) updateData.spamFilterEnabled = spamFilterEnabled;
    if (spamFilterKeywords !== undefined) updateData.spamFilterKeywords = spamFilterKeywords;

    const settings = await prisma.emailSettings.upsert({
      where: { id: "default" },
      update: updateData,
      create: {
        id: "default",
        signature: signature ?? "",
        defaultFooter: defaultFooter ?? "",
        autoReplyEnabled: autoReplyEnabled ?? false,
        autoReplySubject: autoReplySubject ?? "Automatic Reply: Out of Office",
        autoReplyBody: autoReplyBody ?? "",
        gmailConnected: gmailConnected ?? false,
        gmailEmail: gmailEmail ?? "",
        gmailMethod: gmailMethod ?? "OAuth",
        gmailAppPassword: gmailAppPassword ?? "",
        gmailAccessToken: gmailAccessToken ?? "",
        gmailRefreshToken: gmailRefreshToken ?? "",
        spamFilterEnabled: spamFilterEnabled ?? false,
        spamFilterKeywords: spamFilterKeywords ?? "",
      },
    });

    // Clean up GoogleAccount row if disconnected
    if (gmailConnected === false) {
      try {
        await prisma.googleAccount.delete({
          where: { userId: "default" }
        });
        console.log("[Settings API] Deleted GoogleAccount row on Gmail disconnection.");
      } catch (err) {
        // Ignored if the row doesn't exist
      }
    }

    return NextResponse.json(settings);
  } catch (error) {
    console.error("POST /api/emails/settings error:", error);
    return NextResponse.json({ error: "Failed to update email settings" }, { status: 500 });
  }
}
