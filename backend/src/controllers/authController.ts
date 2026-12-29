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

// POST /api/auth/forgot-password
export const forgotPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email } = req.body;
    if (!email) {
      res.status(400).json({ error: "נדרשת כתובת מייל" });
      return;
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    // Always respond with success to avoid user enumeration
    if (!user) {
      res.json({ message: "אם הכתובת קיימת במערכת, נשלח אליה קוד" });
      return;
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const hashed = await bcrypt.hash(code, 10);

    user.resetCode = hashed;
    user.resetCodeExpiry = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    await sendResetCode(user.email, code);

    res.json({ message: "אם הכתובת קיימת במערכת, נשלח אליה קוד" });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// POST /api/auth/reset-password
export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      res.status(400).json({ error: "נדרשים מייל, קוד ו-סיסמא חדשה" });
      return;
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !user.resetCode || !user.resetCodeExpiry) {
      res.status(400).json({ error: "קוד לא תקין או שפג תוקפו" });
      return;
    }

    if (new Date() > user.resetCodeExpiry) {
      res.status(400).json({ error: "פג תוקף הקוד — יש לבקש קוד חדש" });
      return;
    }

    const valid = await bcrypt.compare(code, user.resetCode);
    if (!valid) {
      res.status(400).json({ error: "קוד לא נכון" });
      return;
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.resetCode = null;
    user.resetCodeExpiry = null;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1; // מנתק מכשירים מחוברים
    await user.save();

    res.json({ message: "הסיסמא עודכנה בהצלחה" });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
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
