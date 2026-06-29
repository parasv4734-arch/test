import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { googleAuthService } from "@/lib/services/googleAuthService";

// Helper: Query Google Calendar API for a specific event
async function fetchGoogleEvent(eventId: string, accessToken: string) {
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${eventId}`, {
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    }
  });

  if (!res.ok) {
    console.error(`[Webhook Reconciliation] Failed to fetch Google event ${eventId}:`, await res.text());
    return null;
  }

  return await res.json();
}

// POST /api/calendar/webhook — Inbound reconciliation receiver
export async function POST(request: NextRequest) {
  try {
    // 1. Check if this is a Google Push Notification webhook or a test payload
    const googChannelId = request.headers.get("x-goog-channel-id");
    const googResourceState = request.headers.get("x-goog-resource-state"); // "exists", "not_exists", "sync"
    
    let eventPayload: any = null;
    let isCanceled = false;
    let googleEventId = "";

    // Load access token using googleAuthService
    let accessToken = "";
    try {
      accessToken = await googleAuthService.getAccessToken("default");
    } catch (err) {
      console.warn("[Webhook Reconciliation] No active/connected Google Account found or token refresh failed:", err);
    }

    if (googChannelId) {
      // It's a real Google Webhook notification. We need to query changed events.
      // For a specific resource notification, Google sends the resource URI in headers.
      // Since it's a notification that *something* changed, we can inspect the changed event.
      // Usually, Google sends 'sync' or 'exists'. If it is an event detail update, they might not send the event body.
      // For high fidelity, we can parse custom headers or read request body if Google provides it.
      // If the body is empty, we will read the request JSON.
      try {
        const bodyText = await request.text();
        if (bodyText) {
          const parsed = JSON.parse(bodyText);
          googleEventId = parsed.id || "";
          isCanceled = parsed.status === "cancelled";
          eventPayload = parsed;
        }
      } catch (err) {
        console.warn("[Webhook] Parse real webhook body failed (empty body expected on notifications):", err);
      }
    } else {
      // It's a simulated/test sync webhook trigger payload
      const body = await request.json();
      eventPayload = body.event;
      googleEventId = body.googleEventId || (eventPayload ? eventPayload.id : "");
      isCanceled = body.status === "cancelled" || (eventPayload && eventPayload.status === "cancelled");
    }

    if (!googleEventId) {
      // If no ID is found (e.g. a general sync channel verification), return 200 OK
      return NextResponse.json({ success: true, message: "Channel synced successfully" });
    }

    console.log(`[Webhook Reconciliation] Inbound sync notice for Google ID: ${googleEventId}, Canceled: ${isCanceled}`);

    // Find if the event exists in our local DB
    const localEvent = await prisma.calendarEvent.findFirst({
      where: { googleEventId: googleEventId },
      include: { case: true }
    });

    // Handle Canceled / Deleted event
    if (isCanceled) {
      if (localEvent) {
        await prisma.calendarEvent.delete({
          where: { id: localEvent.id }
        });
        console.log(`[Webhook Reconciliation] Deleted canceled event: ${localEvent.title}`);
        return NextResponse.json({ success: true, action: "deleted" });
      }
      return NextResponse.json({ success: true, action: "none" });
    }

    // Retrieve full event payload from Google if we don't have it yet
    if (!eventPayload && accessToken) {
      eventPayload = await fetchGoogleEvent(googleEventId, accessToken);
    }

    if (!eventPayload) {
      return NextResponse.json({ error: "Could not fetch event payload from Google Calendar API" }, { status: 400 });
    }

    // Extract values from Google Event payload
    const title = eventPayload.summary || "(No Title)";
    const description = eventPayload.description || "";
    const location = eventPayload.location || "";
    
    // Parse Google start/end times
    let startIso = eventPayload.start?.dateTime || eventPayload.start?.date;
    let endIso = eventPayload.end?.dateTime || eventPayload.end?.date;
    
    if (!startIso) {
      return NextResponse.json({ error: "Invalid start time from Google event" }, { status: 400 });
    }

    // Convert start time back to date string ("YYYY-MM-DD") and time string ("HH:MM AM/PM")
    const startDateObj = new Date(startIso);
    const dateStr = startDateObj.toISOString().split("T")[0]; // "YYYY-MM-DD"
    
    let timeStr: string | null = null;
    if (eventPayload.start?.dateTime) {
      let hours = startDateObj.getHours();
      const minutes = startDateObj.getMinutes().toString().padStart(2, "0");
      const ampm = hours >= 12 ? "PM" : "AM";
      hours = hours % 12;
      hours = hours ? hours : 12; // the hour '0' should be '12'
      timeStr = `${hours.toString().padStart(2, "0")}:${minutes} ${ampm}`;
    }

    // ─── Loop Prevention Signature Check ───
    if (localEvent) {
      const isIdentical = 
        localEvent.title === title &&
        localEvent.date === dateStr &&
        localEvent.time === timeStr &&
        (localEvent.location || "") === location &&
        (localEvent.description || "").includes(description);

      if (isIdentical) {
        console.log(`[Webhook Reconciliation] Ignored identical update for "${title}" to prevent feedback loops.`);
        return NextResponse.json({ success: true, action: "ignored_feedback_loop" });
      }
    }

    // ─── Case Auto-Linking Logic ───
    let caseId = localEvent?.caseId || null;
    let clientId = localEvent?.clientId || null;

    if (!caseId) {
      // Scan Google Calendar title and description for a case number (e.g. "2024-0892")
      const caseNumMatch = title.match(/\b\d{4}-\d{4}\b/) || description.match(/\b\d{4}-\d{4}\b/);
      if (caseNumMatch) {
        const matchedCase = await prisma.case.findFirst({
          where: { caseNumber: caseNumMatch[0] }
        });
        if (matchedCase) {
          caseId = matchedCase.id;
          clientId = matchedCase.clientId;
          console.log(`[Webhook Reconciliation] Auto-linked event "${title}" to Case ${matchedCase.caseNumber}`);
        }
      }
    }

    // Resolve Associate to assign (default: Marcus Thorne, or associate of local event)
    let associateId = localEvent?.associateId || "a1";

    if (localEvent) {
      // Update existing local event
      await prisma.calendarEvent.update({
        where: { id: localEvent.id },
        data: {
          title,
          date: dateStr,
          time: timeStr,
          location: location || null,
          description: description || null,
          caseId,
          clientId,
        }
      });
      console.log(`[Webhook Reconciliation] Updated local event: "${title}"`);
      return NextResponse.json({ success: true, action: "updated" });
    } else {
      // Create a brand new local event since it was created in Google Calendar directly
      const created = await prisma.calendarEvent.create({
        data: {
          title,
          date: dateStr,
          time: timeStr,
          eventType: "meeting", // Default direct additions to meeting
          location: location || null,
          description: description || "Synced from Google Calendar directly",
          googleEventId,
          caseId,
          clientId,
          associateId
        }
      });
      console.log(`[Webhook Reconciliation] Created new local event: "${title}"`);
      return NextResponse.json({ success: true, action: "created", id: created.id });
    }

  } catch (error) {
    console.error("POST /api/calendar/webhook error:", error);
    return NextResponse.json({ error: "Failed to reconcile inbound calendar event" }, { status: 500 });
  }
}
