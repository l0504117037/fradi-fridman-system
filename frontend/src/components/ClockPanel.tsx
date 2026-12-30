import { FormEvent, useEffect, useState } from "react";
import { CheckCircleOutlined, LoginOutlined, LogoutOutlined } from "@ant-design/icons";
import { attendanceApi } from "../api/attendance";
import { ClockStatus, PunchInput } from "../api/types";
import {
  formatDateKey, formatHebrewDate, formatHoursAmount, formatIsraelTime, formatMonthLabel, shiftMonthKey,
} from "../utils/date";
import { money } from "../utils/payments";
import AttendanceDays from "./AttendanceDays";
import HandworkForm from "./HandworkForm";
import HoursRangeForm from "./HoursRangeForm";
import MissedPunchForm from "./MissedPunchForm";

// אחרי כמה זמן המסך מתנקה, כדי שהבאה בתור לא תראה נתונים של קודמתה
const CLEAR_AFTER_MS = 20_000;
// בזמן מילוי טופס או צפייה בחודש אחר משאירים יותר זמן
const CLEAR_FORM_MS = 120_000;
// כמה זמן מוצג האישור אחרי החתמה. בזמן הזה כבר אפשר להקיש את הקוד הבא
const CONFIRM_MS = 6_000;

export default function ClockPanel() {
  const [now, setNow] = useState(new Date());
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<ClockStatus | null>(null);
  const [confirmation, setConfirmation] = useState<{ name: string; text: string } | null>(null);
  const [form, setForm] = useState<"mail" | "hours" | "punch" | "excel" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const clear = () => {
    setStatus(null);
    setForm(null);
    setCode("");
    setError("");
  };

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(clear, form || status.month !== status.today.slice(0, 7) ? CLEAR_FORM_MS : CLEAR_AFTER_MS);
    return () => clearTimeout(timer);
  }, [status, form]);

  useEffect(() => {
    if (!confirmation) return;
    const timer = setTimeout(() => setConfirmation(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirmation]);

  // done = טקסט האישור אחרי החתמה. אחרי החתמה יוצאים מיד מהעובדת וחוזרים להקשת קוד
  const run = async (action: (code: string) => Promise<ClockStatus>, done?: string) => {
    setBusy(true);
    setError("");
    setConfirmation(null);
    try {
      const result = await action(code);
      if (done) {
        clear();
        setConfirmation({ name: result.name, text: `${done} בשעה ${formatIsraelTime(new Date())}` });
      } else {
        setStatus(result);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      if (!status) setCode("");
    } finally {
      setBusy(false);
    }
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    run((c) => attendanceApi.status(c));
  };

  const sendEmail = async (from: string, to: string) => {
    const { email } = await attendanceApi.emailHours(code, from, to);
    const name = status?.name ?? "";
    clear();
    setConfirmation({ name, text: `השעות נשלחו למייל ${email}` });
  };

  const sendPunch = async (input: PunchInput) => {
    const { name } = await attendanceApi.requestPunch(code, input);
    clear();
    setConfirmation({ name, text: `התיקון ל-${formatDateKey(input.date)} נשלח לאישור המנהלת` });
  };

  const showMonth = (month: string) => run(() => attendanceApi.status(code, month));

  const sendHours = async (input: { date: string; hours: number; note: string }) => {
    const { name } = await attendanceApi.requestHours(code, input);
    clear();
    setConfirmation({ name, text: `${formatHoursAmount(input.hours)} שעות עבודות יד נשלחו לאישור המנהלת` });
  };

  const inside = !!status?.openSince;

  return (
    <div className="clock-panel">
      <div className="clock-face">
        <div className="clock-time">{formatIsraelTime(now, true)}</div>
        <div className="clock-date">
          {now.toLocaleDateString("he-IL", {
            timeZone: "Asia/Jerusalem", weekday: "long", day: "numeric", month: "long", year: "numeric",
          })}
        </div>
        <div className="clock-date">{formatHebrewDate(now)}</div>
      </div>

      {confirmation && (
        <div className="clock-confirm" role="status">
          <CheckCircleOutlined />
          <div>
            <strong>{confirmation.name}</strong>
            <div>{confirmation.text}</div>
          </div>
        </div>
      )}

      {!status && (
        <form className="form clock-form" onSubmit={submitCode}>
          <label>
            קוד אישי
            <input
              className="clock-code"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              autoFocus
              required
            />
          </label>
          <button type="submit" disabled={busy || code.length !== 4}>
            {busy ? "בודק..." : "המשך"}
          </button>
        </form>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {status && (
        <>
          <h2 className="clock-name">שלום {status.name}</h2>
          <p className={`clock-state ${inside ? "clock-state--in" : ""}`}>
            {inside ? `בפנים מאז ${formatIsraelTime(status.openSince!)}` : "לא בעבודה כרגע"}
          </p>

          <div className="clock-actions">
            <button
              className="clock-btn clock-btn--in"
              disabled={busy || inside}
              onClick={() => run(attendanceApi.clockIn, "הכניסה נרשמה")}
            >
              <LoginOutlined /> כניסה
            </button>
            <button
              className="clock-btn clock-btn--out"
              disabled={busy || !inside}
              onClick={() => run(attendanceApi.clockOut, "היציאה נרשמה")}
            >
              <LogoutOutlined /> יציאה
            </button>
          </div>

          <button className="link-btn" onClick={clear}>סיום</button>

          {form === "hours" && (
            <div className="clock-mail">
              <strong>הוספת שעות עבודות יד</strong>
              <HandworkForm today={status.today} onSubmit={sendHours} />
              <button className="link-btn" onClick={() => setForm(null)}>ביטול</button>
            </div>
          )}
          {form === "punch" && (
            <div className="clock-mail">
              <strong>שכחתי להחתים</strong>
              <MissedPunchForm today={status.today} openEntries={status.openEntries} onSubmit={sendPunch} />
              <button className="link-btn" onClick={() => setForm(null)}>ביטול</button>
            </div>
          )}
          {form === "mail" && (
            <div className="clock-mail">
              <p>הקובץ יישלח לכתובת שרשומה בכרטיס שלך: <bdi>{status.email}</bdi></p>
              <HoursRangeForm defaultMonth={status.month} submitLabel="שליחה למייל" busyLabel="שולח..." onSubmit={sendEmail} />
              <button className="link-btn" onClick={() => setForm(null)}>ביטול</button>
            </div>
          )}
          {form === "excel" && (
            <div className="clock-mail">
              <p>הקובץ יישמר במכשיר הזה. במכשיר משותף עדיף לשלוח למייל.</p>
              <HoursRangeForm
                defaultMonth={status.month} submitLabel="הורדת הקובץ" busyLabel="מכין..."
                onSubmit={(from, to) => attendanceApi.exportOwnHours(code, status.name, from, to)}
                onDone={() => setForm(null)}
              />
              <button className="link-btn" onClick={() => setForm(null)}>ביטול</button>
            </div>
          )}

          {form === null && (
            <>
              <div className="clock-more">
                <button className="btn" onClick={() => setForm("punch")}>שכחתי להחתים</button>
                <button className="btn" onClick={() => setForm("hours")}>+ הוספת שעות עבודות יד</button>
                <button className="btn btn-secondary" onClick={() => setForm("excel")}>הורדה לאקסל</button>
                {status.email && (
                  <button className="btn btn-secondary" onClick={() => setForm("mail")}>שליחת השעות למייל</button>
                )}
              </div>
              {!status.email && (
                <p className="muted">כדי לקבל את השעות במייל, יש לבקש מהמנהלת לרשום כתובת מייל בכרטיס שלך</p>
              )}
            </>
          )}

          {status.requests.length + status.punchRequests.length > 0 && (
            <div className="hours-requests">
              <strong>מחכות לאישור המנהלת</strong>
              {status.punchRequests.map((r) => (
                <div key={r._id}>
                  {formatDateKey(r.date)} – תיקון החתמה: {formatIsraelTime(r.clockIn)} עד {formatIsraelTime(r.clockOut)}
                </div>
              ))}
              {status.requests.map((r) => (
                <div key={r._id}>{formatDateKey(r.date)} – {formatHoursAmount(r.hours)} שעות עבודות יד</div>
              ))}
            </div>
          )}

          <div className="monthly-nav">
            <button className="nav-arrow" aria-label="חודש קודם" disabled={busy}
              onClick={() => showMonth(shiftMonthKey(status.month, -1))}>►</button>
            <span className="monthly-nav-label">{formatMonthLabel(status.month)}</span>
            <button className="nav-arrow" aria-label="חודש הבא" disabled={busy || status.month >= status.today.slice(0, 7)}
              onClick={() => showMonth(shiftMonthKey(status.month, 1))}>◄</button>
          </div>
          <table className="clock-summary">
            <tbody>
              <tr><td>שעות סטודיו</td><td>{formatHoursAmount(status.summary.studioHours)}</td></tr>
              <tr><td>שעות עבודות יד</td><td>{formatHoursAmount(status.summary.handworkHours)}</td></tr>
              <tr><td>מגיע לי</td><td>{money(status.summary.due)}</td></tr>
              <tr><td>שולם</td><td>{money(status.summary.paid)}</td></tr>
              <tr className="total-row"><td>נשאר לקבל</td><td>{money(Math.max(0, status.summary.remaining))}</td></tr>
            </tbody>
          </table>

          <AttendanceDays entries={status.entries} today={status.today} />
        </>
      )}
    </div>
  );
}
