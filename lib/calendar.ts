import { prisma } from "./db";
import { sendEmail } from "./email";
import { encryptToken, decryptToken } from "./crypto";
import { googleAuthService } from "./services/googleAuthService";
import { calendarService } from "./services/calendarService";

// ─── 1. iCalendar (ICS) Generation ───

function getICSDateProps(dateStr: string, timeStr?: string | null) {
  // dateStr is in YYYY-MM-DD format
  if (!timeStr) {
    // All day event format
    const clean = dateStr.replace(/-/g, "");
    
    // Add one day for DTEND in all day events
    const dateObj = new Date(dateStr + "T00:00:00");
    dateObj.setDate(dateObj.getDate() + 1);
    const endY = dateObj.getFullYear();
    const endM = (dateObj.getMonth() + 1).toString().padStart(2, "0");
    const endD = dateObj.getDate().toString().padStart(2, "0");
    
    return {
      start: `;VALUE=DATE:${clean}`,
      end: `;VALUE=DATE:${endY}${endM}${endD}`
    };
  }

  // Parse time (e.g. "10:00 AM" or "02:30 PM")
  const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  let hours = 9;
  let minutes = 0;
  if (match) {
    hours = parseInt(match[1], 10);
    minutes = parseInt(match[2], 10);
    const ampm = match[3].toUpperCase();
    if (ampm === "PM" && hours < 12) hours += 12;
    if (ampm === "AM" && hours === 12) hours = 0;
  }

  const startObj = new Date(`${dateStr}T${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:00`);
  // Default end time is 1 hour after start
  const endObj = new Date(startObj.getTime() + 60 * 60 * 1000);

  const formatUTC = (d: Date) => {
    const y = d.getUTCFullYear();
    const m = (d.getUTCMonth() + 1).toString().padStart(2, "0");
    const day = d.getUTCDate().toString().padStart(2, "0");
    const hh = d.getUTCHours().toString().padStart(2, "0");
    const mm = d.getUTCMinutes().toString().padStart(2, "0");
    const ss = d.getUTCSeconds().toString().padStart(2, "0");
    return `${y}${m}${day}T${hh}${mm}${ss}Z`;
  };

  return {
    start: `:${formatUTC(startObj)}`,
    end: `:${formatUTC(endObj)}`
  };
}

export function generateICSString(event: {
  id: string;
  title: string;
  description?: string | null;
  date: string;
  time?: string | null;
  location?: string | null;
  associate?: { name: string; email: string } | null;
  client?: { name: string; email: string } | null;
  additionalAssociatesList?: Array<{ name: string; email: string }>;
  additionalClientsList?: Array<{ name: string; email: string }>;
  additionalEmailsList?: string[];
}, action: "REQUEST" | "CANCEL" = "REQUEST"): string {
  const dates = getICSDateProps(event.date, event.time);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LEXDOCX Enterprise Calendar System//",
    `METHOD:${action}`,
    "BEGIN:VEVENT",
    `UID:${event.id}@lexdocx.com`,
    `DTSTAMP:${stamp}`,
    `DTSTART${dates.start}`,
    `DTEND${dates.end}`,
    `SUMMARY:${event.title}`,
    `DESCRIPTION:${event.description || ""}`,
    `LOCATION:${event.location || "N/A"}`,
    "ORGANIZER;CN=LEXDOCX Notification Service:mailto:no-reply@lexdocx.com",
  ];

  if (event.associate) {
    ics.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${event.associate.name}:mailto:${event.associate.email}`);
  }
  if (event.client) {
    ics.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${event.client.name}:mailto:${event.client.email}`);
  }

  if (event.additionalAssociatesList) {
    for (const assoc of event.additionalAssociatesList) {
      ics.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${assoc.name}:mailto:${assoc.email}`);
    }
  }
  if (event.additionalClientsList) {
    for (const cli of event.additionalClientsList) {
      ics.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${cli.name}:mailto:${cli.email}`);
    }
  }
  if (event.additionalEmailsList) {
    for (const email of event.additionalEmailsList) {
      ics.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${email}:mailto:${email}`);
    }
  }

  ics.push("END:VEVENT");
  ics.push("END:VCALENDAR");

  return ics.join("\r\n");
}

// ─── 2. Notification Broadcaster ───

export async function broadcastEventChange(eventId: string, updateType: "create" | "update" | "cancel", deletedEventData?: any) {
  try {
    let event: any = null;
    if (updateType !== "cancel") {
      event = await prisma.calendarEvent.findUnique({
        where: { id: eventId },
        include: {
          associate: true,
          client: true,
          case: true,
        }
      });
    } else {
      event = deletedEventData;
    }

    if (!event) {
      console.warn(`[Broadcaster] Event not found for ID: ${eventId}. Skipping notifications.`);
      return;
    }

    // Resolve additional associates details
    const additionalAssociatesList: Array<{ name: string; email: string }> = [];
    if (event.additionalAssociates) {
      const additionalAssociateIds = event.additionalAssociates.split(",").map((s: string) => s.trim()).filter(Boolean);
      if (additionalAssociateIds.length > 0) {
        const addAssociates = await prisma.user.findMany({
          where: { id: { in: additionalAssociateIds } }
        });
        for (const assoc of addAssociates) {
          additionalAssociatesList.push({ name: `${assoc.firstName} ${assoc.lastName}`, email: assoc.email });
        }
      }
    }

    // Resolve additional clients details
    const additionalClientsList: Array<{ name: string; email: string }> = [];
    if (event.additionalClients) {
      const additionalClientIds = event.additionalClients.split(",").map((s: string) => s.trim()).filter(Boolean);
      if (additionalClientIds.length > 0) {
        const addClients = await prisma.client.findMany({
          where: { id: { in: additionalClientIds } }
        });
        for (const cli of addClients) {
          additionalClientsList.push({ name: cli.name, email: cli.email });
        }
      }
    }

    // Resolve additional external emails
    const additionalEmailsList: string[] = [];
    if (event.additionalEmails) {
      const addEmails = event.additionalEmails.split(",").map((s: string) => s.trim().toLowerCase()).filter(Boolean);
      for (const email of addEmails) {
        if (!additionalEmailsList.includes(email)) {
          additionalEmailsList.push(email);
        }
      }
    }

    const action = updateType === "cancel" ? "CANCEL" : "REQUEST";
    const icsString = generateICSString({
      id: event.id,
      title: event.title,
      description: event.description,
      date: event.date,
      time: event.time,
      location: event.location,
      associate: event.associate ? { name: `${event.associate.firstName} ${event.associate.lastName}`, email: event.associate.email } : null,
      client: event.client ? { name: event.client.name, email: event.client.email } : null,
      additionalAssociatesList,
      additionalClientsList,
      additionalEmailsList,
    }, action);

    // Get Managing Partner Email from settings
    const settings = await prisma.emailSettings.findUnique({ where: { id: "default" } });
    const managingPartnerEmail = (settings?.gmailConnected && settings?.gmailEmail) ? settings.gmailEmail : "m.thorne@lexdocx.com";

    // Setup recipients list
    const recipients: Array<{ email: string; role: string }> = [
      { email: managingPartnerEmail, role: "Managing Partner" }
    ];

    if (event.associate?.email && event.associate.email.toLowerCase() !== managingPartnerEmail.toLowerCase()) {
      recipients.push({ email: event.associate.email, role: "Assigned Associate" });
    }
    if (event.client?.email) {
      recipients.push({ email: event.client.email, role: "Client" });
    }

    // Add additional associates and clients
    for (const assoc of additionalAssociatesList) {
      if (assoc.email && !recipients.some(r => r.email.toLowerCase() === assoc.email.toLowerCase())) {
        recipients.push({ email: assoc.email, role: `Associate (${assoc.name})` });
      }
    }
    for (const cli of additionalClientsList) {
      if (cli.email && !recipients.some(r => r.email.toLowerCase() === cli.email.toLowerCase())) {
        recipients.push({ email: cli.email, role: `Client (${cli.name})` });
      }
    }

    // Add additional external emails
    for (const email of additionalEmailsList) {
      if (!recipients.some(r => r.email.toLowerCase() === email)) {
        recipients.push({ email, role: "Participant (External)" });
      }
    }

    const attachment = {
      filename: "invite.ics",
      content: icsString,
      contentType: "text/calendar; charset=utf-8; method=" + action,
    };

    console.log(`[Broadcaster] Dispatching notifications to ${recipients.length} recipients for event: ${event.title}`);

    // Send emails in parallel
    await Promise.all(
      recipients.map(async (recipient) => {
        const subject = `[${updateType.toUpperCase()}] Legal Event Invitation: ${event.title}`;
        
        let dateDisplay = event.date;
        if (event.time) dateDisplay += ` at ${event.time}`;

        const body = `Dear ${recipient.role},

An event relating to Case Ref: ${event.case?.caseNumber || "N/A"} (${event.case?.name || "N/A"}) has been ${updateType}d.

Event Details:
- Title: ${event.title}
- Date/Time: ${dateDisplay}
- Location: ${event.location || "N/A"}
- Description: ${event.description || "N/A"}

Please see the attached calendar file (.ics) to add or update this event in your calendar.

Best regards,
LEXDOCX Notification Service`;

        try {
          await sendEmail({
            to: recipient.email,
            subject,
            body,
            attachment,
            caseId: event.caseId,
            skipDbRecord: true, // Don't pollute user inbox with system invites
          });
          console.log(`[Broadcaster] Email sent to ${recipient.role} (${recipient.email})`);
        } catch (sendErr) {
          console.error(`[Broadcaster] Failed to email ${recipient.email}:`, sendErr);
        }
      })
    );

  } catch (error) {
    console.error("[Broadcaster] Notification broadcast error:", error);
  }
}

// ─── 3. Google Calendar API Two-Way Sync ───

async function refreshAccessToken(refreshTokenEncrypted: string): Promise<string> {
  const refreshToken = decryptToken(refreshTokenEncrypted);
  if (!refreshToken) throw new Error("No refresh token available");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "mock-client-id",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "mock-client-secret",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to refresh Google token: ${errText}`);
  }

  const data = await res.json();
  const newAccessToken = data.access_token;
  
  await prisma.emailSettings.update({
    where: { id: "default" },
    data: {
      gmailAccessToken: encryptToken(newAccessToken),
    },
  });

  return newAccessToken;
}

async function googleCalendarRequest(path: string, options: any = {}) {
  const settings = await prisma.emailSettings.findUnique({ where: { id: "default" } });
  if (!settings || !settings.gmailConnected || !settings.gmailRefreshToken) {
    console.log("[Google Calendar Sync] Sync skipped: account not connected.");
    return null;
  }

  let accessToken = decryptToken(settings.gmailAccessToken);
  
  const headers = {
    ...options.headers,
    "Authorization": `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  let res = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401) {
    console.log("[Google Calendar Sync] Access token expired, refreshing...");
    try {
      accessToken = await refreshAccessToken(settings.gmailRefreshToken);
      headers["Authorization"] = `Bearer ${accessToken}`;
      res = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
        ...options,
        headers,
      });
    } catch (refreshErr) {
      console.error("[Google Calendar Sync] Token refresh failed:", refreshErr);
      return null;
    }
  }

  if (!res.ok) {
    const errText = await res.text();
    console.error(`[Google Calendar Sync] Google API error on ${path}:`, errText);
    return null;
  }

  if (res.status === 204) {
    return { success: true };
  }

  return await res.json();
}

function parseDateTimeISO(dateStr: string, timeStr?: string | null): { start: string; end: string } {
  if (!timeStr) {
    // All day events
    return {
      start: `${dateStr}T09:00:00Z`,
      end: `${dateStr}T17:00:00Z`
    };
  }

  const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  let hours = 9;
  let minutes = 0;
  if (match) {
    hours = parseInt(match[1], 10);
    minutes = parseInt(match[2], 10);
    const ampm = match[3].toUpperCase();
    if (ampm === "PM" && hours < 12) hours += 12;
    if (ampm === "AM" && hours === 12) hours = 0;
  }

  const startObj = new Date(`${dateStr}T${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:00`);
  const endObj = new Date(startObj.getTime() + 60 * 60 * 1000);

  return {
    start: startObj.toISOString(),
    end: endObj.toISOString()
  };
}

export async function syncOutbound(eventId: string, isDelete = false, deletedGoogleEventId?: string) {
  try {
    const settings = await prisma.emailSettings.findUnique({ where: { id: "default" } });
    if (!settings || !settings.gmailConnected) {
      return;
    }

    let accessToken = "";
    try {
      accessToken = await googleAuthService.getAccessToken("default");
    } catch (err) {
      console.warn("[Outbound Sync] Google account not connected or token expired:", err);
      return;
    }

    if (isDelete) {
      if (deletedGoogleEventId) {
        console.log(`[Outbound Sync] Deleting Google Calendar event: ${deletedGoogleEventId}`);
        await calendarService.deleteEvent(accessToken, deletedGoogleEventId);
      }
      return;
    }

    const event = await prisma.calendarEvent.findUnique({
      where: { id: eventId },
      include: { case: true, associate: true }
    });

    if (!event) return;

    if (event.googleEventId) {
      console.log(`[Outbound Sync] Updating Google Calendar event: ${event.googleEventId}`);
      await calendarService.updateEvent(accessToken, event.googleEventId, event);
    } else {
      console.log("[Outbound Sync] Inserting new Google Calendar event");
      const created = await calendarService.createEvent(accessToken, event);

      if (created && created.id) {
        await prisma.calendarEvent.update({
          where: { id: eventId },
          data: { googleEventId: created.id }
        });
        console.log(`[Outbound Sync] Saved Google Event ID: ${created.id}`);
      }
    }
  } catch (error) {
    console.error("[Outbound Sync] Error during Google Calendar push:", error);
  }
}

export async function syncInbound() {
  try {
    // 1. Fetch Google Calendar events
    const data = await googleCalendarRequest("/calendars/primary/events");
    if (!data || !data.items) {
      console.warn("[Google Calendar Sync] No events fetched or Google integration not connected.");
      return { success: false, reason: "No events fetched or not connected" };
    }

    const googleEvents = data.items;
    const googleEventIds = googleEvents.map((item: any) => item.id).filter(Boolean);

    // 2. Fetch all local events that have a googleEventId
    const localEvents = await prisma.calendarEvent.findMany({
      where: { googleEventId: { not: null } }
    });

    let createdCount = 0;
    let updatedCount = 0;
    let deletedCount = 0;

    // 3. Reconcile from Google to Local
    for (const gEvt of googleEvents) {
      const gId = gEvt.id;
      const status = gEvt.status; // "confirmed" | "tentative" | "cancelled"
      
      const isCanceled = status === "cancelled";

      // Find local event
      const localEvt = localEvents.find(e => e.googleEventId === gId);

      if (isCanceled) {
        if (localEvt) {
          await prisma.calendarEvent.delete({ where: { id: localEvt.id } });
          deletedCount++;
        }
        continue;
      }

      const title = gEvt.summary || "(No Title)";
      const description = gEvt.description || "";
      const location = gEvt.location || "";
      
      const startIso = gEvt.start?.dateTime || gEvt.start?.date;
      if (!startIso) continue;

      const startDateObj = new Date(startIso);
      const dateStr = startDateObj.toISOString().split("T")[0]; // YYYY-MM-DD
      
      let timeStr: string | null = null;
      if (gEvt.start?.dateTime) {
        let hours = startDateObj.getHours();
        const minutes = startDateObj.getMinutes().toString().padStart(2, "0");
        const ampm = hours >= 12 ? "PM" : "AM";
        hours = hours % 12;
        hours = hours ? hours : 12;
        timeStr = `${hours.toString().padStart(2, "0")}:${minutes} ${ampm}`;
      }

      // Auto-linking case
      let caseId = localEvt?.caseId || null;
      let clientId = localEvt?.clientId || null;

      if (!caseId) {
        const caseNumMatch = title.match(/\b\d{4}-\d{4}\b/) || description.match(/\b\d{4}-\d{4}\b/);
        if (caseNumMatch) {
          const matchedCase = await prisma.case.findFirst({
            where: { caseNumber: caseNumMatch[0] }
          });
          if (matchedCase) {
            caseId = matchedCase.id;
            clientId = matchedCase.clientId;
          }
        }
      }

      const associateId = localEvt?.associateId || "a1"; // fallback default

      if (localEvt) {
        // Compare to prevent feedback loops
        const isIdentical =
          localEvt.title === title &&
          localEvt.date === dateStr &&
          localEvt.time === timeStr &&
          (localEvt.location || "") === location &&
          (localEvt.description || "").includes(description);

        if (!isIdentical) {
          await prisma.calendarEvent.update({
            where: { id: localEvt.id },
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
          updatedCount++;
        }
      } else {
        // Create new local event
        await prisma.calendarEvent.create({
          data: {
            title,
            date: dateStr,
            time: timeStr,
            eventType: "meeting",
            location: location || null,
            description: description || "Synced from Google Calendar",
            googleEventId: gId,
            caseId,
            clientId,
            associateId,
          }
        });
        createdCount++;
      }
    }

    // 4. Clean up local events that have a googleEventId but are no longer in Google Calendar list
    for (const localEvt of localEvents) {
      if (localEvt.googleEventId && !googleEventIds.includes(localEvt.googleEventId)) {
        await prisma.calendarEvent.delete({ where: { id: localEvt.id } });
        deletedCount++;
      }
    }

    return {
      success: true,
      createdCount,
      updatedCount,
      deletedCount
    };
  } catch (error) {
    console.error("[Google Calendar Sync] syncInbound error:", error);
    return { success: false, error: String(error) };
  }
}
