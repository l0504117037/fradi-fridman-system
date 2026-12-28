import { Router } from "express";
import { requireRole } from "../middleware/auth";
import {
  clockStatus,
  clockIn,
  clockOut,
  listAttendance,
  createAttendance,
  updateAttendance,
  deleteAttendance,
  applyToMonthly,
} from "../controllers/attendanceController";

const router = Router();

// החתמה עם קוד אישי - כל משתמשת מחוברת
router.post("/clock/status", clockStatus);
router.post("/clock/in", clockIn);
router.post("/clock/out", clockOut);

// צפייה ותיקון - מנהלת בלבד
router.use(requireRole("manager"));
router.get("/", listAttendance);
router.post("/", createAttendance);
router.post("/apply-to-monthly", applyToMonthly);
router.put("/:id", updateAttendance);
router.delete("/:id", deleteAttendance);

export default router;
