import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { sendEmail } from "@/lib/email";
import { googleAuthService } from "@/lib/services/googleAuthService";
import { gmailService } from "@/lib/services/gmailService";

// PATCH /api/emails/[id] — Update isRead, isStarred, isArchived, or send a draft
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { isRead, isStarred, isArchived, status, caseId } = body;

    // Check if email exists
    const existing = await prisma.email.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Email not found" }, { status: 404 });
    }

    let updateData: any = {};
    if (isRead !== undefined) {
      updateData.isRead = isRead;
      updateData.readStatus = isRead;

      // Sync read status back to Gmail if connected
      if (existing.gmailMessageId) {
        try {
          const accessToken = await googleAuthService.getAccessToken("default");
          await gmailService.updateEmailStatus(accessToken, existing.gmailMessageId, isRead);
        } catch (err) {
          console.error(`[PATCH /api/emails/${id}] Failed to sync read status to Gmail:`, err);
        }
      }
    }
    if (isStarred !== undefined) updateData.isStarred = isStarred;
    if (isArchived !== undefined) updateData.isArchived = isArchived;
    if (caseId !== undefined) updateData.caseId = caseId;

    // If the request wants to dispatch a Draft or Scheduled email now
    if (status === "Sent" && (existing.status === "Draft" || existing.status === "Scheduled")) {
      // Dispatch using SMTP (lib/email.ts)
      let dispatchStatus = "Delivered";
      let errorMsg = null;
      try {
        await sendEmail({
          to: existing.to,
          subject: existing.subject,
          body: existing.body,
          skipDbRecord: true,
        });
      } catch (sendErr: any) {
        console.error("SMTP dispatch failed during draft/scheduled send:", sendErr);
        dispatchStatus = "Failed";
        errorMsg = sendErr.message || String(sendErr);
      }

      updateData.status = dispatchStatus;
      updateData.errorMessage = errorMsg;
      updateData.sentAt = new Date();
    } else if (status !== undefined) {
      updateData.status = status;
    }

    const updated = await prisma.email.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("PATCH /api/emails/[id] error:", error);
    return NextResponse.json({ error: "Failed to update email" }, { status: 500 });
  }
}

// DELETE /api/emails/[id] — Delete an email
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // Check if email exists
    const existing = await prisma.email.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Email not found" }, { status: 404 });
    }

    await prisma.email.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/emails/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete email" }, { status: 500 });
  }
}
