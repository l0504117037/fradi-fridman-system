import { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { attendanceApi } from "../api/attendance";
import { AttendanceEntry, AttendanceMonth, AttendanceSummary, HoursRequest, PunchRequest, WorkType } from "../api/types";
import { Link } from "react-router-dom";
import {
  formatDateKey, formatHebrewDate, formatHoursAmount, formatIsraelTime, formatMonthLabel, getCurrentMonthKey, shiftMonthKey,
} from "../utils/date";
import { money, round2 } from "../utils/payments";
import AttendanceDays from "./AttendanceDays";
import HoursRangeForm from "./HoursRangeForm";
import Modal from "./Modal";
import PaySalaryModal from "./PaySalaryModal";

const WORK_LABELS: Record<WorkType, string> = { studio: "סטודיו", handwork: "עבודות יד" };
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// בקשה של עובדת שמחכה לאישור: שעות עבודות יד או תיקון החתמה
interface PendingItem {
  id: string;
  employee: string;
  date: string;
  what: string;
  hours: number;
  note: string;
  approve: () => Promise<unknown>;
  reject: () => Promise<unknown>;
}

const pendingItems = (requests: HoursRequest[], punches: PunchRequest[]): PendingItem[] => [
  ...requests.map((r) => ({
    id: r._id, employee: r.employee, date: r.date, hours: r.hours, note: r.note, what: "עבודות יד",
    approve: () => attendanceApi.approveRequest(r._id),
    reject: () => attendanceApi.rejectRequest(r._id),
  })),
  ...punches.map((r) => ({
    id: r._id, employee: r.employee, date: r.date, note: r.note,
    hours: round2((Date.parse(r.clockOut) - Date.parse(r.clockIn)) / 3_600_000),
    what: `${r.attendance ? "חסרה יציאה" : "יום שלא הוחתם"}: ${formatIsraelTime(r.clockIn)} עד ${formatIsraelTime(r.clockOut)}`,
    approve: () => attendanceApi.approvePunch(r._id),
    reject: () => attendanceApi.rejectPunch(r._id),
  })),
].sort((a, b) => a.date.localeCompare(b.date));

export default function AttendanceManager({ onRequests }: { onRequests?: (count: number) => void }) {
  const [month, setMonth] = useState(getCurrentMonthKey());
  const [data, setData] = useState<AttendanceMonth | null>(null);
  const [employee, setEmployee] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<AttendanceEntry | "new" | null>(null);
  const [deleting, setDeleting] = useState<AttendanceEntry | null>(null);
  const [rejecting, setRejecting] = useState<PendingItem | null>(null);
  const [approving, setApproving] = useState(false);
  const [day, setDay] = useState<{ employee: string; date: string } | null>(null);
  const [paying, setPaying] = useState<AttendanceSummary | null>(null);
  const [exporting, setExporting] = useState<AttendanceSummary | null>(null);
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

  useEffect(() => {
    if (data) onRequests?.(data.requests.length + data.punchRequests.length);
  }, [data, onRequests]);

  const approve = async (item: PendingItem) => {
    setApproving(true);
    try {
      await item.approve();
      await load();
    } catch (e) {
      await load();
      setError(errorText(e));
    } finally {
      setApproving(false);
    }
  };

  const closeAndReload = () => {
    setRejecting(null);
    setEditing(null);
    setDeleting(null);
    setPaying(null);
    load();
  };

  const pending = data ? pendingItems(data.requests, data.punchRequests) : [];
  const nameOf = (id: string) => data?.summaries.find((s) => s.employee === id)?.name ?? "עובדת שנמחקה";
  const entries = data?.entries.filter((e) => !employee || e.employee === employee) ?? [];
  const dayEntries = day ? data?.entries.filter((e) => e.employee === day.employee && e.date === day.date) ?? [] : [];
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

          {pending.length > 0 && (
            <div className="summary-section hours-requests">
              <h2>מחכות לאישור שלך ({pending.length})</h2>
              <table>
                <thead><tr><th>עובדת</th><th>תאריך</th><th>מה ביקשה</th><th>שעות</th><th>הערה</th><th></th></tr></thead>
                <tbody>
                  {pending.map((r) => (
                    <tr key={r.id}>
                      <td>{nameOf(r.employee)}</td>
                      <td>{formatDateKey(r.date)}<div className="muted">{formatHebrewDate(new Date(`${r.date}T12:00:00`))}</div></td>
                      <td>{r.what}</td>
                      <td>{formatHoursAmount(r.hours)}</td>
                      <td>{r.note}</td>
                      <td>
                        <div className="row-actions">
                          <button className="btn" disabled={approving} onClick={() => approve(r)}>אישור</button>
                          <button className="link-btn link-btn-danger" disabled={approving} onClick={() => setRejecting(r)}>דחייה</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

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
                  <th>עובדת</th><th>שעות סטודיו</th><th>שעות עבודות יד</th><th>מגיע לה</th><th>שולם</th><th>נשאר לשלם</th><th></th>
                </tr>
              </thead>
              <tbody>
                {summaries.map((s) => (
                  <tr key={s.employee}>
                    <td>
                      <Link className="link-btn" to={`/employees/${s.employee}`}>{s.name}</Link>
                      {s.missingHandworkRate && <div className="error">לא הוגדר שכר לעבודות יד</div>}
                      {s.replacedHours !== null && (
                        <div className="error">בכרטיס רשומות {formatHoursAmount(s.replacedHours)} שעות, שונה מהשעון</div>
                      )}
                    </td>
                    <td>{formatHoursAmount(s.studioHours)}</td>
                    <td>{formatHoursAmount(s.handworkHours)}</td>
                    <td>{money(s.due)}</td>
                    <td>{money(s.paid)}</td>
                    <td>
                      {s.remaining > 0 ? <strong className="amount-remaining">{money(s.remaining)}</strong>
                        : s.remaining < 0 ? <span className="amount-upcoming">שולם {money(-s.remaining)} יותר</span>
                        : s.due > 0 ? <span className="tag-paid">שולם</span> : "—"}
                    </td>
                    <td>
                      <div className="row-actions">
                        {s.remaining > 0 && <button className="btn" onClick={() => setPaying(s)}>תשלום</button>}
                        <button className="link-btn" onClick={() => setExporting(s)}>אקסל</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {summaries.length === 0 && <tr><td colSpan={7}>אין עדיין עובדות</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="summary-section">
            <h2>פירוט</h2>
            <AttendanceDays entries={entries} today={data.today} nameOf={employee ? undefined : nameOf} onEdit={setDay} />
          </div>

          {day && dayEntries.length > 0 && !editing && !deleting && (
            <Modal
              title={`${nameOf(day.employee)} – ${formatDateKey(day.date)}, ${formatHebrewDate(new Date(`${day.date}T12:00:00`))}`}
              onClose={() => setDay(null)}
            >
              <table>
                <thead><tr><th>כניסה</th><th>יציאה</th><th>שעות</th><th>סוג עבודה</th><th>הערה</th><th></th></tr></thead>
                <tbody>
                  {dayEntries.map((e) => (
                    <tr key={e._id}>
                      <td>{e.clockIn ? formatIsraelTime(e.clockIn) : "—"}</td>
                      <td>{e.clockOut ? formatIsraelTime(e.clockOut) : "—"}</td>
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
                </tbody>
              </table>
            </Modal>
          )}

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

          {rejecting && (
            <ConfirmModal
              title="דחיית בקשה"
              confirmLabel="דחייה"
              onClose={() => setRejecting(null)}
              onConfirm={rejecting.reject}
              onDone={closeAndReload}
            >
              <p>לדחות את הבקשה של {nameOf(rejecting.employee)} מתאריך {formatDateKey(rejecting.date)} ({rejecting.what})? היא תימחק, והשעות לא ישתנו.</p>
            </ConfirmModal>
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

          {paying && (
            <PaySalaryModal
              summary={paying} month={month} onClose={() => setPaying(null)} onDone={closeAndReload}
              onPay={(payments) => attendanceApi.pay(paying.employee, month, payments)}
            />
          )}

          {exporting && (
            <Modal title={`קובץ אקסל – ${exporting.name}`} onClose={() => setExporting(null)}>
              <HoursRangeForm
                defaultMonth={month}
                submitLabel="הורדת הקובץ"
                busyLabel="מכין..."
                onSubmit={(from, to) => attendanceApi.exportHours(exporting.employee, exporting.name, from, to)}
                onDone={() => setExporting(null)}
              />
            </Modal>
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
              type="number" min="0.01" max={Math.max(24, entry?.hours ?? 0)} step="0.01"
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
