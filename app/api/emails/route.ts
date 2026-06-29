import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { sendEmail } from "@/lib/email";
import { googleAuthService } from "@/lib/services/googleAuthService";
import { gmailService } from "@/lib/services/gmailService";

// GET /api/emails — Fetch emails by folder, case, or search query
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const threadId = searchParams.get("threadId");
    const subject = searchParams.get("subject");

    // Thread Conversation View query fallback
    if ((threadId && threadId !== "null" && threadId !== "") || subject) {
      let threadWhere: any = {};
      if (threadId && threadId !== "null" && threadId !== "") {
        threadWhere.threadId = threadId;
      } else if (subject) {
        const cleanSubject = subject.replace(/^(Re|Fwd|Fw):\s*/i, "").trim();
        threadWhere.subject = { contains: cleanSubject };
      }

      const threadEmails = await prisma.email.findMany({
        where: threadWhere,
        include: {
          case: {
            select: {
              id: true,
              name: true,
              caseNumber: true,
            }
          }
        },
        orderBy: { sentAt: "asc" },
      });
      return NextResponse.json(threadEmails);
    }

    const folder = searchParams.get("folder") || "inbox"; // inbox, sent, drafts, scheduled, archive, starred
    const caseId = searchParams.get("caseId");
    const search = searchParams.get("search");

    // Retrieve email settings to check connected Gmail account
    const settings = await prisma.emailSettings.findUnique({
      where: { id: "default" },
    });
    const isConnected = settings?.gmailConnected;
    const gmailEmail = settings?.gmailEmail;

    let whereClause: any = {};

    // Filter by case
    if (caseId) {
      whereClause.caseId = caseId;
    }

    // Filter by folder / status / direction, scoped to connected Gmail if active
    if (isConnected && gmailEmail) {
      const gmailEmailLower = gmailEmail.toLowerCase();
      if (folder === "inbox") {
        whereClause.direction = "Received";
        whereClause.isArchived = false;
        whereClause.OR = [
          { to: { contains: gmailEmailLower } },
          { receiver: { contains: gmailEmailLower } }
        ];
      } else if (folder === "sent") {
        whereClause.direction = "Sent";
        whereClause.status = { in: ["Delivered", "Failed"] };
        whereClause.isArchived = false;
        whereClause.OR = [
          { from: { contains: gmailEmailLower } },
          { sender: { contains: gmailEmailLower } }
        ];
      } else if (folder === "drafts") {
        whereClause.status = "Draft";
        whereClause.isArchived = false;
        whereClause.OR = [
          { from: { contains: gmailEmailLower } },
          { sender: { contains: gmailEmailLower } }
        ];
      } else if (folder === "scheduled") {
        whereClause.status = "Scheduled";
        whereClause.isArchived = false;
        whereClause.OR = [
          { from: { contains: gmailEmailLower } },
          { sender: { contains: gmailEmailLower } }
        ];
      } else if (folder === "archive") {
        whereClause.isArchived = true;
        whereClause.OR = [
          { to: { contains: gmailEmailLower } },
          { receiver: { contains: gmailEmailLower } },
          { from: { contains: gmailEmailLower } },
          { sender: { contains: gmailEmailLower } }
        ];
      } else if (folder === "starred") {
        whereClause.isStarred = true;
        whereClause.isArchived = false;
        whereClause.OR = [
          { to: { contains: gmailEmailLower } },
          { receiver: { contains: gmailEmailLower } },
          { from: { contains: gmailEmailLower } },
          { sender: { contains: gmailEmailLower } }
        ];
      }
    } else {
      // Default behavior when Gmail is not connected
      if (folder === "inbox") {
        whereClause.direction = "Received";
        whereClause.isArchived = false;
      } else if (folder === "sent") {
        whereClause.direction = "Sent";
        whereClause.status = { in: ["Delivered", "Failed"] };
        whereClause.isArchived = false;
      } else if (folder === "drafts") {
        whereClause.status = "Draft";
        whereClause.isArchived = false;
      } else if (folder === "scheduled") {
        whereClause.status = "Scheduled";
        whereClause.isArchived = false;
      } else if (folder === "archive") {
        whereClause.isArchived = true;
      } else if (folder === "starred") {
        whereClause.isStarred = true;
        whereClause.isArchived = false;
      }
    }

    // Search query
    if (search && search.trim() !== "") {
      const searchLower = search.toLowerCase();
      whereClause.AND = [
        ...(whereClause.AND || []),
        {
          OR: [
            { subject: { contains: searchLower } },
            { body: { contains: searchLower } },
            { from: { contains: searchLower } },
            { to: { contains: searchLower } },
          ]
        }
      ];
    }

    // Filter out emails that are not related to a Case/Matter or an Invoice (Spam Filter) - Conditional
    if (settings?.spamFilterEnabled) {
      const invoices = await prisma.invoice.findMany({ select: { invoiceNumber: true } });
      const invoiceNumbers = invoices.map(i => i.invoiceNumber).filter(Boolean);

      const customKeywords = settings.spamFilterKeywords
        ? settings.spamFilterKeywords.split(",").map(k => k.trim()).filter(Boolean)
        : [];

      whereClause.AND = [
        ...(whereClause.AND || []),
        {
          OR: [
            { caseId: { not: null } },
            ...invoiceNumbers.flatMap(num => [
              { subject: { contains: num } },
              { body: { contains: num } }
            ]),
            ...customKeywords.flatMap(kw => [
              { subject: { contains: kw } },
              { body: { contains: kw } }
            ]),
            { subject: { contains: "INV-" } },
            { body: { contains: "INV-" } },
            { subject: { contains: "invoice" } },
            { body: { contains: "invoice" } },
            { subject: { contains: "billing" } },
            { body: { contains: "billing" } },
            { subject: { contains: "payment" } },
            { body: { contains: "payment" } },
            { subject: { contains: "retainer" } },
            { body: { contains: "retainer" } },
          ]
        }
      ];
    }

    const emails = await prisma.email.findMany({
      where: whereClause,
      include: {
        case: {
          select: {
            id: true,
            name: true,
            caseNumber: true,
          }
        }
      },
      orderBy: { sentAt: "desc" },
    });

    return NextResponse.json(emails);
  } catch (error) {
    console.error("GET /api/emails error:", error);
    return NextResponse.json({ error: "Failed to fetch emails" }, { status: 500 });
  }
}

// POST /api/emails — Send email, save draft, or schedule email
export async function POST(request: NextRequest) {
  try {
    const bodyJson = await request.json();
    const { to, subject, body, status, scheduledFor, caseId, from, signature, disclaimer, threadId: replyThreadId, parentMessageId: replyParentMessageId } = bodyJson;

    if (!to || !subject || !body) {
      return NextResponse.json({ error: "Missing required fields (to, subject, body)" }, { status: 400 });
    }

    // Get Signature, Footer, and Connected Gmail Settings
    const settings = await prisma.emailSettings.findUnique({
      where: { id: "default" }
    });

    const defaultFrom = (settings?.gmailConnected && settings?.gmailEmail) ? settings.gmailEmail : "m.thorne@lexdocx.com";
    const sender = from || defaultFrom;
    const emailStatus = status || "Sent"; // Draft, Scheduled, Sent

    let finalBody = body;
    let emailRecord;

    const activeSignature = signature !== undefined ? signature : (settings?.signature || "");
    const activeDisclaimer = disclaimer !== undefined ? disclaimer : (settings?.defaultFooter || "");

    if (emailStatus === "Sent") {
      // Append signature & footer if they are set
      if (activeSignature && !body.includes(activeSignature)) {
        finalBody += `\n\n${activeSignature}`;
      }
      if (activeDisclaimer && !body.includes(activeDisclaimer)) {
        finalBody += `\n\n---\n${activeDisclaimer}`;
      }

      // 1. Create a pending email record in DB
      emailRecord = await prisma.email.create({
        data: {
          from: sender,
          to,
          subject,
          body: finalBody,
          direction: "Sent",
          status: "Sent",
          isRead: true,
          caseId: caseId || null,
          sender,
          receiver: to,
          date: new Date(),
          readStatus: true,
          threadId: replyThreadId || null,
        }
      });

      // 2. Dispatch the email using Gmail REST API (if OAuth is active) or Nodemailer SMTP fallback
      let dispatchStatus = "Delivered";
      let errorMsg = null;
      let gmailMessageId = null;
      let threadId = replyThreadId || null;

      if (settings?.gmailConnected && settings?.gmailMethod === "OAuth") {
        try {
          const accessToken = await googleAuthService.getAccessToken("default");
          const sent = await gmailService.sendEmail(accessToken, to, subject, finalBody, replyThreadId, replyParentMessageId);
          gmailMessageId = sent.gmailMessageId;
          threadId = sent.threadId;
        } catch (sendErr: any) {
          console.error("Gmail API dispatch failed:", sendErr);
          dispatchStatus = "Failed";
          errorMsg = sendErr.message || String(sendErr);
        }
      } else {
        try {
          await sendEmail({
            to,
            subject,
            body: finalBody,
            skipDbRecord: true,
          });
        } catch (sendErr: any) {
          console.error("SMTP dispatch failed during composition:", sendErr);
          dispatchStatus = "Failed";
          errorMsg = sendErr.message || String(sendErr);
        }
      }

      // 3. Update the record
      emailRecord = await prisma.email.update({
        where: { id: emailRecord.id },
        data: {
          status: dispatchStatus,
          errorMessage: errorMsg,
          gmailMessageId,
          threadId,
        }
      });
    } else if (emailStatus === "Scheduled") {
      if (!scheduledFor) {
        return NextResponse.json({ error: "Scheduled send requires scheduledFor date" }, { status: 400 });
      }

      if (activeSignature && !body.includes(activeSignature)) {
        finalBody += `\n\n${activeSignature}`;
      }
      if (activeDisclaimer && !body.includes(activeDisclaimer)) {
        finalBody += `\n\n---\n${activeDisclaimer}`;
      }

      emailRecord = await prisma.email.create({
        data: {
          from: sender,
          to,
          subject,
          body: finalBody,
          direction: "Sent",
          status: "Scheduled",
          isRead: true,
          scheduledFor: new Date(scheduledFor),
          caseId: caseId || null,
          sender,
          receiver: to,
          date: new Date(),
          readStatus: true,
          threadId: replyThreadId || null,
        }
      });
    } else {
      // Draft
      emailRecord = await prisma.email.create({
        data: {
          from: sender,
          to,
          subject,
          body: finalBody,
          direction: "Sent",
          status: "Draft",
          isRead: true,
          caseId: caseId || null,
          sender,
          receiver: to,
          date: new Date(),
          readStatus: true,
          threadId: replyThreadId || null,
        }
      });
    }

    return NextResponse.json(emailRecord, { status: 201 });
  } catch (error) {
    console.error("POST /api/emails error:", error);
    return NextResponse.json({ error: "Failed to process email" }, { status: 500 });
  }
}
