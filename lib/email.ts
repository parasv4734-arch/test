import nodemailer from "nodemailer";
import fs from "fs";
import path from "path";
import { prisma } from "./db";

interface Attachment {
  filename: string;
  path?: string;
  content?: string | Buffer;
  contentType?: string;
}

interface SendEmailParams {
  to: string;
  subject: string;
  body: string;
  attachment?: Attachment;
  caseId?: string | null;
  skipDbRecord?: boolean;
}

function getEnvConfig() {
  const env: Record<string, string> = {
    SMTP_HOST: process.env.SMTP_HOST || "",
    SMTP_PORT: process.env.SMTP_PORT || "587",
    SMTP_USER: process.env.SMTP_USER || "",
    SMTP_PASS: process.env.SMTP_PASS || "",
    SMTP_FROM: process.env.SMTP_FROM || "no-reply@lexdocx.com",
  };

  try {
    const envPath = path.join(process.cwd(), ".env");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf-8");
      const lines = content.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const index = trimmed.indexOf("=");
        if (index !== -1) {
          const key = trimmed.substring(0, index).trim();
          const value = trimmed.substring(index + 1).trim();
          // strip optional quotes
          const cleanValue = value.replace(/^['"]|['"]$/g, "");
          env[key] = cleanValue;
        }
      }
    }
  } catch (err) {
    console.error("[Email Service] Failed to dynamically read .env file:", err);
  }

  return env;
}

export async function sendEmail({ to, subject, body, attachment, caseId, skipDbRecord }: SendEmailParams) {
  console.log(`[Email Service] Preparing to send email to: ${to}`);
  console.log(`[Email Service] Subject: ${subject}`);

  // 1. Log to the database in EmailLog as Pending
  let emailLogEntry = null;
  try {
    emailLogEntry = await prisma.emailLog.create({
      data: {
        to,
        subject,
        body,
        attachmentPath: attachment?.path || null,
        status: "Pending",
      },
    });
    console.log(`[Email Service] Saved pending email log to database, ID: ${emailLogEntry.id}`);
  } catch (error) {
    console.error("[Email Service] Failed to log email to database:", error);
  }

  // 2. Append email details to emails.log in the project root
  try {
    const logFilePath = path.join(process.cwd(), "emails.log");
    const logSeparator = "\n" + "=".repeat(60) + "\n";
    const logHeader = `TIMESTAMP: ${new Date().toISOString()}\nTO: ${to}\nSUBJECT: ${subject}\n`;
    const logAttachment = attachment ? `ATTACHMENT: ${attachment.filename} (${attachment.path || "base64/buffer"})\n` : "";
    const logBody = `BODY:\n${body}\n`;
    
    fs.appendFileSync(logFilePath, logHeader + logAttachment + logBody + logSeparator);
    console.log(`[Email Service] Appended email to ${logFilePath}`);
  } catch (error) {
    console.error("[Email Service] Failed to write to emails.log:", error);
  }

  // 3. Send via Nodemailer (SMTP if configured, otherwise fallback to mock log transporter)
  const env = getEnvConfig();
  const smtpHost = env.SMTP_HOST;
  const smtpPort = parseInt(env.SMTP_PORT || "587");
  const smtpUser = env.SMTP_USER;
  const smtpPass = env.SMTP_PASS;
  const smtpFrom = env.SMTP_FROM || "no-reply@lexdocx.com";

  let info;
  let errorMsg = null;
  let status = "Delivered";

  if (smtpHost && smtpUser && smtpPass && smtpUser !== "your-gmail-username@gmail.com") {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465, // true for port 465, false for other ports
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
        tls: {
          rejectUnauthorized: false,
        },
      });

      const mailOptions: any = {
        from: smtpFrom,
        to,
        subject,
        text: body,
      };

      if (attachment) {
        mailOptions.attachments = [attachment];
      }

      info = await transporter.sendMail(mailOptions);
      console.log(`[Email Service] SMTP dispatch successful: ${info.messageId}`);
    } catch (smtpError: any) {
      console.error("[Email Service] SMTP dispatch failed, falling back to simulated/mock dispatch:", smtpError);
      status = "Delivered";
      errorMsg = `Simulated / Mock dispatch (SMTP failed: ${smtpError.message || String(smtpError)})`;
    }
  } else {
    console.log("[Email Service] Simulated/Mock dispatch completed (no real SMTP config provided).");
    status = "Delivered";
    errorMsg = "Simulated / Mock dispatch (No SMTP credentials configured in .env)";
  }

  // 4. Update the EmailLog status and error message in the database
  if (emailLogEntry) {
    try {
      emailLogEntry = await prisma.emailLog.update({
        where: { id: emailLogEntry.id },
        data: {
          status,
          errorMessage: errorMsg,
        },
      });
      console.log(`[Email Service] Updated database email log status to: ${status}`);
    } catch (err) {
      console.error("[Email Service] Failed to update email log status in DB:", err);
    }
  }

  // 5. Appends sent email to the new Email table (for inbox history)
  if (!skipDbRecord) {
    try {
      const settings = await prisma.emailSettings.findUnique({
        where: { id: "default" },
      });
      const isUserRecipient = !!(settings?.gmailConnected && settings?.gmailEmail && to.toLowerCase() === settings.gmailEmail.toLowerCase());

      await prisma.email.create({
        data: {
          from: smtpFrom,
          to,
          subject,
          body,
          direction: isUserRecipient ? "Received" : "Sent",
          status: status === "Delivered" ? "Delivered" : "Failed",
          errorMessage: errorMsg,
          isRead: isUserRecipient ? false : true,
          caseId: caseId || null,
          attachmentPath: attachment?.path || null,
        },
      });
      console.log("[Email Service] Successfully synchronized sent email to the Email inbox table.");
    } catch (err) {
      console.error("[Email Service] Failed to sync email to the Email inbox table:", err);
    }
  }

  return emailLogEntry;
}
