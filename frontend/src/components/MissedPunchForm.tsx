import { FormEvent, useState } from "react";
import { PunchInput } from "../api/types";
import { formatDateKey, formatIsraelTime } from "../utils/date";

// עובדת ששכחה להחתים כותבת את השעות, והן מחכות לאישור המנהלת
export default function MissedPunchForm({ today, openEntries, onSubmit }: {
  today: string;
  openEntries: { date: string; clockIn: string }[]; // ימים שיש בהם כניסה בלי יציאה
  onSubmit: (input: PunchInput) => Promise<unknown>;
}) {
  const missingBefore = openEntries.filter((e) => e.date < today);
  const [date, setDate] = useState(missingBefore[0]?.date ?? today);
  const [clockIn, setClockIn] = useState("");
  const [clockOut, setClockOut] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const open = openEntries.find((e) => e.date === date);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit({ date, clockIn: open ? undefined : clockIn, clockOut, note });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={handleSubmit}>
      {missingBefore.length > 0 && (
        <p className="payment-hint">חסרה לך יציאה בתאריך {missingBefore.map((e) => formatDateKey(e.date)).join(", ")}</p>
      )}
      <label>
        תאריך
        <input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <div className="form-row">
        <label>
          שעת כניסה
          <input
            type="time" value={open ? formatIsraelTime(open.clockIn) : clockIn} disabled={!!open} required
            onChange={(e) => setClockIn(e.target.value)}
          />
        </label>
        <label>
          שעת יציאה
          <input type="time" value={clockOut} onChange={(e) => setClockOut(e.target.value)} required />
        </label>
      </div>
      <label>
        הערה
        <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={saving}>{saving ? "שולח..." : "שליחה לאישור"}</button>
    </form>
  );
}
