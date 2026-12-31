import nodemailer from "nodemailer";
import { XLSX_TYPE } from "./xlsx";

const port = Number(process.env.SMTP_PORT) || 587;

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port,
  secure: port === 465,
  connectionTimeout: 15_000,
  greetingTimeout: 15_000,
  socketTimeout: 30_000,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// האם הוגדרה תיבה שממנה שולחים
export const isEmailConfigured = (): boolean =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

export async function sendHoursReport(toEmail: string, name: string, period: string, file: Buffer): Promise<void> {
  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: toEmail,
    subject: `דוח שעות – ${period}`,
    text: `שלום ${name},\n\nמצורף דוח השעות שלך לתאריכים ${period}.\n`,
    attachments: [{
      filename: "hours.xlsx",
      content: file,
      contentType: XLSX_TYPE,
    }],
  });
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function sendResetCode(toEmail: string, username: string, code: string): Promise<void> {
  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to: toEmail,
    subject: "קוד איפוס סיסמא — מערכת פראדי פרידמן",
    html: `
      <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 400px; margin: auto; padding: 24px; border: 1px solid #eee; border-radius: 8px;">
        <h2 style="color: #333;">איפוס סיסמא</h2>
        <p>קיבלנו בקשה לאיפוס הסיסמא שלך.</p>
        <p>שם המשתמש שלך: <strong>${escapeHtml(username)}</strong></p>
        <p>הקוד שלך לאיפוס הסיסמא הוא:</p>
        <div style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #4a90e2; text-align: center; padding: 16px 0;">
          ${code}
        </div>
        <p style="color: #888; font-size: 13px;">הקוד תקף ל-15 דקות בלבד.</p>
        <p style="color: #888; font-size: 13px;">אם לא ביקשת לאפס סיסמא, ניתן להתעלם מהודעה זו.</p>
      </div>
    `,
  });
}
