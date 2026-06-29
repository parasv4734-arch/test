import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { broadcastEventChange, syncOutbound } from "@/lib/calendar";
import { verifyAuth } from "@/lib/auth";
import { eventsScope } from "@/lib/rbac";

// GET /api/calendar — List calendar events with full relationships
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const { searchParams } = new URL(request.url);
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const associate = searchParams.get("associate");

    const where: any = {};

    if (dateFrom && dateTo) {
      where.date = { gte: dateFrom, lte: dateTo };
    }

    if (associate) {
      where.OR = [
        { associateId: associate },
        { associate: { firstName: { contains: associate } } },
        { associate: { lastName: { contains: associate } } }
      ];
    }

    const rbacFilter = eventsScope(user);
    const finalWhere = {
      AND: [where, rbacFilter]
    };

    const events = await prisma.calendarEvent.findMany({
      where: finalWhere,
      include: {
        case: true,
        associate: true,
        client: true,
        reminders: true,
      },
      orderBy: { date: "asc" },
    });

    // Map to backward-compatible format for existing frontend compatibility
    const formattedEvents = events.map((e) => ({
      id: e.id,
      title: e.title,
      date: e.date,
      time: e.time,
      type: e.eventType,
      location: e.location || "",
      description: e.description || "",
      matterId: e.case?.caseNumber || "", // backward-compatible matterId
      associate: e.associate ? `${e.associate.firstName} ${e.associate.lastName}` : "No Primary Associate",  // backward-compatible associate
      caseId: e.caseId,
      associateId: e.associateId,
      clientId: e.clientId,
      googleEventId: e.googleEventId,
      additionalAssociates: e.additionalAssociates || "",
      additionalClients: e.additionalClients || "",
      additionalEmails: e.additionalEmails || "",
      reminders: e.reminders.map((r) => ({
        id: r.id,
        triggerMinutesBefore: r.triggerMinutesBefore,
        channel: r.channel,
        isTriggered: r.isTriggered,
      })),
    }));

    return NextResponse.json(formattedEvents);
  } catch (error: any) {
    console.error("GET /api/calendar error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch events" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// POST /api/calendar — Create a new calendar event (resolving references)
export async function POST(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const body = await request.json();
    const { 
      title, 
      date, 
      time, 
      matterId, 
      associate, 
      type, 
      description, 
      location, 
      additionalAssociates, 
      additionalClients, 
      additionalEmails,
      sendEmails,
      reminders
    } = body;

    if (!title || !date || !type) {
      return NextResponse.json({ error: "Title, date, and type are required" }, { status: 400 });
    }

    // 1. Resolve Associate by ID or Name (optional)
    let associateId: string | null = null;
    if (associate && associate !== "No Primary Associate" && associate !== "") {
      const resolvedAssociate = await prisma.user.findFirst({
        where: {
          role: "ASSOCIATE",
          OR: [
            { id: associate },
            { corporateUsername: associate },
            { email: associate },
            { firstName: { contains: associate } }
          ]
        }
      });

      if (resolvedAssociate) {
        associateId = resolvedAssociate.id;
      }
    }

    // 2. Resolve Case & Client by ID or caseNumber
    let caseId: string | null = null;
    let clientId: string | null = null;

    if (matterId) {
      const resolvedCase = await prisma.case.findFirst({
        where: {
          OR: [
            { id: matterId },
            { caseNumber: matterId }
          ]
        }
      });

      if (resolvedCase) {
        caseId = resolvedCase.id;
        clientId = resolvedCase.clientId;
      }
    }

    // Normalize additional fields to string if array
    let addAssocStr = "";
    if (additionalAssociates) {
      addAssocStr = Array.isArray(additionalAssociates) ? additionalAssociates.join(",") : additionalAssociates;
    }
    let addClientStr = "";
    if (additionalClients) {
      addClientStr = Array.isArray(additionalClients) ? additionalClients.join(",") : additionalClients;
    }
    let addEmailStr = "";
    if (additionalEmails) {
      addEmailStr = Array.isArray(additionalEmails) ? additionalEmails.join(",") : additionalEmails;
    }

    // Axiom C: Associate-created events are permanently GLOBAL and visibilityLocked = true.
    const isAssociate = user.role === "ASSOCIATE";
    const visibility = isAssociate ? "GLOBAL" : "ADMIN_ONLY";
    const visibilityLocked = isAssociate;

    // 3. Create the relational event
    const event = await prisma.calendarEvent.create({
      data: {
        title,
        date,
        time: time || null,
        eventType: type,
        location: location || null,
        description: description || null,
        associateId,
        caseId,
        clientId,
        additionalAssociates: addAssocStr || null,
        additionalClients: addClientStr || null,
        additionalEmails: addEmailStr || null,
        visibility,
        visibilityLocked,
        createdById: user.id
      },
      include: {
        associate: true,
        case: true,
        client: true,
      }
    });

    // Create assignments in EventAssociate junction table
    if (associateId) {
      await prisma.eventAssociate.create({
        data: {
          eventId: event.id,
          associateId,
          allocatedById: user.id
        }
      });
    }

    // 4. Create reminders
    if (reminders && Array.isArray(reminders)) {
      if (reminders.length > 0) {
        await prisma.eventReminder.createMany({
          data: reminders.map((minutes: number) => ({
            eventId: event.id,
            triggerMinutesBefore: minutes,
            channel: "Email"
          }))
        });
      }
    } else if (type === "court" || type === "court_hearing" || type === "FilingDeadline") {
      // Default tiered reminders
      await prisma.eventReminder.createMany({
        data: [
          { eventId: event.id, triggerMinutesBefore: 10080 }, // 1 week
          { eventId: event.id, triggerMinutesBefore: 1440 },  // 1 day
          { eventId: event.id, triggerMinutesBefore: 120 }    // 2 hours
        ]
      });
    }

    // 5. Trigger notifications (Asynchronously) if sendEmails is true
    if (sendEmails !== false) {
      broadcastEventChange(event.id, "create").catch((err) => {
        console.error("[POST /api/calendar] Broadcaster failed:", err);
      });
    }

    // 6. Sync outbound to Google Calendar (Asynchronously)
    syncOutbound(event.id).catch((err) => {
      console.error("[POST /api/calendar] Outbound sync failed:", err);
    });

    // Fetch the final created event with reminders included
    const finalEvent = await prisma.calendarEvent.findUnique({
      where: { id: event.id },
      include: {
        associate: true,
        case: true,
        client: true,
        reminders: true,
      }
    });

    if (!finalEvent) {
      return NextResponse.json({ error: "Failed to load created event" }, { status: 500 });
    }

    // Return the created event formatted for backward-compatibility
    const responseEvent = {
      id: finalEvent.id,
      title: finalEvent.title,
      date: finalEvent.date,
      time: finalEvent.time,
      type: finalEvent.eventType,
      location: finalEvent.location || "",
      description: finalEvent.description || "",
      matterId: finalEvent.case?.caseNumber || "",
      associate: finalEvent.associate ? `${finalEvent.associate.firstName} ${finalEvent.associate.lastName}` : "No Primary Associate",
      caseId: finalEvent.caseId,
      associateId: finalEvent.associateId,
      clientId: finalEvent.clientId,
      additionalAssociates: finalEvent.additionalAssociates || "",
      additionalClients: finalEvent.additionalClients || "",
      additionalEmails: finalEvent.additionalEmails || "",
      reminders: finalEvent.reminders.map((r) => ({
        id: r.id,
        triggerMinutesBefore: r.triggerMinutesBefore,
        channel: r.channel,
        isTriggered: r.isTriggered,
      })),
    };

    return NextResponse.json(responseEvent, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/calendar error:", error);
    return NextResponse.json({ error: error.message || "Failed to create event" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// DELETE /api/calendar — Delete a calendar event (scoping permissions)
export async function DELETE(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const sendEmailsParam = searchParams.get("sendEmails");
    const sendEmails = sendEmailsParam === null || sendEmailsParam === "true";

    if (!id) {
      return NextResponse.json({ error: "Event ID is required" }, { status: 400 });
    }

    // Get event data
    const eventObj = await prisma.calendarEvent.findUnique({
      where: { id },
      include: {
        associate: true,
        case: true,
        client: true,
      }
    });

    if (!eventObj) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    // Security check: Associate can only delete their own events
    if (user.role !== "ADMIN" && eventObj.createdById !== user.id) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 }); // Hide existence
    }

    await prisma.calendarEvent.delete({
      where: { id },
    });

    // Dispatch cancelation email notifications if sendEmails is true
    if (sendEmails) {
      broadcastEventChange(id, "cancel", eventObj).catch((err) => {
        console.error("[DELETE /api/calendar] Cancel broadcaster failed:", err);
      });
    }

    // Sync deletion to Google Calendar
    if (eventObj.googleEventId) {
      syncOutbound(id, true, eventObj.googleEventId).catch((err) => {
        console.error("[DELETE /api/calendar] Outbound delete sync failed:", err);
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE /api/calendar error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete event" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}

// PATCH /api/calendar — Update an existing calendar event
export async function PATCH(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    const body = await request.json();
    const { 
      id, 
      title, 
      date, 
      time, 
      matterId, 
      associate, 
      type, 
      description, 
      location, 
      additionalAssociates, 
      additionalClients, 
      additionalEmails,
      sendEmails,
      reminders
    } = body;

    if (!id) {
      return NextResponse.json({ error: "Event ID is required" }, { status: 400 });
    }

    const existingEvent = await prisma.calendarEvent.findUnique({
      where: { id }
    });

    if (!existingEvent) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    // Security check: Associate can only modify their own events
    if (user.role !== "ADMIN" && existingEvent.createdById !== user.id) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    const updateData: any = {};

    if (title !== undefined) updateData.title = title;
    if (date !== undefined) updateData.date = date;
    if (time !== undefined) updateData.time = time;
    if (type !== undefined) updateData.eventType = type;
    if (description !== undefined) updateData.description = description;
    if (location !== undefined) updateData.location = location;

    if (additionalAssociates !== undefined) {
      updateData.additionalAssociates = Array.isArray(additionalAssociates) 
        ? additionalAssociates.join(",") 
        : additionalAssociates;
    }
    if (additionalClients !== undefined) {
      updateData.additionalClients = Array.isArray(additionalClients) 
        ? additionalClients.join(",") 
        : additionalClients;
    }
    if (additionalEmails !== undefined) {
      updateData.additionalEmails = Array.isArray(additionalEmails) 
        ? additionalEmails.join(",") 
        : additionalEmails;
    }

    if (associate !== undefined) {
      if (associate === "" || associate === "No Primary Associate" || associate === null) {
        updateData.associateId = null;
      } else {
        const resolvedAssociate = await prisma.user.findFirst({
          where: {
            role: "ASSOCIATE",
            OR: [
              { id: associate },
              { corporateUsername: associate },
              { email: associate },
              { firstName: { contains: associate } }
            ]
          }
        });
        if (resolvedAssociate) {
          updateData.associateId = resolvedAssociate.id;
        } else {
          updateData.associateId = null;
        }
      }
    }

    if (matterId !== undefined) {
      if (matterId === "" || matterId === null) {
        updateData.caseId = null;
        updateData.clientId = null;
      } else {
        const resolvedCase = await prisma.case.findFirst({
          where: {
            OR: [
              { id: matterId },
              { caseNumber: matterId }
            ]
          }
        });
        if (resolvedCase) {
          updateData.caseId = resolvedCase.id;
          updateData.clientId = resolvedCase.clientId;
        }
      }
    }

    // Update reminders if provided
    if (reminders !== undefined) {
      await prisma.eventReminder.deleteMany({
        where: { eventId: id }
      });

      if (Array.isArray(reminders) && reminders.length > 0) {
        await prisma.eventReminder.createMany({
          data: reminders.map((minutes: number) => ({
            eventId: id,
            triggerMinutesBefore: minutes,
            channel: "Email"
          }))
        });
      }
    }

    const event = await prisma.calendarEvent.update({
      where: { id },
      data: updateData,
      include: {
        associate: true,
        case: true,
        client: true,
        reminders: true,
      }
    });

    // Update EventAssociate junction table if associateId changed
    if (associate !== undefined) {
      await prisma.eventAssociate.deleteMany({
        where: { eventId: id }
      });
      if (event.associateId) {
        await prisma.eventAssociate.create({
          data: {
            eventId: id,
            associateId: event.associateId,
            allocatedById: user.id
          }
        });
      }
    }

    if (sendEmails !== false) {
      broadcastEventChange(event.id, "update").catch((err) => {
        console.error("[PATCH /api/calendar] Broadcaster failed:", err);
      });
    }

    syncOutbound(event.id).catch((err) => {
      console.error("[PATCH /api/calendar] Outbound sync failed:", err);
    });

    const responseEvent = {
      id: event.id,
      title: event.title,
      date: event.date,
      time: event.time,
      type: event.eventType,
      location: event.location || "",
      description: event.description || "",
      matterId: event.case?.caseNumber || "",
      associate: event.associate ? `${event.associate.firstName} ${event.associate.lastName}` : "No Primary Associate",
      caseId: event.caseId,
      associateId: event.associateId,
      clientId: event.clientId,
      googleEventId: event.googleEventId,
      additionalAssociates: event.additionalAssociates || "",
      additionalClients: event.additionalClients || "",
      additionalEmails: event.additionalEmails || "",
      reminders: event.reminders.map((r) => ({
        id: r.id,
        triggerMinutesBefore: r.triggerMinutesBefore,
        channel: r.channel,
        isTriggered: r.isTriggered,
      })),
    };

    return NextResponse.json(responseEvent);
  } catch (error: any) {
    console.error("PATCH /api/calendar error:", error);
    return NextResponse.json({ error: error.message || "Failed to update event" }, { status: error.message?.includes("Authentication") ? 401 : 500 });
  }
}
