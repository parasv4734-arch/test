import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";

function serialise(data: any): any {
  return JSON.parse(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? Number(v) : v)));
}

// GET /api/clm/templates — List all active contract templates
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);

    const templates = await prisma.$queryRawUnsafe(
      `SELECT CAST(t.id AS TEXT) as id, t.name, t.description, t.body_template, t.category, t.is_active, CAST(t.created_at AS TEXT) as created_at
       FROM clm_contract_templates t
       WHERE t.is_active = 1
       ORDER BY t.created_at ASC`
    ) as any[];

    const templateIds = templates.map((t: any) => t.id);

    let variableFields: any[] = [];
    if (templateIds.length > 0) {
      const placeholders = templateIds.map(() => "?").join(",");
      variableFields = await prisma.$queryRawUnsafe(
        `SELECT CAST(id AS TEXT) as id, CAST(template_id AS TEXT) as template_id, token_name, display_label, field_type, is_required, default_value
         FROM clm_variable_fields 
         WHERE template_id IN (${placeholders})`,
        ...templateIds
      ) as any[];
    }

    const enriched = templates.map((t: any) => ({
      ...t,
      variables: variableFields.filter((v: any) => v.template_id === t.id),
    }));

    return NextResponse.json(serialise(enriched));
  } catch (error: any) {
    console.error("GET /api/clm/templates error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch templates" },
      { status: error.message?.includes("Authentication") ? 401 : 500 }
    );
  }
}
