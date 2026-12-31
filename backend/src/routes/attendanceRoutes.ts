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
  addHoursToMonth,
  emailHours,
  requestHours,
  requestPunch,
  exportOwnHours,
  approvePunch,
  rejectPunch,
  countRequests,
  approveRequest,
  rejectRequest,
  exportHours,
  paySalaries,
  updateSalaryPayment,
} from "../controllers/attendanceController";

const router = Router();

// החתמה עם קוד אישי - כל משתמשת מחוברת
router.post("/clock/status", clockStatus);
router.post("/clock/in", clockIn);
router.post("/clock/out", clockOut);
router.post("/clock/email", emailHours);
router.post("/clock/hours", requestHours);
router.post("/clock/punch", requestPunch);
router.post("/clock/export", exportOwnHours);

// צפייה ותיקון - מנהלת בלבד
router.use(requireRole("manager"));
router.get("/", listAttendance);
router.post("/", createAttendance);
router.get("/requests/count", countRequests);
router.post("/requests/:id/approve", approveRequest);
router.delete("/requests/:id", rejectRequest);
router.post("/punch-requests/:id/approve", approvePunch);
router.delete("/punch-requests/:id", rejectPunch);
router.post("/add-to-month", addHoursToMonth);
router.get("/export", exportHours);
router.post("/salaries", paySalaries);
router.patch("/salaries/:id/payments/:index", updateSalaryPayment);
router.put("/:id", updateAttendance);
router.delete("/:id", deleteAttendance);

export default router;
