import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { sendEmail } from "@/lib/email";

// POST /api/emails/receive-mock — Simulate receiving an email from a client
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { from, subject, body: emailBody, caseId } = body;

    if (!from || !subject || !emailBody) {
      return NextResponse.json({ error: "Missing required fields (from, subject, body)" }, { status: 400 });
    }

    let finalCaseId = caseId || null;

    // Auto-link logic: search for case numbers or titles in the subject/body
    if (!finalCaseId) {
      const cases = await prisma.case.findMany();
      // Scan subject or body for case numbers (e.g. "2024-0892" or "0892")
      for (const c of cases) {
        if (
          subject.toLowerCase().includes(c.caseNumber.toLowerCase()) ||
          emailBody.toLowerCase().includes(c.caseNumber.toLowerCase()) ||
          subject.toLowerCase().includes(c.name.toLowerCase()) ||
          emailBody.toLowerCase().includes(c.name.toLowerCase())
        ) {
          finalCaseId = c.id;
          break;
        }
      }
    }

    // Load email settings to determine recipient
    const settings = await prisma.emailSettings.findUnique({
      where: { id: "default" },
    });
    const recipient = (settings?.gmailConnected && settings?.gmailEmail) ? settings.gmailEmail : "m.thorne@lexdocx.com";

    // 1. Save the incoming email to the database
    const receivedEmail = await prisma.email.create({
      data: {
        from,
        to: recipient,
        subject,
        body: emailBody,
        direction: "Received",
        status: "Delivered",
        isRead: false,
        caseId: finalCaseId,
      },
      include: {
        case: {
          select: {
            id: true,
            name: true,
            caseNumber: true,
          }
        }
      }
    });

    // 2. Auto-reply automation trigger
    let autoReplySent = null;

    if (settings && settings.autoReplyEnabled) {
      // Append signature and footer to auto-reply
      let autoReplyBody = settings.autoReplyBody || "";
      if (settings.signature) {
        autoReplyBody += `\n\n${settings.signature}`;
      }
      if (settings.defaultFooter) {
        autoReplyBody += `\n\n---\n${settings.defaultFooter}`;
      }

      const replySubject = settings.autoReplySubject || `Re: ${subject}`;

      // Create outgoing auto-reply in DB as Sent/Pending
      const outgoingReply = await prisma.email.create({
        data: {
          from: recipient,
          to: from,
          subject: replySubject,
          body: autoReplyBody,
          direction: "Sent",
          status: "Sent",
          isRead: true,
          caseId: finalCaseId,
        }
      });

      // Try sending the reply via SMTP / Mock
      let dispatchStatus = "Delivered";
      let errorMsg = null;
      try {
        await sendEmail({
          to: from,
          subject: replySubject,
          body: autoReplyBody,
        });
      } catch (sendErr: any) {
        console.error("Auto-reply SMTP dispatch failed:", sendErr);
        dispatchStatus = "Failed";
        errorMsg = sendErr.message || String(sendErr);
      }

      // Update outgoing reply in DB
      autoReplySent = await prisma.email.update({
        where: { id: outgoingReply.id },
        data: {
          status: dispatchStatus,
          errorMessage: errorMsg,
        }
      });
    }

    return NextResponse.json({
      success: true,
      receivedEmail,
      autoReplySent,
    }, { status: 201 });
  } catch (error) {
    console.error("POST /api/emails/receive-mock error:", error);
    return NextResponse.json({ error: "Failed to simulate incoming email" }, { status: 500 });
  }
}
