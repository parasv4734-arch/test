import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { sendEmail } from "@/lib/email";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      invoiceNumber,
      clientName,
      clientEmail,
      pdfBase64,
      caseId,
      billingAddress,
      matterRef,
      paymentTerms,
      globalRate,
      issuedDate,
      subtotal,
      tax,
      total,
      lineItems,
    } = body;

    if (!invoiceNumber || !clientName || !clientEmail || !pdfBase64) {
      return NextResponse.json(
        { error: "Invoice Number, Client Name, Client Email, and PDF data are required" },
        { status: 400 }
      );
    }

    // 1. Decode PDF base64 and save to disk
    // The pdfBase64 is a data URI: "data:application/pdf;filename=INV-2023-4208_Client.pdf;base64,JVBERi..."
    const base64Data = pdfBase64.replace(/^data:application\/pdf;.*base64,/, "").replace(/^data:application\/pdf;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");

    const sentInvoicesDir = path.join(process.cwd(), "public", "sent-invoices");
    fs.mkdirSync(sentInvoicesDir, { recursive: true });

    const safeInvoiceName = invoiceNumber.replace(/[^a-zA-Z0-9-_]/g, "_");
    const pdfFileName = `${safeInvoiceName}.pdf`;
    const pdfFilePath = path.join(sentInvoicesDir, pdfFileName);
    fs.writeFileSync(pdfFilePath, buffer);

    const relativePdfPath = `/sent-invoices/${pdfFileName}`;
    console.log(`[Invoice Approve] Saved PDF to: ${pdfFilePath}`);

    // 2. Save/Update Invoice in the database with status = "Approved"
    const existing = await prisma.invoice.findUnique({
      where: { invoiceNumber },
    });

    let invoice;
    const invoiceData = {
      clientName,
      clientEmail,
      billingAddress: billingAddress || "",
      matterRef: matterRef || "",
      paymentTerms: paymentTerms || "",
      globalRate: parseInt(globalRate) || 450,
      issuedDate: issuedDate || "",
      status: "Approved",
      subtotal: parseFloat(subtotal) || 0,
      tax: parseFloat(tax) || 0,
      total: parseFloat(total) || 0,
      pdfPath: relativePdfPath,
      caseId: caseId || null,
    };

    if (existing) {
      // Clear existing line items first
      await prisma.invoiceLineItem.deleteMany({
        where: { invoiceId: existing.id },
      });

      invoice = await prisma.invoice.update({
        where: { id: existing.id },
        data: {
          ...invoiceData,
          lineItems: {
            create: (lineItems || []).map((item: any) => ({
              code: item.code || "MISC",
              description: item.description || "",
              hours: String(item.hours || "0"),
              rate: parseInt(item.rate) || 450,
              amount: parseFloat(item.amount) || 0,
            })),
          },
        },
        include: {
          lineItems: true,
        },
      });
    } else {
      invoice = await prisma.invoice.create({
        data: {
          invoiceNumber,
          ...invoiceData,
          lineItems: {
            create: (lineItems || []).map((item: any) => ({
              code: item.code || "MISC",
              description: item.description || "",
              hours: String(item.hours || "0"),
              rate: parseInt(item.rate) || 450,
              amount: parseFloat(item.amount) || 0,
            })),
          },
        },
        include: {
          lineItems: true,
        },
      });
    }

    // 3. Send email to client with PDF attachment
    const emailSubject = `Invoice Dispatched: #${invoiceNumber} - LexDocx Legal`;
    const emailBody = `Dear ${clientName},

Please find attached your invoice #${invoiceNumber} for legal services provided.

Summary of Invoice:
- Invoice Number: #${invoiceNumber}
- Matter Reference: ${matterRef || "N/A"}
- Issued Date: ${issuedDate}
- Total Due: $${parseFloat(total).toFixed(2)}

Payment Terms:
${paymentTerms}

The invoice PDF document is attached to this email for your records. If you have any billing queries, please reply directly to this message.

Thank you for your business.

Sincerely,
LexDocx Legal Billing Department`;

    try {
      await sendEmail({
        to: clientEmail,
        subject: emailSubject,
        body: emailBody,
        attachment: {
          filename: pdfFileName,
          path: pdfFilePath,
          content: buffer,
          contentType: "application/pdf",
        },
        caseId: caseId || null,
      });
    } catch (emailErr) {
      console.error("[Invoice Approve] Email dispatch error:", emailErr);
    }

    return NextResponse.json({ success: true, invoice });
  } catch (error) {
    console.error("POST /api/invoices/approve error:", error);
    return NextResponse.json({ error: "Failed to approve and send invoice" }, { status: 500 });
  }
}
