import { FormEvent, useEffect, useState } from "react";
import { CheckCircleOutlined, LoginOutlined, LogoutOutlined } from "@ant-design/icons";
import { attendanceApi } from "../api/attendance";
import { ClockStatus } from "../api/types";
import { formatDateKey, formatHoursAmount, formatIsraelTime } from "../utils/date";

// אחרי כמה זמן המסך מתנקה, כדי שהבאה בתור לא תראה נתונים של קודמתה
const CLEAR_AFTER_MS = 20_000;
// כמה זמן מוצג האישור אחרי החתמה. בזמן הזה כבר אפשר להקיש את הקוד הבא
const CONFIRM_MS = 6_000;

export default function ClockPanel() {
  const [now, setNow] = useState(new Date());
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<ClockStatus | null>(null);
  const [confirmation, setConfirmation] = useState<{ name: string; text: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const clear = () => {
    setStatus(null);
    setCode("");
    setError("");
  };

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(clear, CLEAR_AFTER_MS);
    return () => clearTimeout(timer);
  }, [status]);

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
    run(attendanceApi.status);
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

          <table className="clock-table">
            <thead>
              <tr><th>תאריך</th><th>כניסה</th><th>יציאה</th><th>שעות</th></tr>
            </thead>
            <tbody>
              {status.entries.map((e) => (
                <tr key={e._id}>
                  <td>{formatDateKey(e.date)}</td>
                  <td>{e.clockIn ? formatIsraelTime(e.clockIn) : "—"}</td>
                  <td>
                    {e.clockOut ? formatIsraelTime(e.clockOut)
                      : e.isOpen && e.date < status.today ? <span className="tag-missing">חסרה יציאה</span>
                      : "—"}
                  </td>
                  <td>{e.isOpen ? "—" : formatHoursAmount(e.hours)}</td>
                </tr>
              ))}
              {status.entries.length === 0 && <tr><td colSpan={4}>אין עדיין רישומים החודש</td></tr>}
            </tbody>
            <tfoot>
              <tr><th colSpan={3}>סה"כ החודש</th><th>{formatHoursAmount(status.totalHours)}</th></tr>
            </tfoot>
          </table>
        </>
      )}
    </div>
  );
}
