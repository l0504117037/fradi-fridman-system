import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface JwtPayload {
  id: string;
  username: string;
  role: "manager" | "employee";
}

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "נדרשת כניסה למערכת" });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET as string) as JwtPayload;
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: "טוקן לא תקין או פג תוקף — יש להתחבר מחדש" });
  }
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
