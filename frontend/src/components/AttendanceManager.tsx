import { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { attendanceApi } from "../api/attendance";
import { AttendanceEntry, AttendanceMonth, AttendanceSummary, WorkType } from "../api/types";
import {
  formatDateKey, formatHoursAmount, formatIsraelTime, formatMonthLabel, getCurrentMonthKey, shiftMonthKey,
} from "../utils/date";
import Modal from "./Modal";

const WORK_LABELS: Record<WorkType, string> = { studio: "סטודיו", handwork: "עבודות יד" };
const money = (n: number) => `₪${n.toLocaleString("he-IL")}`;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function AttendanceManager() {
  const [month, setMonth] = useState(getCurrentMonthKey());
  const [data, setData] = useState<AttendanceMonth | null>(null);
  const [employee, setEmployee] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<AttendanceEntry | "new" | null>(null);
  const [deleting, setDeleting] = useState<AttendanceEntry | null>(null);
  const [applying, setApplying] = useState<AttendanceSummary | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setError("");
    try {
      const res = await attendanceApi.list(month);
      if (id === requestId.current) setData(res); // מתעלמים מתשובה ישנה אם עברו חודש בינתיים
    } catch (e) {
      if (id === requestId.current) setError(errorText(e));
    }
  }, [month]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const closeAndReload = () => {
    setEditing(null);
    setDeleting(null);
    setApplying(null);
    load();
  };

  const nameOf = (id: string) => data?.summaries.find((s) => s.employee === id)?.name ?? "עובדת שנמחקה";
  const entries = data?.entries.filter((e) => !employee || e.employee === employee) ?? [];
  const summaries = data?.summaries.filter((s) => !employee || s.employee === employee) ?? [];

  return (
    <>
      <div className="monthly-nav">
        <button className="nav-arrow" aria-label="חודש קודם" onClick={() => setMonth(shiftMonthKey(month, -1))}>►</button>
        <span className="monthly-nav-label">{formatMonthLabel(month)}</span>
        <button className="nav-arrow" aria-label="חודש הבא" onClick={() => setMonth(shiftMonthKey(month, 1))}>◄</button>
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p>טוען...</p>}

      {data && (
        <>
          <div className="inside-now">
            <strong>עכשיו בעבודה:</strong>
            {data.insideNow.length === 0 && <span>אף אחת</span>}
            {data.insideNow.map((p) => (
              <span key={p.employee} className="tag-paid">{nameOf(p.employee)} מ-{formatIsraelTime(p.since)}</span>
            ))}
          </div>

          <div className="toolbar">
            <select
              className="search-input"
              aria-label="בחירת עובדת"
              value={employee}
              onChange={(e) => setEmployee(e.target.value)}
            >
              <option value="">כל העובדות</option>
              {data.summaries.map((s) => <option key={s.employee} value={s.employee}>{s.name}</option>)}
            </select>
            <button className="btn" onClick={() => setEditing("new")}>+ הוספת שעות</button>
          </div>

          <div className="summary-section">
            <h2>סיכום החודש</h2>
            <table>
              <thead>
                <tr>
                  <th>עובדת</th><th>שעות סטודיו</th><th>שעות עבודות יד</th><th>שכר מחושב</th><th>רשום בשכר</th><th></th>
                </tr>
              </thead>
              <tbody>
                {summaries.map((s) => (
                  <tr key={s.employee}>
                    <td>
                      {s.name}
                      {s.missingHandworkRate && <div className="error">לא הוגדר שכר לעבודות יד</div>}
                    </td>
                    <td>{formatHoursAmount(s.studioHours)}</td>
                    <td>{formatHoursAmount(s.handworkHours)}</td>
                    <td>{money(s.salary)}</td>
                    <td>{s.recorded ? money(s.recorded.salaryDue) : "—"}</td>
                    <td>
                      {s.studioHours + s.handworkHours > 0 && (
                        <button className="link-btn" onClick={() => setApplying(s)}>העברה לשכר החודשי</button>
                      )}
                    </td>
                  </tr>
                ))}
                {summaries.length === 0 && <tr><td colSpan={6}>אין עדיין עובדות</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="summary-section">
            <h2>פירוט</h2>
            <table>
              <thead>
                <tr>
                  <th>עובדת</th><th>תאריך</th><th>כניסה</th><th>יציאה</th><th>שעות</th><th>סוג עבודה</th><th>הערה</th><th></th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e._id}>
                    <td>{nameOf(e.employee)}</td>
                    <td>{formatDateKey(e.date)}</td>
                    <td>{e.clockIn ? formatIsraelTime(e.clockIn) : "—"}</td>
                    <td>
                      {e.clockOut ? formatIsraelTime(e.clockOut)
                        : e.isOpen && e.date < data.today ? <span className="tag-missing">חסרה יציאה</span>
                        : e.isOpen ? "בעבודה" : "—"}
                    </td>
                    <td>{e.isOpen ? "—" : formatHoursAmount(e.hours)}</td>
                    <td>{WORK_LABELS[e.workType]}</td>
                    <td>{e.note}{e.source === "manual" && <span className="muted"> (נוסף ידנית)</span>}</td>
                    <td>
                      <div className="row-actions">
                        <button className="link-btn" onClick={() => setEditing(e)}>עריכה</button>
                        <button className="link-btn link-btn-danger" onClick={() => setDeleting(e)}>מחיקה</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {entries.length === 0 && <tr><td colSpan={8}>אין רישומים בחודש הזה</td></tr>}
              </tbody>
            </table>
          </div>

          {editing && (
            <EntryModal
              entry={editing === "new" ? null : editing}
              employees={data.summaries}
              defaultEmployee={employee}
              today={data.today}
              onClose={() => setEditing(null)}
              onSaved={closeAndReload}
            />
          )}

          {deleting && (
            <ConfirmModal
              title="מחיקת רישום"
              confirmLabel="מחיקה"
              onClose={() => setDeleting(null)}
              onConfirm={() => attendanceApi.remove(deleting._id)}
              onDone={closeAndReload}
            >
              <p>למחוק את הרישום של {nameOf(deleting.employee)} מתאריך {formatDateKey(deleting.date)}?</p>
            </ConfirmModal>
          )}

          {applying && (
            <ConfirmModal
              title={`העברה לשכר – ${applying.name}, ${formatMonthLabel(month)}`}
              confirmLabel="העברה לשכר"
              onClose={() => setApplying(null)}
              onConfirm={() => attendanceApi.applyToMonthly(applying.employee, month)}
              onDone={closeAndReload}
            >
              <table>
                <thead><tr><th></th><th>רשום היום</th><th>אחרי ההעברה</th></tr></thead>
                <tbody>
                  <tr>
                    <td>שעות סטודיו</td>
                    <td>{applying.recorded ? formatHoursAmount(applying.recorded.studioHours) : "—"}</td>
                    <td>{formatHoursAmount(applying.studioHours)}</td>
                  </tr>
                  <tr>
                    <td>שעות עבודות יד</td>
                    <td>{applying.recorded ? formatHoursAmount(applying.recorded.handworkHours) : "—"}</td>
                    <td>{formatHoursAmount(applying.handworkHours)}</td>
                  </tr>
                  <tr>
                    <td>שכר לתשלום</td>
                    <td>{applying.recorded ? money(applying.recorded.salaryDue) : "—"}</td>
                    <td>{money(applying.salary)}</td>
                  </tr>
                </tbody>
              </table>
              {applying.recorded && (
                <p>השעות הרשומות היום יוחלפו. הסכום ששולם ({money(applying.recorded.salaryPaid)}) לא ישתנה.</p>
              )}
              {applying.openCount > 0 && (
                <p className="error">יש {applying.openCount} רישומים בלי יציאה. הם לא נכללים בחישוב.</p>
              )}
              {applying.missingHandworkRate && (
                <p className="error">לא הוגדר שכר לעבודות יד, ולכן השעות האלה מחושבות כ-₪0.</p>
              )}
            </ConfirmModal>
          )}
        </>
      )}
    </>
  );
}

function ConfirmModal({
  title, confirmLabel, children, onClose, onConfirm, onDone,
}: {
  title: string;
  confirmLabel: string;
  children: ReactNode;
  onClose: () => void;
  onConfirm: () => Promise<unknown>;
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setSaving(true);
    setError("");
    try {
      await onConfirm();
      onDone();
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      {children}
      {error && <p className="error">{error}</p>}
      <div className="row-actions">
        <button className="btn" disabled={saving} onClick={confirm}>{saving ? "רגע..." : confirmLabel}</button>
        <button className="link-btn" onClick={onClose}>ביטול</button>
      </div>
    </Modal>
  );
}

function EntryModal({
  entry, employees, defaultEmployee, today, onClose, onSaved,
}: {
  entry: AttendanceEntry | null;
  employees: AttendanceSummary[];
  defaultEmployee: string;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [employee, setEmployee] = useState(entry?.employee ?? defaultEmployee);
  const [date, setDate] = useState(entry?.date ?? today);
  const [mode, setMode] = useState<"hours" | "times">(entry?.clockIn ? "times" : "hours");
  const [hours, setHours] = useState(entry && !entry.isOpen ? String(entry.hours) : "");
  const [clockIn, setClockIn] = useState(entry?.clockIn ? formatIsraelTime(entry.clockIn) : "");
  const [clockOut, setClockOut] = useState(entry?.clockOut ? formatIsraelTime(entry.clockOut) : "");
  const [workType, setWorkType] = useState<WorkType>(entry?.workType ?? "studio");
  const [note, setNote] = useState(entry?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const input = {
      employee, date, workType, note,
      ...(mode === "hours" ? { hours: Number(hours) } : { clockIn, clockOut }),
    };
    try {
      if (entry) await attendanceApi.update(entry._id, input);
      else await attendanceApi.create(input);
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  return (
    <Modal title={entry ? "עריכת רישום" : "הוספת שעות"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          עובדת
          <select value={employee} onChange={(e) => setEmployee(e.target.value)} required disabled={!!entry}>
            <option value="">בחירת עובדת</option>
            {employees.map((s) => <option key={s.employee} value={s.employee}>{s.name}</option>)}
          </select>
        </label>
        <div className="form-row">
          <label>
            תאריך
            <input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label>
            סוג עבודה
            <select value={workType} onChange={(e) => setWorkType(e.target.value as WorkType)}>
              <option value="studio">סטודיו</option>
              <option value="handwork">עבודות יד</option>
            </select>
          </label>
        </div>
        <label>
          איך לרשום
          <select value={mode} onChange={(e) => setMode(e.target.value as "hours" | "times")}>
            <option value="hours">מספר שעות</option>
            <option value="times">שעת כניסה ושעת יציאה</option>
          </select>
        </label>
        {mode === "hours" ? (
          <label>
            מספר שעות
            <input
              type="number" min="0.01" max="24" step="0.01"
              value={hours} onChange={(e) => setHours(e.target.value)} required
            />
          </label>
        ) : (
          <div className="form-row">
            <label>
              כניסה
              <input type="time" value={clockIn} onChange={(e) => setClockIn(e.target.value)} required />
            </label>
            <label>
              יציאה
              <input
                type="time" value={clockOut} onChange={(e) => setClockOut(e.target.value)}
                required={date !== today}
              />
            </label>
          </div>
        )}
        <label>
          הערה
          <input value={note} placeholder="למשל: עבודה מהבית" onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
