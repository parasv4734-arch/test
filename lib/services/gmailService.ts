import { prisma } from "../db";

export class GmailService {
  private getHeader(headers: any[], name: string): string {
    const header = headers.find(h => h.name.toLowerCase() === name.toLowerCase());
    return header ? header.value : "";
  }

  private getBody(payload: any): string {
    if (!payload) return "";
    if (payload.body && payload.body.data) {
      return Buffer.from(payload.body.data, 'base64url').toString('utf-8');
    }
    if (payload.parts) {
      for (const part of payload.parts) {
        const body = this.getBody(part);
        if (body) return body;
      }
    }
    return "";
  }

  async fetchEmails(accessToken: string, maxResults = 25) {
    console.log("[Gmail Service] Fetching latest messages from Gmail...");
    const query = encodeURIComponent("label:INBOX OR label:SENT");
    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${query}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!listRes.ok) {
      const errText = await listRes.text();
      throw new Error(`Failed to list Gmail messages: ${errText}`);
    }

    const listData = await listRes.json();
    const messages = listData.messages || [];
    console.log(`[Gmail Service] Found ${messages.length} messages to process.`);

    const syncedEmails = [];

    // Cleanup existing duplicate emails in the database
    try {
      const allEmails = await prisma.email.findMany({
        orderBy: { sentAt: "desc" },
      });
      const seen = new Set<string>();
      const duplicateIds: string[] = [];
      for (const email of allEmails) {
        const key = email.gmailMessageId 
          ? `id:${email.gmailMessageId}` 
          : `headers:${email.subject.trim()}:${email.from.trim()}:${email.to.trim()}:${Math.floor(new Date(email.sentAt).getTime() / 15000)}`;
        if (seen.has(key)) {
          duplicateIds.push(email.id);
        } else {
          seen.add(key);
        }
      }
      if (duplicateIds.length > 0) {
        console.log(`[Gmail Service] Cleaning up ${duplicateIds.length} duplicate emails...`);
        await prisma.email.deleteMany({
          where: { id: { in: duplicateIds } },
        });
      }
    } catch (cleanupErr) {
      console.error("[Gmail Service] Duplicates cleanup failed:", cleanupErr);
    }

    // Fetch cases to dynamically associate matching emails
    const cases = await prisma.case.findMany({
      include: { client: true },
    });

    for (const msgRef of messages) {
      const msgId = msgRef.id;

      // Avoid duplicates: Check if message is already synced by ID
      const existingById = await prisma.email.findFirst({
        where: { gmailMessageId: msgId },
      });

      if (existingById) {
        continue;
      }

      // Fetch full message details
      const detailRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msgId}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      if (!detailRes.ok) {
        console.warn(`[Gmail Service] Failed to fetch details for message ${msgId}. Skipping.`);
        continue;
      }

      const msg = await detailRes.json();
      const headers = msg.payload?.headers || [];
      const subject = this.getHeader(headers, "Subject") || "(No Subject)";
      const fromHeader = this.getHeader(headers, "From") || "";
      const toHeader = this.getHeader(headers, "To") || "";
      const dateHeader = this.getHeader(headers, "Date") || "";

      // Extract clean email addresses
      const extractEmail = (headerVal: string) => {
        const match = headerVal.match(/<([^>]+)>/);
        return match ? match[1].trim() : headerVal.trim();
      };
      
      const sender = extractEmail(fromHeader);
      const receiver = extractEmail(toHeader);
      const body = this.getBody(msg.payload) || msg.snippet || "";
      const date = dateHeader ? new Date(dateHeader) : new Date();
      
      const labelIds = msg.labelIds || [];
      const isUnread = labelIds.includes("UNREAD");
      const isStarred = labelIds.includes("STARRED");
      const isInbox = labelIds.includes("INBOX");
      const isSent = labelIds.includes("SENT");

      // Avoid duplicates: Check if message is already synced by header fields (for SMTP/mock parity)
      const existingByHeaders = await prisma.email.findFirst({
        where: {
          subject,
          from: fromHeader || sender,
          to: toHeader || receiver,
          sentAt: {
            gte: new Date(date.getTime() - 15000), // within 15 seconds
            lte: new Date(date.getTime() + 15000),
          }
        },
      });

      if (existingByHeaders) {
        // If it exists but doesn't have gmailMessageId, update it!
        if (!existingByHeaders.gmailMessageId) {
          console.log(`[Gmail Service] Merging Gmail Message ID ${msgId} into existing local email record: ${subject}`);
          await prisma.email.update({
            where: { id: existingByHeaders.id },
            data: {
              gmailMessageId: msgId,
              threadId: msg.threadId,
              sender,
              receiver,
              date,
              readStatus: !isUnread,
            }
          });
        }
        continue;
      }

      // Verify direction
      const settings = await prisma.emailSettings.findUnique({ where: { id: "default" } });
      const myEmail = settings?.gmailEmail || "";
      const direction = (isSent || sender.toLowerCase() === myEmail.toLowerCase()) ? "Sent" : "Received";

      // Scan attachments
      let hasAttachments = false;
      const scanPartsForAttachments = (parts: any[]) => {
        if (!parts) return;
        for (const part of parts) {
          if (part.filename && part.body?.attachmentId) {
            hasAttachments = true;
          }
          if (part.parts) scanPartsForAttachments(part.parts);
        }
      };
      if (msg.payload?.parts) {
        scanPartsForAttachments(msg.payload.parts);
      }

      // Find case mapping
      let matchedCaseId = null;
      const caseNumMatch = subject.match(/\b\d{4}-\d{4}\b/) || body.match(/\b\d{4}-\d{4}\b/);
      if (caseNumMatch) {
        const matchedCase = cases.find(c => c.caseNumber === caseNumMatch[0]);
        if (matchedCase) matchedCaseId = matchedCase.id;
      }

      if (!matchedCaseId) {
        const matchedCase = cases.find(c => 
          c.client.email.toLowerCase() === sender.toLowerCase() ||
          c.client.email.toLowerCase() === receiver.toLowerCase()
        );
        if (matchedCase) matchedCaseId = matchedCase.id;
      }

      // Insert/Sync to DB
      const newEmail = await prisma.email.create({
        data: {
          from: fromHeader || sender,
          to: toHeader || receiver,
          subject,
          body,
          direction,
          status: "Delivered",
          isRead: !isUnread,
          isStarred,
          isArchived: !isInbox && !isSent,
          attachmentPath: hasAttachments ? "attachment_present" : null,
          sentAt: date,
          caseId: matchedCaseId,
          // Sync specific new fields
          gmailMessageId: msgId,
          threadId: msg.threadId,
          sender,
          receiver,
          date,
          attachments: hasAttachments ? "attachment_present" : null,
          readStatus: !isUnread,
        },
      });

      syncedEmails.push(newEmail);
    }

    return syncedEmails;
  }

  async sendEmail(accessToken: string, to: string, subject: string, body: string, threadId?: string, parentMessageId?: string) {
    console.log(`[Gmail Service] Sending real email to ${to} via Gmail API (thread: ${threadId || "new"})...`);
    const utf8Subject = `=?utf-8?B?${Buffer.from(subject).toString('base64')}?=`;
    const messageParts = [
      `To: ${to}`,
      `Subject: ${utf8Subject}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'MIME-Version: 1.0',
    ];

    if (parentMessageId) {
      messageParts.push(`In-Reply-To: ${parentMessageId}`);
      messageParts.push(`References: ${parentMessageId}`);
    }

    messageParts.push('');
    messageParts.push(body);

    const rawMessage = messageParts.join('\n');
    const base64Safe = Buffer.from(rawMessage)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const requestBody: any = { raw: base64Safe };
    if (threadId) {
      requestBody.threadId = threadId;
    }

    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gmail API send failed: ${errText}`);
    }

    const data = await res.json();
    return {
      gmailMessageId: data.id,
      threadId: data.threadId,
    };
  }

  async updateEmailStatus(accessToken: string, gmailMessageId: string, isRead: boolean) {
    console.log(`[Gmail Service] Updating read status for ${gmailMessageId} to isRead=${isRead}`);
    const modifyBody = isRead 
      ? { removeLabelIds: ["UNREAD"] }
      : { addLabelIds: ["UNREAD"] };

    const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${gmailMessageId}/modify`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(modifyBody),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`[Gmail Service] Failed to modify labels on Gmail server: ${errText}`);
    }
  }
}

export const gmailService = new GmailService();
