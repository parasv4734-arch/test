import { prisma } from "../db";
import { googleAuthService } from "./googleAuthService";
import { gmailService } from "./gmailService";
import { calendarService } from "./calendarService";

export class SyncService {
  async syncGmail(userId = "default") {
    try {
      console.log(`[Sync Service] Starting Gmail sync for user: ${userId}`);
      const accessToken = await googleAuthService.getAccessToken(userId);
      const settings = await prisma.emailSettings.findUnique({ where: { id: userId } });
      
      const newEmails = await gmailService.fetchEmails(accessToken);
      console.log(`[Sync Service] Gmail fetch completed. ${newEmails.length} new emails synced.`);

      if (settings?.autoReplyEnabled && newEmails.length > 0) {
        for (const email of newEmails) {
          if (email.direction === "Received" && email.from) {
            console.log(`[Sync Service] Dispatching Auto-Reply to ${email.from}...`);
            const subject = settings.autoReplySubject || "Out of Office";
            const body = settings.autoReplyBody || "";
            
            try {
              const sentResult = await gmailService.sendEmail(accessToken, email.from, subject, body);
              // Save sent record
              await prisma.email.create({
                data: {
                  from: settings.gmailEmail || "me@gmail.com",
                  to: email.from,
                  subject,
                  body,
                  direction: "Sent",
                  status: "Delivered",
                  isRead: true,
                  caseId: email.caseId,
                  gmailMessageId: sentResult.gmailMessageId,
                  threadId: sentResult.threadId,
                  sender: settings.gmailEmail || "me@gmail.com",
                  receiver: email.from,
                  date: new Date(),
                  readStatus: true,
                }
              });
              console.log(`[Sync Service] Saved Auto-Reply record for ${email.from}`);
            } catch (autoErr) {
              console.error("[Sync Service] Auto-Reply dispatch failed:", autoErr);
            }
          }
        }
      }

      return { success: true, syncedCount: newEmails.length };
    } catch (error: any) {
      console.error(`[Sync Service] Gmail sync failed for user ${userId}:`, error);
      return { success: false, error: error.message || String(error) };
    }
  }

  async syncCalendar(userId = "default") {
    try {
      console.log(`[Sync Service] Starting Calendar sync for user: ${userId}`);
      const accessToken = await googleAuthService.getAccessToken(userId);
      
      const gEvents = await calendarService.fetchEvents(accessToken);
      const googleEventIds = gEvents.map((e: any) => e.id).filter(Boolean);

      const localEvents = await prisma.calendarEvent.findMany({
        where: { googleEventId: { not: null } },
      });

      let createdCount = 0;
      let updatedCount = 0;
      let deletedCount = 0;

      const cases = await prisma.case.findMany();

      for (const gEvent of gEvents) {
        const gId = gEvent.id;
        const status = gEvent.status; // "confirmed" | "tentative" | "cancelled"
        const isCancelled = status === "cancelled";

        const localEvent = localEvents.find((e) => e.googleEventId === gId);

        if (isCancelled) {
          if (localEvent) {
            await prisma.calendarEvent.delete({ where: { id: localEvent.id } });
            deletedCount++;
          }
          continue;
        }

        const title = gEvent.summary || "(No Title)";
        const description = gEvent.description || "";
        const location = gEvent.location || "";
        
        const startData = gEvent.start || {};
        const endData = gEvent.end || {};
        const startIso = startData.dateTime || startData.date;
        const endIso = endData.dateTime || endData.date;
        
        if (!startIso) continue;

        const startDateObj = new Date(startIso);
        const dateStr = startDateObj.toISOString().split("T")[0]; // YYYY-MM-DD
        
        let timeStr: string | null = null;
        if (startData.dateTime) {
          let hours = startDateObj.getHours();
          const minutes = startDateObj.getMinutes().toString().padStart(2, "0");
          const ampm = hours >= 12 ? "PM" : "AM";
          hours = hours % 12;
          hours = hours ? hours : 12;
          timeStr = `${hours.toString().padStart(2, "0")}:${minutes} ${ampm}`;
        }

        // Case auto-linking
        let caseId = localEvent?.caseId || null;
        let clientId = localEvent?.clientId || null;

        const caseNumMatch = title.match(/\b\d{4}-\d{4}\b/) || description.match(/\b\d{4}-\d{4}\b/);
        if (!caseId && caseNumMatch) {
          const matchedCase = cases.find((c) => c.caseNumber === caseNumMatch[0]);
          if (matchedCase) {
            caseId = matchedCase.id;
            clientId = matchedCase.clientId;
          }
        }

        const associateId = localEvent?.associateId || "a1"; // default/fallback

        // Check if identical to prevent loop feedback
        if (localEvent) {
          const isIdentical =
            localEvent.title === title &&
            localEvent.date === dateStr &&
            localEvent.time === timeStr &&
            (localEvent.location || "") === location &&
            (localEvent.description || "").includes(description);

          if (!isIdentical) {
            await prisma.calendarEvent.update({
              where: { id: localEvent.id },
              data: {
                title,
                description,
                date: dateStr,
                time: timeStr,
                location: location || null,
                caseId,
                clientId,
                // real Google Calendar specific fields
                startTime: startIso ? new Date(startIso) : null,
                endTime: endIso ? new Date(endIso) : null,
                matterId: caseNumMatch ? caseNumMatch[0] : (localEvent.matterId || null),
                syncStatus: "Synced",
              },
            });
            updatedCount++;
          }
        } else {
          // Create new local event
          const caseNumMatch = title.match(/\b\d{4}-\d{4}\b/) || description.match(/\b\d{4}-\d{4}\b/);
          await prisma.calendarEvent.create({
            data: {
              title,
              description: description || "Synced from Google Calendar",
              eventType: "meeting", // default
              date: dateStr,
              time: timeStr,
              location: location || null,
              caseId,
              clientId,
              associateId,
              googleEventId: gId,
              // real Google Calendar specific fields
              startTime: startIso ? new Date(startIso) : null,
              endTime: endIso ? new Date(endIso) : null,
              matterId: caseNumMatch ? caseNumMatch[0] : null,
              syncStatus: "Synced",
            },
          });
          createdCount++;
        }
      }

      // Cleanup local events that were deleted on Google Calendar
      for (const localEvent of localEvents) {
        if (localEvent.googleEventId && !googleEventIds.includes(localEvent.googleEventId)) {
          await prisma.calendarEvent.delete({ where: { id: localEvent.id } });
          deletedCount++;
        }
      }

      return {
        success: true,
        createdCount,
        updatedCount,
        deletedCount,
      };
    } catch (error: any) {
      console.error(`[Sync Service] Calendar sync failed for user ${userId}:`, error);
      return { success: false, error: error.message || String(error) };
    }
  }

  startBackgroundSync() {
    const globalRef = global as any;
    if (globalRef.__syncIntervalRegistered) {
      return;
    }

    console.log("[Sync Service] Initializing background Google Workspace synchronization interval...");
    const interval = setInterval(async () => {
      try {
        const connectedAccounts = await prisma.googleAccount.findMany();
        for (const account of connectedAccounts) {
          console.log(`[Sync Service Background] Syncing for account: ${account.googleEmail}`);
          await this.syncGmail(account.userId);
          await this.syncCalendar(account.userId);
        }
      } catch (err) {
        console.error("[Sync Service Background] Error during background synchronization:", err);
      }
    }, 30000);

    globalRef.__syncIntervalRegistered = interval;
  }
}

export const syncService = new SyncService();

// Auto-start background sync in dev/production environments
syncService.startBackgroundSync();
