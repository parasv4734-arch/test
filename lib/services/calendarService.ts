import { prisma } from "../db";

export class CalendarService {
  private parseDateTimeISO(dateStr: string, timeStr?: string | null): { start: string; end: string } {
    if (!timeStr) {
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

  async fetchEvents(accessToken: string) {
    console.log("[Calendar Service] Fetching Google Calendar events...");
    const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to fetch Google Calendar events: ${errText}`);
    }

    const data = await res.json();
    return data.items || [];
  }

  async createEvent(accessToken: string, event: any) {
    console.log(`[Calendar Service] Pushing new event to Google Calendar: ${event.title}`);
    const times = this.parseDateTimeISO(event.date, event.time);
    
    // Construct body
    const body = {
      summary: event.title,
      description: `Matter: ${event.case?.name || "N/A"}\nAssigned Associate: ${event.associate ? `${event.associate.firstName} ${event.associate.lastName}` : "N/A"}\n\n${event.description || ""}`,
      location: event.location || "",
      start: { dateTime: times.start },
      end: { dateTime: times.end },
    };

    const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google Calendar create event failed: ${errText}`);
    }

    const created = await res.json();
    return created;
  }

  async updateEvent(accessToken: string, googleEventId: string, event: any) {
    console.log(`[Calendar Service] Updating event ${googleEventId} on Google Calendar: ${event.title}`);
    const times = this.parseDateTimeISO(event.date, event.time);
    
    const body = {
      summary: event.title,
      description: `Matter: ${event.case?.name || "N/A"}\nAssigned Associate: ${event.associate ? `${event.associate.firstName} ${event.associate.lastName}` : "N/A"}\n\n${event.description || ""}`,
      location: event.location || "",
      start: { dateTime: times.start },
      end: { dateTime: times.end },
    };

    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${googleEventId}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google Calendar update event failed: ${errText}`);
    }

    const updated = await res.json();
    return updated;
  }

  async deleteEvent(accessToken: string, googleEventId: string) {
    console.log(`[Calendar Service] Deleting event ${googleEventId} on Google Calendar...`);
    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${googleEventId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (res.status !== 204 && !res.ok) {
      const errText = await res.text();
      throw new Error(`Google Calendar delete event failed: ${errText}`);
    }
  }
}

export const calendarService = new CalendarService();
