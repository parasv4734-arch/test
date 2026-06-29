import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database for production deployment (retaining 1 test record per section)...");
  const hashedPassword = await bcrypt.hash("Password123!", 10);

  // --- Clear existing data ---
  await prisma.$executeRawUnsafe(`PRAGMA foreign_keys = OFF;`);
  await prisma.email.deleteMany();
  await prisma.caseTeamAssignment.deleteMany();
  await prisma.timeLogEntry.deleteMany();
  await prisma.eventReminder.deleteMany();
  await prisma.calendarEvent.deleteMany();
  await prisma.$executeRawUnsafe(`DELETE FROM "Case";`);
  await prisma.client.deleteMany();
  await prisma.user.deleteMany();
  await prisma.emailSettings.deleteMany();
  await prisma.$executeRawUnsafe(`PRAGMA foreign_keys = ON;`);

  // --- 1. Client ---
  const client1 = await prisma.client.create({
    data: {
      id: "client-lexington",
      name: "Lexington Capital Group",
      email: "billing@lexingtoncap.com",
      phone: "+1 (212) 555-0199",
      address: "745 Fifth Avenue, Suite 2200, New York, NY 10151",
    },
  });
  console.log("  ✅ Client created (1 test record)");

  // --- 2. Case / Matter ---
  const case1 = await prisma.case.create({
    data: {
      id: "case-0892",
      caseNumber: "2024-0892",
      name: "Lexington vs. Allied Tech",
      practiceArea: "Civil Litigation",
      status: "Active",
      clientId: client1.id,
      dateOpened: new Date("2024-01-12"),
    },
  });
  console.log("  ✅ Case created (1 test record)");

  // --- 3. Users / Associates ---
  const defaultMaleAvatar =
    "https://lh3.googleusercontent.com/aida-public/AB6AXuCMDQ9YLvSRAH0NKiiooFmZeRZ9qYmDsSuCpP3VlNUEh-PF9vA28zeQehGAmAlArmSaff-jmlc2R33tvisthC_XEZB0t8KAkNOvNwmndyjMYoOu0M3cRMJys2s2T_Keh5OMryvIgIDf3AVJr7ozHQnK2I_rQTHuKbXr0a8ANbHI-P6ZcbqGh4PjcuTs-nahNze4HTTTCDrYAAgX_5RNbokWGQ-u3Xwah1QALYT8NNPhfyI6rmcG6PBfQMfuJboexjkvQlMvv2ReVyYu";
  const defaultFemaleAvatar =
    "https://lh3.googleusercontent.com/aida-public/AB6AXuCJ9IZ5gDDU2VUO0jaLTOTHjoVUkFfODEKy4GUMZHjWfe3R2EL9D38XDO-KR8nFLG9h6gCTmhEC0bkyfRJ2KESfQWQKrv42LnCBi4MLeaSsbR-Ujcg9RI3L-hs41LlgzCxxpBEN37YmYPfU8kJV7TJtqZ_wrdoEBNjUkvIE8BJa2faB6drhA4dtBf8WosQsRnzTzlcLH2T7n5nvzqWISXE6Ot2rC2W4Ny3v9lVArjhetzWiMUaGgMJS4tSoTz4zCf3plk3s2pkk-NZ_";

  const assoc1 = await prisma.user.create({
    data: {
      id: "a1",
      firstName: "Marcus",
      lastName: "Thorne",
      title: "Senior Partner",
      practiceArea: "Civil Litigation",
      email: "m.thorne@lexdocx.com",
      corporateUsername: "m.thorne",
      role: "ADMIN",
      phone: "+1 (555) 019-2834",
      avatar: defaultMaleAvatar,
      hashedPassword,
      isTemporaryPassword: false,
    },
  });

  const assoc2 = await prisma.user.create({
    data: {
      id: "a2",
      firstName: "Elisa",
      lastName: "Vance",
      title: "Associate",
      practiceArea: "Corporate M&A",
      email: "e.vance@lexdocx.com",
      corporateUsername: "e.vance",
      role: "ASSOCIATE",
      phone: "+1 (555) 014-9982",
      avatar: defaultFemaleAvatar,
      hashedPassword,
      isTemporaryPassword: false,
    },
  });
  console.log("  ✅ Users created (1 Admin + 1 Associate test records)");

  // --- 4. Team Assignment ---
  await prisma.caseTeamAssignment.create({
    data: { caseId: case1.id, associateId: assoc1.id },
  });
  console.log("  ✅ Team assignment created (1 test record)");

  // --- 5. Time Log Entry ---
  await prisma.timeLogEntry.create({
    data: {
      id: "tl-101",
      date: "Oct 24, 2023",
      code: "L110",
      description: "Initial Case Strategy & Review of Discovery Documents",
      hours: "2.50",
      rate: 450,
    },
  });
  console.log("  ✅ Time log entry created (1 test record)");

  // --- 6. Calendar Event ---
  await prisma.calendarEvent.create({
    data: {
      id: "evt-1",
      title: "Discovery: Matter #4201",
      date: "2026-06-01",
      time: "10:00 AM",
      eventType: "discovery",
      caseId: case1.id,
      associateId: assoc1.id,
      clientId: client1.id,
    },
  });
  console.log("  ✅ Calendar event created (1 test record)");

  // --- 7. Email Settings & Email ---
  await prisma.emailSettings.create({
    data: {
      id: "default",
      signature: "Best regards,\n\n**Marcus Thorne**\nSenior Partner, LexDocx Enterprise Partners\nm.thorne@lexdocx.com | +1 (555) 019-2834",
      defaultFooter: "CONFIDENTIALITY NOTICE: This electronic mail transmission, including any attachments, is intended only for the use of the individual or entity named above. It contains information that is confidential and/or privileged. If you are not the intended recipient, any disclosure, copying, distribution or action taken in reliance on this information is strictly prohibited.",
      autoReplyEnabled: false,
      autoReplySubject: "Automatic Reply: Out of Office",
      autoReplyBody: "Thank you for contacting LexDocx. Our attorneys have received your email.",
    },
  });

  await prisma.email.create({
    data: {
      id: "email-seed-1",
      from: "billing@lexingtoncap.com",
      to: "m.thorne@lexdocx.com",
      subject: "Question about Lexington vs. Allied Tech Discovery Status",
      body: "Hi Marcus,\n\nI was reviewing the docket for the Lexington vs. Allied Tech case [2024-0892] and wanted to get a quick update on document production.\n\nBest,\nRobert Lexington",
      direction: "Received",
      status: "Delivered",
      isRead: false,
      isStarred: true,
      caseId: "case-0892",
      sentAt: new Date(Date.now() - 4 * 3600000),
    },
  });
  console.log("  ✅ Seed email created (1 test record)");
  console.log("🎉 Database seeded successfully with exactly 1 test record per section!");
}

main()
  .catch((e) => {
    console.error("❌ Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
