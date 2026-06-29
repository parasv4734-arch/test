import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";

// GET /api/invoices — Fetch all invoices
export async function GET() {
  try {
    const invoices = await prisma.invoice.findMany({
      include: {
        lineItems: true,
        case: true,
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(invoices);
  } catch (error) {
    console.error("GET /api/invoices error:", error);
    return NextResponse.json({ error: "Failed to fetch invoices" }, { status: 500 });
  }
}

// POST /api/invoices — Save/Update a draft invoice
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      invoiceNumber,
      caseId,
      clientName,
      clientEmail,
      billingAddress,
      matterRef,
      paymentTerms,
      globalRate,
      issuedDate,
      status,
      subtotal,
      tax,
      total,
      lineItems,
    } = body;

    if (!invoiceNumber || !clientName || !clientEmail || !issuedDate) {
      return NextResponse.json(
        { error: "Invoice Number, Client Name, Client Email, and Issued Date are required" },
        { status: 400 }
      );
    }

    // Check if invoice already exists
    const existing = await prisma.invoice.findUnique({
      where: { invoiceNumber },
    });

    let invoice;

    if (existing) {
      // Delete old line items first to replace them
      await prisma.invoiceLineItem.deleteMany({
        where: { invoiceId: existing.id },
      });

      // Update invoice and create new line items
      invoice = await prisma.invoice.update({
        where: { id: existing.id },
        data: {
          clientName,
          clientEmail,
          billingAddress,
          matterRef,
          paymentTerms,
          globalRate: parseInt(globalRate) || 450,
          issuedDate,
          status: status || "Draft",
          subtotal: parseFloat(subtotal) || 0,
          tax: parseFloat(tax) || 0,
          total: parseFloat(total) || 0,
          caseId: caseId || null,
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
      // Create new invoice
      invoice = await prisma.invoice.create({
        data: {
          invoiceNumber,
          clientName,
          clientEmail,
          billingAddress,
          matterRef,
          paymentTerms,
          globalRate: parseInt(globalRate) || 450,
          issuedDate,
          status: status || "Draft",
          subtotal: parseFloat(subtotal) || 0,
          tax: parseFloat(tax) || 0,
          total: parseFloat(total) || 0,
          caseId: caseId || null,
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

    return NextResponse.json(invoice);
  } catch (error) {
    console.error("POST /api/invoices error:", error);
    return NextResponse.json({ error: "Failed to save invoice" }, { status: 500 });
  }
}
