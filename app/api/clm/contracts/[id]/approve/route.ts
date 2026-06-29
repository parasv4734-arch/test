import { NextRequest, NextResponse } from "next/server";
import { verifyAuth, signESignToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";

// POST /api/clm/contracts/[id]/approve — Admin approves and dispatches for e-signing
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Only admins can approve contracts" }, { status: 403 });
    }

    const { id } = await params;
    const cleanId = id.replace(/-/g, "");
    const contracts = await prisma.$queryRawUnsafe(
      `SELECT CAST(id AS TEXT) as id, status, title, counterparty_name, counterparty_email, matter_id FROM clm_contracts WHERE id = ?`, cleanId
    ) as any[];

    if (!contracts || contracts.length === 0) {
      return NextResponse.json({ error: "Contract not found" }, { status: 404 });
    }

    const contract = contracts[0];
    if (contract.status !== "Pending_Partner_Approval") {
      return NextResponse.json(
        { error: `Cannot approve a contract with status: ${contract.status}. Contract must be in Pending_Partner_Approval status.` },
        { status: 400 }
      );
    }

    const esignToken = await signESignToken(cleanId, contract.counterparty_email);
    const now = new Date().toISOString();

    await prisma.$executeRawUnsafe(
      `UPDATE clm_contracts SET status = 'Dispatched_For_Esign', esign_token = ?, is_locked = 1, updated_at = ? WHERE id = ?`,
      esignToken,
      now,
      cleanId
    );

    // Send e-signature invite email to the counterparty
    const appUrl = process.env.FRONTEND_BASE_URL || "http://localhost:3000";
    const signingLink = `${appUrl}/client/sign/${esignToken}`;

    const emailBody = `Dear ${contract.counterparty_name},

The contract agreement titled "${contract.title}" has been reviewed, approved, and issued for signing by LexDocx Law Practice.

Please click the link below to securely view the document and place your electronic signature:
${signingLink}

This secure signature link will expire in 7 days.

Regards,
LexDocx Law Practice`;

    try {
      await sendEmail({
        to: contract.counterparty_email,
        subject: `Your Agreement is Ready for Signature — LexDocx`,
        body: emailBody,
        caseId: contract.matter_id,
      });
    } catch (emailErr) {
      console.error("[Approve Route] Failed to send e-sign email:", emailErr);
    }

    return NextResponse.json({
      success: true,
      esignToken,
      signUrl: `/client/sign/${esignToken}`,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
