import { prisma } from "../lib/db";

async function runTests() {
  console.log("==================================================");
  console.log("   LEXDOCX — ROLE-BASED ACCESS CONTROL TESTS     ");
  console.log("==================================================");

  const baseUrl = "http://localhost:3000";

  let adminToken = "";
  let assoc1Token = ""; // e.vance (assigned to case-0441)
  let assoc2Token = ""; // j.miller (assigned to case-0892)

  let successCount = 0;
  let failureCount = 0;

  function assert(condition: boolean, message: string) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      successCount++;
    } else {
      console.error(`[FAIL] ${message}`);
      failureCount++;
    }
  }

  try {
    // 0. Ensure server is reachable
    console.log("Checking if Next.js dev server is running...");
    try {
      await fetch(`${baseUrl}/api/auth/me`);
    } catch {
      throw new Error(`Dev server not reachable at ${baseUrl}. Please start the dev server using 'npm run dev' first.`);
    }

    // 1. Unauthenticated Request Check
    console.log("\n1. Verifying Unauthenticated requests are blocked...");
    const unauthRes = await fetch(`${baseUrl}/api/associates`);
    assert(unauthRes.status === 401, `GET /api/associates without token returns 401 (Got ${unauthRes.status})`);

    // 2. Authentication Login Flows
    console.log("\n2. Logging in as Admin, Associate 1 (e.vance), and Associate 2 (j.miller)...");
    
    // Login Admin
    const loginAdminRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "m.thorne@lexdocx.com", password: "Password123!" }),
    });
    assert(loginAdminRes.status === 200, "Admin login returns 200");
    const adminData = await loginAdminRes.json();
    adminToken = adminData.token;

    // Login Associate 1 (e.vance)
    const loginAssoc1Res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "e.vance@lexdocx.com", password: "Password123!" }),
    });
    assert(loginAssoc1Res.status === 200, "Associate 1 login returns 200");
    const assoc1Data = await loginAssoc1Res.json();
    assoc1Token = assoc1Data.token;

    // Login Associate 2 (j.miller)
    const loginAssoc2Res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "j.miller@lexdocx.com", password: "Password123!" }),
    });
    assert(loginAssoc2Res.status === 200, "Associate 2 login returns 200");
    const assoc2Data = await loginAssoc2Res.json();
    assoc2Token = assoc2Data.token;

    // 3. Axiom A & B (Matters Scope)
    console.log("\n3. Testing Cases Scopes (Axiom A & B)...");
    
    // Admin list cases
    const adminCasesRes = await fetch(`${baseUrl}/api/cases`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminCases = await adminCasesRes.json();
    assert(adminCases.length >= 3, `Admin sees all cases (Found: ${adminCases.length})`);

    // Associate 1 list cases (Should only see case-0441)
    const assoc1CasesRes = await fetch(`${baseUrl}/api/cases`, {
      headers: { Authorization: `Bearer ${assoc1Token}` },
    });
    const assoc1Cases = await assoc1CasesRes.json();
    assert(
      assoc1Cases.every((c: any) => c.id === "case-0441"),
      `Associate 1 (e.vance) only sees case-0441 (Found: ${assoc1Cases.map((c: any) => c.id).join(", ")})`
    );

    // Associate 2 list cases (Should only see case-0892)
    const assoc2CasesRes = await fetch(`${baseUrl}/api/cases`, {
      headers: { Authorization: `Bearer ${assoc2Token}` },
    });
    const assoc2Cases = await assoc2CasesRes.json();
    assert(
      assoc2Cases.every((c: any) => c.id === "case-0892"),
      `Associate 2 (j.miller) only sees case-0892 (Found: ${assoc2Cases.map((c: any) => c.id).join(", ")})`
    );

    // 4. URL Tampering (Axiom E)
    console.log("\n4. Testing URL Tampering & Permission Escalation (Axiom E)...");
    
    // Associate 1 querying case-0892 (not assigned) by ID
    const getUnauthorizedCaseRes = await fetch(`${baseUrl}/api/cases/case-0892`, {
      headers: { Authorization: `Bearer ${assoc1Token}` },
    });
    assert(
      getUnauthorizedCaseRes.status === 404,
      `Associate 1 querying unallocated case-0892 by ID gets 404 (Got: ${getUnauthorizedCaseRes.status})`
    );

    // Associate 1 trying to POST a new case (create case)
    const createCaseRes = await fetch(`${baseUrl}/api/cases`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${assoc1Token}`,
      },
      body: JSON.stringify({
        name: "Unauthorized Case Creation",
        clientName: "Test Client",
        clientEmail: "test@client.com",
        clientPhone: "123",
        clientAddress: "123",
      }),
    });
    assert(
      createCaseRes.status === 403,
      `Associate 1 attempting to create case gets 403 (Got: ${createCaseRes.status})`
    );

    // Associate 1 trying to PATCH case-0892 (not assigned)
    const patchUnassignedCaseRes = await fetch(`${baseUrl}/api/cases/case-0892`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${assoc1Token}`,
      },
      body: JSON.stringify({ name: "Hacked Title" }),
    });
    assert(
      patchUnassignedCaseRes.status === 404,
      `Associate 1 attempting to patch unassigned case gets 404 (Got: ${patchUnassignedCaseRes.status})`
    );

    // Associate 2 trying to PATCH case-0892 (assigned, but not admin)
    const patchAssignedCaseRes = await fetch(`${baseUrl}/api/cases/case-0892`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${assoc2Token}`,
      },
      body: JSON.stringify({ name: "Hacked Title" }),
    });
    assert(
      patchAssignedCaseRes.status === 403,
      `Associate 2 attempting to patch assigned case gets 403 (Got: ${patchAssignedCaseRes.status})`
    );

    // 5. Associate to Associate Isolation (Axiom D)
    console.log("\n5. Testing Associate to Associate Isolation (Axiom D)...");
    
    // GET /api/associates for Associate 1
    const assoc1DirectoryRes = await fetch(`${baseUrl}/api/associates`, {
      headers: { Authorization: `Bearer ${assoc1Token}` },
    });
    const assoc1Directory = await assoc1DirectoryRes.json();
    assert(
      assoc1Directory.length === 1 && assoc1Directory[0].id === assoc1Data.user.id,
      `Associate 1 querying associates directory only gets their own record (Found length: ${assoc1Directory.length})`
    );

    // 6. Calendar Event Scopes (Axiom C & D)
    console.log("\n6. Testing Calendar Event Scopes (Axiom C & D)...");
    
    // Associate 1 creates calendar event
    const newEventTitle = `Event created by Assoc1 ${Date.now()}`;
    const createEventRes = await fetch(`${baseUrl}/api/calendar`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${assoc1Token}`,
      },
      body: JSON.stringify({
        title: newEventTitle,
        date: "2026-06-12",
        time: "10:00 AM",
        type: "consult",
        matterId: "case-0441", // assigned to case-0441
        associate: "e.vance",
      }),
    });
    assert(createEventRes.status === 201, "Associate 1 creates calendar event successfully");
    const createdEvent = await createEventRes.json();

    // Verify Associate 1 can see their own event
    const assoc1CalendarRes = await fetch(`${baseUrl}/api/calendar`, {
      headers: { Authorization: `Bearer ${assoc1Token}` },
    });
    const assoc1Calendar = await assoc1CalendarRes.json();
    const hasOwnEvent = assoc1Calendar.some((e: any) => e.id === createdEvent.id);
    assert(hasOwnEvent, "Associate 1 can see their created calendar event");

    // Verify Admin can see Associate-created event (Axiom C)
    const adminCalendarRes = await fetch(`${baseUrl}/api/calendar`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminCalendar = await adminCalendarRes.json();
    const adminCanSeeEvent = adminCalendar.some((e: any) => e.id === createdEvent.id);
    assert(adminCanSeeEvent, "Admin can see Associate-created calendar event (Axiom C)");

    // Verify Associate 2 cannot see Associate 1's event (Axiom D)
    const assoc2CalendarRes = await fetch(`${baseUrl}/api/calendar`, {
      headers: { Authorization: `Bearer ${assoc2Token}` },
    });
    const assoc2Calendar = await assoc2CalendarRes.json();
    const assoc2CanSeeEvent = assoc2Calendar.some((e: any) => e.id === createdEvent.id);
    assert(!assoc2CanSeeEvent, "Associate 2 cannot see Associate 1's calendar event (Axiom D)");

    // 7. Time Logs Enforcements (Axiom E & C)
    console.log("\n7. Testing Time Logs scopes & assignment checks (Axiom E & C)...");
    
    // Associate 1 logs time for case-0441 (assigned)
    const createLog1Res = await fetch(`${baseUrl}/api/time-logs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${assoc1Token}`,
      },
      body: JSON.stringify({
        code: "L110",
        description: "Assoc 1 assigned time log",
        hours: "1.50",
        rate: 450,
        caseId: "case-0441",
      }),
    });
    assert(createLog1Res.status === 201, "Associate 1 logs time to assigned case successfully");
    const log1 = await createLog1Res.json();

    // Associate 1 logs time for case-0892 (not assigned)
    const createLog2Res = await fetch(`${baseUrl}/api/time-logs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${assoc1Token}`,
      },
      body: JSON.stringify({
        code: "L110",
        description: "Assoc 1 unassigned time log attempt",
        hours: "2.00",
        rate: 450,
        caseId: "case-0892",
      }),
    });
    assert(
      createLog2Res.status === 403,
      `Associate 1 attempting to log time to unassigned case gets 403 (Got: ${createLog2Res.status})`
    );

    // Verify Admin can see Associate 1's time logs (Axiom C)
    const adminLogsRes = await fetch(`${baseUrl}/api/time-logs`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminLogs = await adminLogsRes.json();
    const adminCanSeeLog = adminLogs.some((l: any) => l.id === log1.id);
    assert(adminCanSeeLog, "Admin can see Associate-created time log (Axiom C)");

    // Verify Associate 2 cannot see Associate 1's time logs (Axiom D)
    const assoc2LogsRes = await fetch(`${baseUrl}/api/time-logs`, {
      headers: { Authorization: `Bearer ${assoc2Token}` },
    });
    const assoc2Logs = await assoc2LogsRes.json();
    const assoc2CanSeeLog = assoc2Logs.some((l: any) => l.id === log1.id);
    assert(!assoc2CanSeeLog, "Associate 2 cannot see Associate 1's time logs (Axiom D)");

    // Clean up created entities
    console.log("\nCleaning up created entities...");
    await fetch(`${baseUrl}/api/calendar?id=${createdEvent.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    
    // Clean up time log from DB directly (Prisma Client)
    await prisma.timeLogEntry.delete({
      where: { id: log1.id },
    });
    console.log("Cleanup completed.");

    console.log("\n==================================================");
    console.log(`TEST RUN COMPLETED. PASS: ${successCount}, FAIL: ${failureCount}`);
    console.log("==================================================");
    
    if (failureCount > 0) {
      process.exit(1);
    }
  } catch (err: any) {
    console.error("\nUnexpected error during test execution:");
    console.error(err);
    process.exit(1);
  }
}

runTests();
