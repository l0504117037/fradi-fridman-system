import { randomInt } from "crypto";
import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User";
import { sendResetCode } from "../utils/email";

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

// מקלדת של טלפון משנה "admin" ל-"Admin" או מוסיפה רווח, לכן מתעלמים מאותיות גדולות/קטנות
// ומרווחים בקצוות. קודם מחפשים התאמה מדויקת
const findByUsername = async (value: unknown) => {
  if (typeof value !== "string") return null;
  const username = value.trim();
  return (
    (await User.findOne({ username })) ??
    (await User.findOne({ username }).collation({ locale: "en", strength: 2 }))
  );
};

// POST /api/auth/login
export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      res.status(400).json({ error: "נדרשים שם משתמש וסיסמא" });
      return;
    }

    const user = await findByUsername(username);
    if (!user) {
      res.status(401).json({ error: "שם משתמש או סיסמא שגויים" });
      return;
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: "שם משתמש או סיסמא שגויים" });
      return;
    }

    const token = jwt.sign(
      { id: user._id, username: user.username, role: user.role, v: user.tokenVersion ?? 0 },
      process.env.JWT_SECRET as string,
      { expiresIn: "30d" }
    );

    res.json({ token, username: user.username, role: user.role });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

const RESET_MINUTES = 15;
const MAX_RESET_ATTEMPTS = 5; // ניחושים לכל קוד
const MAX_RESET_REQUESTS = 10; // קודים לכל כתובת ביממה
const DAY_MS = 24 * 60 * 60 * 1000;
const resetRequests = new Map<string, number[]>();

const normalizeEmail = (value: unknown): string =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

// סופר גם כתובות שלא קיימות, כדי שלא יהיה אפשר לגלות מי רשומה במערכת
const allowResetRequest = (email: string): boolean => {
  const since = Date.now() - DAY_MS;
  for (const [key, times] of resetRequests) {
    if (times[times.length - 1] < since) resetRequests.delete(key);
  }
  const recent = (resetRequests.get(email) ?? []).filter((t) => t > since);
  if (recent.length >= MAX_RESET_REQUESTS) return false;
  resetRequests.set(email, [...recent, Date.now()]);
  return true;
};

// POST /api/auth/forgot-password
export const forgotPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: "נדרשת כתובת מייל" });
      return;
    }
    if (!allowResetRequest(email)) {
      res.status(429).json({ error: "נשלחו כבר הרבה קודים לכתובת הזאת. יש לנסות שוב מחר" });
      return;
    }

    // אותה כתובת יכולה להיות רשומה לכמה משתמשות, ולכן כל אחת מקבלת קוד משלה עם שם המשתמש
    for (const user of await User.find({ email })) {
      const code = randomInt(100000, 1000000).toString();
      user.resetCode = await bcrypt.hash(code, 10);
      user.resetCodeExpiry = new Date(Date.now() + RESET_MINUTES * 60 * 1000);
      user.resetAttempts = 0;
      await user.save();
      await sendResetCode(user.email, user.username, code);
    }

    // אותה תשובה גם כשהכתובת לא קיימת
    res.json({ message: "אם הכתובת קיימת במערכת, נשלח אליה קוד" });
  } catch (err) {
    console.error("forgot-password failed:", getErrorMessage(err));
    res.status(500).json({ error: "שליחת המייל לא הצליחה. יש לנסות שוב בעוד כמה דקות" });
  }
};

// POST /api/auth/reset-password
export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { code, newPassword } = req.body ?? {};
    const email = normalizeEmail(req.body?.email);
    if (!email || typeof code !== "string" || !code || typeof newPassword !== "string") {
      res.status(400).json({ error: "נדרשים מייל, קוד וסיסמא חדשה" });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: "הסיסמא חייבת להכיל לפחות 6 תווים" });
      return;
    }

    for (const { _id } of await User.find({ email }, { _id: 1 })) {
      // הניסיון נספר לפני הבדיקה, כדי שגם ניחושים במקביל לא יעברו את המגבלה
      const user = await User.findOneAndUpdate(
        {
          _id,
          resetCode: { $ne: null },
          resetCodeExpiry: { $gt: new Date() },
          resetAttempts: { $not: { $gte: MAX_RESET_ATTEMPTS } },
        },
        { $inc: { resetAttempts: 1 } },
        { new: true }
      );
      if (!user?.resetCode || !(await bcrypt.compare(code.trim(), user.resetCode))) continue;

      const updated = await User.updateOne(
        { _id, resetCode: user.resetCode }, // הקוד טוב לפעם אחת בלבד
        {
          $set: { passwordHash: await bcrypt.hash(newPassword, 10), resetCode: null, resetCodeExpiry: null },
          $inc: { tokenVersion: 1 }, // מנתק מכשירים מחוברים
        }
      );
      if (updated.modifiedCount === 0) continue;
      res.json({ message: "הסיסמא עודכנה בהצלחה", username: user.username });
      return;
    }

    res.status(400).json({ error: "הקוד לא נכון או שפג תוקפו. אפשר לבקש קוד חדש" });
  } catch (err) {
    console.error("reset-password failed:", getErrorMessage(err));
    res.status(500).json({ error: "החלפת הסיסמא לא הצליחה. יש לנסות שוב" });
  }
};

// GET /api/auth/users  (manager only)
export const getUsers = async (_req: Request, res: Response): Promise<void> => {
  try {
    const users = await User.find({}, { passwordHash: 0, resetCode: 0, resetCodeExpiry: 0 });
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// POST /api/auth/users  (manager only)
export const createUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const { username, email, password, role } = req.body;
    if (!username || !email || !password) {
      res.status(400).json({ error: "נדרשים שם משתמש, מייל וסיסמא" });
      return;
    }

    if (typeof password !== "string" || password.length < 6) {
      res.status(400).json({ error: "הסיסמה צריכה להיות באורך 6 תווים לפחות" });
      return;
    }

    const exists = await findByUsername(username);
    if (exists) {
      res.status(409).json({ error: "שם משתמש כבר קיים" });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = new User({ username, email, passwordHash, role: role || "employee" });
    const saved = await user.save();

    res.status(201).json({
      _id: saved._id,
      username: saved.username,
      email: saved.email,
      role: saved.role,
    });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// PUT /api/auth/users/:id  (manager only)
export const updateUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const { username, email, role, password } = req.body;
    if (password && (typeof password !== "string" || password.length < 6)) {
      res.status(400).json({ error: "הסיסמה צריכה להיות באורך 6 תווים לפחות" });
      return;
    }
    const update: Record<string, unknown> = {};
    if (username) update.username = username;
    if (email) update.email = email.toLowerCase();
    if (role) update.role = role;
    if (password) {
      update.passwordHash = await bcrypt.hash(password, 10);
      update.$inc = { tokenVersion: 1 }; // מנתק מכשירים מחוברים
    }

    const user = await User.findByIdAndUpdate(req.params.id, update, { new: true, select: "-passwordHash -resetCode -resetCodeExpiry" });
    if (!user) {
      res.status(404).json({ error: "משתמש לא נמצא" });
      return;
    }
    res.json(user);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// DELETE /api/auth/users/:id  (manager only)
export const deleteUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      res.status(404).json({ error: "משתמש לא נמצא" });
      return;
    }
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};
