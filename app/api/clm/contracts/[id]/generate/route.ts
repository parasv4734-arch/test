import { NextRequest, NextResponse } from "next/server";
import { verifyAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, ImageRun
} from "docx";
import fs from "fs";
import path from "path";

function serialise(data: any): any {
  return JSON.parse(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? Number(v) : v)));
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function convertHtmlToDocxParagraphs(htmlString: string): Paragraph[] {
  if (!htmlString.includes("<") || !htmlString.includes(">")) {
    return htmlString.split("\n")
      .map(line => line.trim())
      .filter(line => line.length > 0)
      .map(line => {
        const isHeader = line.startsWith("SECTION") || line.startsWith("ARTICLE") || (line.length < 60 && line.endsWith(":"));
        return new Paragraph({
          children: [
            new TextRun({
              text: line,
              bold: isHeader,
              size: isHeader ? 24 : 22,
              color: isHeader ? "031635" : undefined,
            })
          ],
          spacing: { after: 120 }
        });
      });
  }

  const paragraphs: Paragraph[] = [];
  const blockRegex = /<(p|h1|h2|h3|div)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  
  const parseInline = (html: string, parentStyles: any = {}): TextRun[] => {
    const runs: TextRun[] = [];
    const tagRegex = /<([a-z]+)([^>]*)>([\s\S]*?)<\/\1>|([^<]+)/gi;
    let inlineMatch;
    
    if (!html.includes("<")) {
      return [new TextRun({ text: decodeHtmlEntities(html), ...parentStyles })];
    }
    
    while ((inlineMatch = tagRegex.exec(html)) !== null) {
      if (inlineMatch[4]) {
        runs.push(new TextRun({ text: decodeHtmlEntities(inlineMatch[4]), ...parentStyles }));
      } else {
        const tag = inlineMatch[1].toLowerCase();
        const attrs = inlineMatch[2];
        const content = inlineMatch[3];
        
        const currentStyles = { ...parentStyles };
        if (tag === "strong" || tag === "b") {
          currentStyles.bold = true;
        } else if (tag === "em" || tag === "i") {
          currentStyles.italics = true;
        } else if (tag === "u") {
          currentStyles.underline = {};
        } else if (tag === "span" || tag === "font") {
          const styleMatch = attrs.match(/style\s*=\s*["']([^"']+)["']/i);
          if (styleMatch) {
            const stylesStr = styleMatch[1];
            const fontFamily = stylesStr.match(/font-family:\s*([^;]+)/i);
            if (fontFamily) currentStyles.font = fontFamily[1].trim().replace(/['"]/g, "");
            
            const fontSize = stylesStr.match(/font-size:\s*([^;]+)/i);
            if (fontSize) {
              const val = fontSize[1].trim();
              const ptVal = parseFloat(val);
              if (!isNaN(ptVal)) {
                if (val.includes("px")) {
                  currentStyles.size = Math.round(ptVal * 0.75 * 2);
                } else {
                  currentStyles.size = Math.round(ptVal * 2);
                }
              }
            }
            
            const color = stylesStr.match(/color:\s*([^;]+)/i);
            if (color) {
              const hexColor = color[1].trim().replace("#", "");
              if (/^[0-9a-fA-F]{6}$/.test(hexColor)) {
                currentStyles.color = hexColor;
              }
            }
          }
        }
        
        runs.push(...parseInline(content, currentStyles));
      }
    }
    
    return runs;
  };

  while ((match = blockRegex.exec(htmlString)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[0];
    const content = match[2];
    
    let headingLevel = undefined;
    let defaultBold = false;
    let defaultSize = 22;
    let defaultColor = undefined;
    
    if (tag === "h1") {
      headingLevel = HeadingLevel.HEADING_1;
      defaultBold = true;
      defaultSize = 32;
      defaultColor = "031635";
    } else if (tag === "h2") {
      headingLevel = HeadingLevel.HEADING_2;
      defaultBold = true;
      defaultSize = 28;
      defaultColor = "031635";
    } else if (tag === "h3") {
      headingLevel = HeadingLevel.HEADING_3;
      defaultBold = true;
      defaultSize = 24;
      defaultColor = "031635";
    }
    
    let alignment: any = AlignmentType.LEFT;
    const styleMatch = attrs.match(/style\s*=\s*["']([^"']+)["']/i);
    if (styleMatch) {
      const stylesStr = styleMatch[1];
      const align = stylesStr.match(/text-align:\s*([^;]+)/i);
      if (align) {
        const alignVal = align[1].trim().toLowerCase();
        if (alignVal === "center") alignment = AlignmentType.CENTER;
        else if (alignVal === "right") alignment = AlignmentType.RIGHT;
        else if (alignVal === "justify") alignment = AlignmentType.JUSTIFIED;
      }
    }
    
    const children = parseInline(content, { bold: defaultBold, size: defaultSize, color: defaultColor });
    
    paragraphs.push(new Paragraph({
      heading: headingLevel,
      alignment,
      children,
      spacing: { after: 120 }
    }));
  }
  
  if (paragraphs.length === 0) {
    return htmlString.split(/<br\s*\/?>|\n/gi).map(line => {
      const cleanLine = line.replace(/<[^>]+>/g, "").trim();
      return new Paragraph({
        children: [new TextRun({ text: decodeHtmlEntities(cleanLine), size: 22 })],
        spacing: { after: 120 }
      });
    });
  }
  
  return paragraphs;
}

// POST /api/clm/contracts/[id]/generate — Generate .docx from template + variables
export async function POST(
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
              CAST(c.filled_variables_json AS TEXT) as filled_variables_json,
              c.document_path, CAST(c.is_locked AS INTEGER) as is_locked,
              CAST(c.created_at AS TEXT) as created_at, CAST(c.updated_at AS TEXT) as updated_at,
              CAST(t.name AS TEXT) as template_name, t.description as template_description,
              CAST(t.body_template AS TEXT) as template_body, t.category as template_category,
              m.name as matter_name, m.caseNumber as matter_case_number,
              m.practiceArea as matter_practice_area
       FROM clm_contracts c
       LEFT JOIN clm_contract_templates t ON c.template_id = t.id
       LEFT JOIN "Case" m ON c.matter_id = m.id
       WHERE c.id = ?`,
       cleanId
     ) as any[];

    if (!contracts || contracts.length === 0) {
      return NextResponse.json({ error: "Contract not found" }, { status: 404 });
    }
    const contract = contracts[0];

    if (user.role !== "ADMIN" && contract.associate_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Parse filled variables
    let variables: Record<string, any> = {};
    try {
      variables = typeof contract.filled_variables_json === "string"
        ? JSON.parse(contract.filled_variables_json)
        : contract.filled_variables_json || {};
    } catch { variables = {}; }

    // Build Word document
    const dateStr = new Date().toLocaleDateString("en-US", {
      year: "numeric", month: "long", day: "numeric",
    });

    const variableRows = Object.entries(variables).map(([k, v]) =>
      new Paragraph({
        children: [
          new TextRun({ text: `${k}: `, bold: true, size: 22 }),
          new TextRun({ text: String(v), size: 22 }),
        ],
        spacing: { after: 80 },
      })
    );

    // Compile body text
    const bodyText = variables._template_body_override || contract.template_body || "";
    let compiledBody = bodyText;
    for (const [key, value] of Object.entries(variables)) {
      if (key === "_template_body_override") continue;
      const valStr = String(value || "").trim();
      const replacement = valStr || `[${key}]`;
      const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'g');
      compiledBody = compiledBody.replace(regex, replacement);
    }
    const details = {
      TITLE: contract.title || "",
      COUNTERPARTY_NAME: contract.counterparty_name || "",
      COUNTERPARTY_EMAIL: contract.counterparty_email || ""
    };
    for (const [key, value] of Object.entries(details)) {
      const valStr = String(value || "").trim();
      const replacement = valStr || `[${key}]`;
      const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'g');
      compiledBody = compiledBody.replace(regex, replacement);
    }

    const bodyParagraphs = convertHtmlToDocxParagraphs(compiledBody);

    // Custom letterhead resolution
    const letterheadPath = path.join(process.cwd(), "public", "uploads", "letterhead.png");
    let headerParagraphs: any[] = [];
    if (fs.existsSync(letterheadPath)) {
      headerParagraphs = [
        new Paragraph({
          children: [
            new ImageRun({
              data: fs.readFileSync(letterheadPath),
              type: "png",
              transformation: {
                width: 180,
                height: 60,
              },
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: `Date Generated: ${dateStr}`,
              size: 18,
              color: "666666",
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
        }),
      ];
    } else {
      headerParagraphs = [
        new Paragraph({
          children: [
            new TextRun({
              text: "LEXDOCX ENTERPRISE LEGAL ARCHITECTURE",
              bold: true,
              size: 32,
              color: "031635",
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: "FIRM LETTERHEAD & LEGAL PRECEDE",
              italics: true,
              size: 20,
              color: "BD8A12",
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: `Date Generated: ${dateStr}`,
              size: 18,
              color: "666666",
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
        }),
      ];
    }

    // Divider line
    headerParagraphs.push(
      new Paragraph({
        children: [
          new TextRun({
            text: "━".repeat(50),
            color: "BD8A12",
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 },
      })
    );

    const doc = new Document({
      sections: [
        {
          properties: {},
          children: [
            ...headerParagraphs,
            new Paragraph({
              text: contract.title,
              heading: HeadingLevel.TITLE,
              alignment: AlignmentType.CENTER,
              spacing: { after: 400 },
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `${contract.template_category?.toUpperCase() || "CONTRACT"} — ${contract.template_name || "Custom Draft"}`,
                  color: "4B6EAF", size: 22, bold: true,
                }),
              ],
              alignment: AlignmentType.CENTER,
              spacing: { after: 600 },
            }),
            new Paragraph({
              text: "Contract Details",
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 200, after: 200 },
            }),
            new Paragraph({
              children: [new TextRun({ text: "Date: ", bold: true, size: 22 }), new TextRun({ text: dateStr, size: 22 })],
              spacing: { after: 80 },
            }),
            new Paragraph({
              children: [
                new TextRun({ text: "Matter: ", bold: true, size: 22 }),
                new TextRun({ text: `${contract.matter_name || "N/A"} [${contract.matter_case_number || ""}]`, size: 22 })
              ],
              spacing: { after: 80 },
            }),
            new Paragraph({
              children: [
                new TextRun({ text: "Practice Area: ", bold: true, size: 22 }),
                new TextRun({ text: contract.matter_practice_area || "General", size: 22 })
              ],
              spacing: { after: 80 },
            }),
            new Paragraph({
              children: [new TextRun({ text: "Counterparty: ", bold: true, size: 22 }), new TextRun({ text: contract.counterparty_name || "N/A", size: 22 })],
              spacing: { after: 80 },
            }),
            new Paragraph({
              children: [new TextRun({ text: "Counterparty Email: ", bold: true, size: 22 }), new TextRun({ text: contract.counterparty_email || "N/A", size: 22 })],
              spacing: { after: 400 },
            }),
            new Paragraph({
              text: "Contract Variables",
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 200, after: 200 },
            }),
            ...variableRows,
            new Paragraph({
              text: "Agreement",
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 400, after: 200 },
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `This ${contract.template_name || "Agreement"} ("Agreement") is entered into as of ${dateStr}, ` +
                    `by and between LexDocx Legal Partners ("Firm") and ${contract.counterparty_name || "Counterparty"} ` +
                    `in connection with matter ${contract.matter_name || contract.matter_id}.`,
                  size: 24,
                }),
              ],
              spacing: { after: 200 },
            }),
            ...bodyParagraphs,
            new Paragraph({
              children: [
                new TextRun({
                  text: "The parties agree to the terms and conditions set forth in this Agreement. This document constitutes the complete and exclusive statement of the terms of the Agreement between the parties.",
                  size: 24,
                }),
              ],
              spacing: { before: 200, after: 400 },
            }),
            new Paragraph({
              text: "Signatures",
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 400, after: 200 },
            }),
            new Paragraph({
              children: [
                new TextRun({ text: "For LexDocx Legal Partners: ", bold: true, size: 22 }),
                new TextRun({ text: "____________________________", size: 22 }),
              ],
              spacing: { after: 160 },
            }),
            new Paragraph({
              children: [
                new TextRun({ text: `For ${contract.counterparty_name || "Counterparty"}: `, bold: true, size: 22 }),
                new TextRun({ text: "____________________________", size: 22 }),
              ],
              spacing: { after: 160 },
            }),
            new Paragraph({
              children: [new TextRun({ text: "Date: ", bold: true, size: 22 }), new TextRun({ text: "____________________________", size: 22 })],
              spacing: { after: 400 },
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `Generated by LexDocx CLM — ${dateStr} — Contract ID: ${cleanId}`,
                  color: "999999", size: 18, italics: true,
                }),
              ],
              alignment: AlignmentType.CENTER,
            }),
          ],
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);

    // Save file to public/contracts/
    const outputDir = path.join(process.cwd(), "public", "contracts");
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const safeTitle = (contract.title || "contract").replace(/[^a-zA-Z0-9]/g, "_").substring(0, 30);
    const fileName = `${safeTitle}_${cleanId.substring(0, 8)}.docx`;
    const filePath = path.join(outputDir, fileName);
    fs.writeFileSync(filePath, buffer);

    const documentPath = `/contracts/${fileName}`;
    const now = new Date().toISOString();

    // Update contract with document path, keeping the status as Drafting and is_locked as 0
    await prisma.$executeRawUnsafe(
      `UPDATE clm_contracts SET document_path = ?, updated_at = ? WHERE id = ?`,
      documentPath, now, cleanId
    );

    return NextResponse.json({
      success: true,
      documentPath,
      downloadUrl: documentPath,
      fileName,
    });
  } catch (error: any) {
    console.error("POST /api/clm/contracts/[id]/generate error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
