import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import User from "../models/User";

export interface JwtPayload {
  id: string;
  username: string;
  role: "manager" | "employee";
  v?: number; // tokenVersion בזמן ההתחברות
}

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "נדרשת כניסה למערכת" });
    return;
  }

  const token = authHeader.slice(7);
  let payload: JwtPayload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET as string) as JwtPayload;
  } catch {
    res.status(401).json({ error: "טוקן לא תקין או פג תוקף — יש להתחבר מחדש" });
    return;
  }

  // ההתחברות ארוכה, לכן בודקים בכל בקשה שהמשתמש עדיין קיים ושהסיסמה לא הוחלפה.
  // תקלה במסד מחזירה 500 ולא 401, כדי לא לנתק משתמשות סתם
  let user;
  try {
    user = await User.findById(payload.id).select("username role tokenVersion");
  } catch {
    res.status(500).json({ error: "תקלה זמנית, יש לנסות שוב" });
    return;
  }
  if (!user || (user.tokenVersion ?? 0) !== (payload.v ?? 0)) {
    res.status(401).json({ error: "החיבור פג — יש להתחבר מחדש" });
    return;
  }

  req.user = { id: String(user._id), username: user.username, role: user.role };
  next();
}

export function requireRole(role: "manager" | "employee") {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || req.user.role !== role) {
      res.status(403).json({ error: "אין הרשאה לפעולה זו" });
      return;
    }
    next();
  };
}

export const isManager = (req: Request): boolean => req.user?.role === "manager";

// מנהלת - הכל. עובדת - רק קריאת הרשימה (נדרש לבחירת פריט בלוח השנה),
// והשדות שהיא מקבלת מצומצמים בתוך ה-controller
export function managerOrListOnly(req: Request, res: Response, next: NextFunction): void {
  if (isManager(req) || (req.method === "GET" && req.path === "/")) return next();
  res.status(403).json({ error: "אין הרשאה לפעולה זו" });
}
