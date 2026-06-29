import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { broadcastEventChange, syncOutbound } from "@/lib/calendar";

// POST /api/calendar/extract — AI Date Aggregation Endpoint
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { caseNumber, title, date, time, description, eventType, location } = body;

    if (!caseNumber || !title || !date) {
      return NextResponse.json({ error: "Missing required fields (caseNumber, title, date)" }, { status: 400 });
    }

    // 1. Find the Case in LexDocx
    const matchedCase = await prisma.case.findFirst({
      where: { caseNumber: caseNumber },
      include: {
        teamAssignments: {
          include: { associate: true }
        }
      }
    });

    if (!matchedCase) {
      console.warn(`[AI Aggregator] Case number ${caseNumber} not found. Skipping.`);
      return NextResponse.json({ error: `Case number ${caseNumber} not found in the database` }, { status: 404 });
    }

    // 2. Resolve Associate Assignee (Prefer team assignment first, otherwise default to Senior Partner a1)
    let associateId = "a1"; // default: Marcus Thorne
    if (matchedCase.teamAssignments && matchedCase.teamAssignments.length > 0) {
      associateId = matchedCase.teamAssignments[0].associateId;
    } else {
      const partner = await prisma.user.findUnique({ where: { id: "a1" } });
      if (!partner) {
        const anyAssoc = await prisma.user.findFirst({ where: { role: "ASSOCIATE" } });
        if (anyAssoc) associateId = anyAssoc.id;
      }
    }

    // 3. Create the Calendar Event
    const cleanEventType = eventType || "court"; // Default to court event
    const event = await prisma.calendarEvent.create({
      data: {
        title,
        date,
        time: time || null,
        eventType: cleanEventType,
        description: description || `Extracted by Google Gemini AI from court notice for Case Ref: ${caseNumber}`,
        location: location || "Superior Court of San Francisco",
        caseId: matchedCase.id,
        associateId,
        clientId: matchedCase.clientId
      },
      include: {
        associate: true,
        case: true,
        client: true,
      }
    });

    // 4. Create Tiered Reminders (1 week, 1 day, 2 hours)
    await prisma.eventReminder.createMany({
      data: [
        { eventId: event.id, triggerMinutesBefore: 10080 }, // 1 week
        { eventId: event.id, triggerMinutesBefore: 1440 },  // 1 day
        { eventId: event.id, triggerMinutesBefore: 120 }    // 2 hours
      ]
    });

    // 5. Asynchronously broadcast notifications and sync to Google Calendar
    broadcastEventChange(event.id, "create").catch((err) => {
      console.error("[AI Aggregator] Email broadcast failed:", err);
    });

    syncOutbound(event.id).catch((err) => {
      console.error("[AI Aggregator] Outbound Google sync failed:", err);
    });

    console.log(`[AI Aggregator] Successfully imported extracted court event: "${event.title}" for Case ${caseNumber}`);

    return NextResponse.json({
      success: true,
      event: {
        id: event.id,
        title: event.title,
        date: event.date,
        time: event.time,
        type: event.eventType,
        location: event.location,
        description: event.description,
        matterId: matchedCase.caseNumber,
        associate: event.associate ? `${event.associate.firstName} ${event.associate.lastName}` : "",
        caseId: event.caseId,
        associateId: event.associateId,
        clientId: event.clientId,
      }
    }, { status: 201 });

  } catch (error) {
    console.error("POST /api/calendar/extract error:", error);
    return NextResponse.json({ error: "Failed to process AI extraction notice" }, { status: 500 });
  }
}
