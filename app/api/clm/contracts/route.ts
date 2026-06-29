import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Serialise BigInt values (SQLite INTEGER → Prisma BigInt) to numbers */
function serialise(data: any): any {
  return JSON.parse(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? Number(v) : v)));
}

// GET /api/clm/contracts — List all contracts for the current user
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const { searchParams } = new URL(request.url);
    const matterId = searchParams.get("matter_id");

    const baseSelect = `
      SELECT 
        CAST(c.id AS TEXT) as id, CAST(c.template_id AS TEXT) as template_id, c.matter_id, c.associate_id, c.title,
        c.counterparty_name, c.counterparty_email, c.status,
        c.document_path, c.pdf_path, c.esign_token, c.suggested_changes,
        c.is_locked, CAST(c.created_at AS TEXT) as created_at, CAST(c.updated_at AS TEXT) as updated_at, CAST(c.executed_at AS TEXT) as executed_at,
        t.name as template_name, t.category as template_category,
        m.name as matter_name, m.practiceArea as matter_practice_area,
        m.caseNumber as matter_case_number
      FROM clm_contracts c
      LEFT JOIN clm_contract_templates t ON c.template_id = t.id
      LEFT JOIN "Case" m ON c.matter_id = m.id
    `;

    let contracts: any[];

    if (user.role === "ADMIN") {
      if (matterId) {
        contracts = await prisma.$queryRawUnsafe(
          `${baseSelect} WHERE c.matter_id = ? ORDER BY c.created_at DESC`,
          matterId
        ) as any[];
      } else {
        contracts = await prisma.$queryRawUnsafe(
          `${baseSelect} ORDER BY c.created_at DESC`
        ) as any[];
      }
    } else {
      if (matterId) {
        contracts = await prisma.$queryRawUnsafe(
          `${baseSelect} WHERE (c.associate_id = ? OR c.matter_id IN (SELECT caseId FROM CaseTeamAssignment WHERE associateId = ? AND revokedAt IS NULL)) AND c.matter_id = ? ORDER BY c.created_at DESC`,
          user.id, user.id, matterId
        ) as any[];
      } else {
        contracts = await prisma.$queryRawUnsafe(
          `${baseSelect} WHERE c.associate_id = ? OR c.matter_id IN (SELECT caseId FROM CaseTeamAssignment WHERE associateId = ? AND revokedAt IS NULL) ORDER BY c.created_at DESC`,
          user.id, user.id
        ) as any[];
      }
    }

    return NextResponse.json(serialise(contracts));
  } catch (error: any) {
    console.error("GET /api/clm/contracts error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch contracts" },
      { status: error.message?.includes("Authentication") ? 401 : 500 }
    );
  }
}

// POST /api/clm/contracts — Create a new contract draft
export async function POST(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const body = await request.json();
    const { templateId, matterId, title, counterpartyName, counterpartyEmail, variables } = body;

    if (!matterId || !title || !counterpartyName || !counterpartyEmail) {
      return NextResponse.json(
        { error: "Missing required fields: matterId, title, counterpartyName, counterpartyEmail" },
        { status: 400 }
      );
    }

    // Verify matter exists
    const matters = await prisma.$queryRawUnsafe(
      `SELECT id, name FROM "Case" WHERE id = ?`,
      matterId
    ) as any[];
    if (!matters || matters.length === 0) {
      return NextResponse.json({ error: `Matter not found: ${matterId}` }, { status: 404 });
    }

    // Use a 32-char hex ID (no dashes) to match the CHAR(32) column
    const contractId = crypto.randomUUID().replace(/-/g, "");
    const now = new Date().toISOString();
    const variablesJson = JSON.stringify(variables || {});

    await prisma.$executeRawUnsafe(
      `INSERT INTO clm_contracts 
        (id, template_id, matter_id, associate_id, title, counterparty_name, counterparty_email, 
         status, filled_variables_json, is_locked, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Drafting', ?, 0, ?, ?)`,
      contractId,
      templateId || null,
      matterId,
      user.id,
      title,
      counterpartyName,
      counterpartyEmail,
      variablesJson,
      now,
      now
    );

    const created = await prisma.$queryRawUnsafe(
      `SELECT CAST(c.id AS TEXT) as id, CAST(c.template_id AS TEXT) as template_id, c.matter_id, c.associate_id, c.title,
              c.counterparty_name, c.counterparty_email, c.status,
              c.document_path, c.is_locked, CAST(c.created_at AS TEXT) as created_at, CAST(c.updated_at AS TEXT) as updated_at,
              t.name as template_name, t.category as template_category,
              m.name as matter_name, m.caseNumber as matter_case_number
       FROM clm_contracts c
       LEFT JOIN clm_contract_templates t ON c.template_id = t.id
       LEFT JOIN "Case" m ON c.matter_id = m.id
       WHERE c.id = ?`,
      contractId
    ) as any[];

    return NextResponse.json(serialise(created[0]), { status: 201 });
  } catch (error: any) {
    console.error("POST /api/clm/contracts error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to create contract" },
      { status: 500 }
    );
  }
}
