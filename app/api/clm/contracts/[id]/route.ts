import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";

function serialise(data: any): any {
  return JSON.parse(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? Number(v) : v)));
}

// GET /api/clm/contracts/[id]
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    const { id } = await params;
    const cleanId = id.replace(/-/g, "");

    const contracts = await prisma.$queryRawUnsafe(
      `SELECT CAST(c.id AS TEXT) as id, CAST(c.template_id AS TEXT) as template_id, c.matter_id, c.associate_id, c.title,
              c.counterparty_name, c.counterparty_email, c.status,
              c.document_path, c.pdf_path, c.esign_token, c.suggested_changes, c.filled_variables_json,
              c.is_locked, CAST(c.created_at AS TEXT) as created_at, CAST(c.updated_at AS TEXT) as updated_at, CAST(c.executed_at AS TEXT) as executed_at,
              t.name as template_name, t.category as template_category, t.body_template,
              m.name as matter_name, m.practiceArea as matter_practice_area,
              m.caseNumber as matter_case_number,
              u.firstName as associate_first_name, u.lastName as associate_last_name,
              u.email as associate_email
       FROM clm_contracts c
       LEFT JOIN clm_contract_templates t ON c.template_id = t.id
       LEFT JOIN "Case" m ON c.matter_id = m.id
       LEFT JOIN "User" u ON c.associate_id = u.id
       WHERE c.id = ?`,
      cleanId
    ) as any[];

    if (!contracts || contracts.length === 0) {
      return NextResponse.json({ error: "Contract not found" }, { status: 404 });
    }

    const contract = contracts[0];

    // Parse filled_variables_json if returned as string from raw query
    if (typeof contract.filled_variables_json === "string") {
      try {
        contract.filled_variables_json = JSON.parse(contract.filled_variables_json);
      } catch {}
    }

    if (user.role !== "ADMIN" && contract.associate_id !== user.id) {
      const assignments = await prisma.$queryRawUnsafe(
        `SELECT id FROM CaseTeamAssignment WHERE caseId = ? AND associateId = ? AND revokedAt IS NULL`,
        contract.matter_id, user.id
      ) as any[];
      if (!assignments || assignments.length === 0) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    return NextResponse.json(serialise(contract));
  } catch (error: any) {
    console.error("GET /api/clm/contracts/[id] error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// PATCH /api/clm/contracts/[id]
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    const { id } = await params;
    const cleanId = id.replace(/-/g, "");
    const body = await request.json();

    const existing = await prisma.$queryRawUnsafe(
      `SELECT CAST(id AS TEXT) as id, associate_id, status, matter_id FROM clm_contracts WHERE id = ?`, cleanId
    ) as any[];

    if (!existing || existing.length === 0) {
      return NextResponse.json({ error: "Contract not found" }, { status: 404 });
    }

    if (user.role !== "ADMIN" && (existing[0] as any).associate_id !== user.id) {
      const assignments = await prisma.$queryRawUnsafe(
        `SELECT id FROM CaseTeamAssignment WHERE caseId = ? AND associateId = ? AND revokedAt IS NULL`,
        (existing[0] as any).matter_id, user.id
      ) as any[];
      if (!assignments || assignments.length === 0) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const updates: string[] = [];
    const values: any[] = [];
    const now = new Date().toISOString();

    if (body.status !== undefined) {
      updates.push("status = ?");
      values.push(body.status);
      if (body.status === "Executed") {
        updates.push("executed_at = ?");
        values.push(now);
      }
    }
    if (body.documentPath !== undefined) {
      updates.push("document_path = ?");
      values.push(body.documentPath);
    }
    if (body.isLocked !== undefined) {
      updates.push("is_locked = ?");
      values.push(body.isLocked ? 1 : 0);
    }
    if (body.esignToken !== undefined) {
      updates.push("esign_token = ?");
      values.push(body.esignToken);
    }
    if (body.title !== undefined) {
      updates.push("title = ?");
      values.push(body.title);
    }
    if (body.counterpartyName !== undefined) {
      updates.push("counterparty_name = ?");
      values.push(body.counterpartyName);
    }
    if (body.counterpartyEmail !== undefined) {
      updates.push("counterparty_email = ?");
      values.push(body.counterpartyEmail);
    }
    if (body.variables !== undefined) {
      updates.push("filled_variables_json = ?");
      values.push(JSON.stringify(body.variables));
    }
    if (body.templateId !== undefined) {
      updates.push("template_id = ?");
      values.push(body.templateId || null);
    }
    if (body.matterId !== undefined) {
      updates.push("matter_id = ?");
      values.push(body.matterId);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    updates.push("updated_at = ?");
    values.push(now);
    values.push(cleanId);

    await prisma.$executeRawUnsafe(
      `UPDATE clm_contracts SET ${updates.join(", ")} WHERE id = ?`,
      ...values
    );

    const updated = await prisma.$queryRawUnsafe(
      `SELECT CAST(id AS TEXT) as id, title, status, document_path, is_locked, CAST(created_at AS TEXT) as created_at, CAST(updated_at AS TEXT) as updated_at
       FROM clm_contracts WHERE id = ?`, cleanId
    ) as any[];

    return NextResponse.json(serialise(updated[0]));
  } catch (error: any) {
    console.error("PATCH /api/clm/contracts/[id] error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// POST /api/clm/contracts/[id]
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (id === "upload-draft") {
      await verifyAuth(request);
      const formData = await request.formData();

      const backendRes = await fetch("http://127.0.0.1:8000/contracts/upload-draft", {
        method: "POST",
        headers: { Authorization: request.headers.get("Authorization") || "" },
        body: formData,
      });

      const data = await backendRes.json().catch(() => ({}));

      if (!backendRes.ok) {
        return NextResponse.json(
          { error: data.detail || "Upload or text extraction failed." },
          { status: backendRes.status }
        );
      }

      return NextResponse.json(data);
    }

    return NextResponse.json({ error: "Method Not Allowed" }, { status: 405 });
  } catch (error: any) {
    console.error("POST /api/clm/contracts/[id] error:", error);
    return NextResponse.json(
      { error: "AI review engine is offline. Please make sure the backend server is running." },
      { status: 503 }
    );
  }
}

// DELETE /api/clm/contracts/[id]
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(request);
    const { id } = await params;
    const cleanId = id.replace(/-/g, "");

    const existing = await prisma.$queryRawUnsafe(
      `SELECT CAST(id AS TEXT) as id, associate_id FROM clm_contracts WHERE id = ?`, cleanId
    ) as any[];

    if (!existing || existing.length === 0) {
      return NextResponse.json({ error: "Contract not found" }, { status: 404 });
    }
    if (user.role !== "ADMIN" && (existing[0] as any).associate_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.$executeRawUnsafe(`DELETE FROM clm_contracts WHERE id = ?`, cleanId);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE /api/clm/contracts/[id] error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
