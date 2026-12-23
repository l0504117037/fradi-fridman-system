import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendResetCode(toEmail: string, code: string): Promise<void> {
  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to: toEmail,
    subject: "קוד איפוס סיסמא — מערכת פראדי פרידמן",
    html: `
      <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 400px; margin: auto; padding: 24px; border: 1px solid #eee; border-radius: 8px;">
        <h2 style="color: #333;">איפוס סיסמא</h2>
        <p>קיבלנו בקשה לאיפוס הסיסמא שלך.</p>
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
