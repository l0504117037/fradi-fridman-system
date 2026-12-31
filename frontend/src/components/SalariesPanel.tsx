import { FormEvent, Fragment, useCallback, useEffect, useRef, useState } from "react";
import { attendanceApi } from "../api/attendance";
import { AttendanceSummary, PaymentMethod } from "../api/types";
import { formatHoursAmount, formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from "../utils/date";
import { money, PAYMENT_METHODS, round2, todayKey } from "../utils/payments";
import PaymentsTable from "./PaymentsTable";

const SALARY_METHODS = PAYMENT_METHODS.filter((m) => m.value !== "credit");

// רישום המשכורות של כל העובדות ביחד, לפי הסכום שבתלוש. השעות מוצגות רק להשוואה
export default function SalariesPanel() {
  // התלושים יוצאים אחרי סוף החודש, ולכן נפתח על החודש הקודם
  const [month, setMonth] = useState(shiftMonthKey(getCurrentMonthKey(), -1));
  const [rows, setRows] = useState<AttendanceSummary[] | null>(null);
  const [date, setDate] = useState(todayKey());
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [methods, setMethods] = useState<Record<string, PaymentMethod>>({}); // רק למי ששונה מהכלל
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const res = await attendanceApi.list(month);
      if (id === requestId.current) setRows(res.summaries); // מתעלמים מתשובה ישנה אם עברו חודש בינתיים
    } catch (e) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : String(e));
    }
  }, [month]);

  useEffect(() => {
    setRows(null);
    setAmounts({});
    setMethods({});
    setOpen(null);
    setError("");
    setDone("");
    load();
  }, [load]);

  const toPay = rows?.filter((r) => Number(amounts[r.employee]) > 0) ?? [];
  const total = round2(toPay.reduce((s, r) => s + Number(amounts[r.employee]), 0));
  const sum = (field: "studioHours" | "handworkHours" | "due" | "paid") =>
    round2(rows?.reduce((s, r) => s + r[field], 0) ?? 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setDone("");
    const payments = toPay.map((r) => ({
      employee: r.employee,
      amount: Number(amounts[r.employee]),
      method: methods[r.employee] ?? method,
      date,
      expectedPaid: r.paid,
    }));
    if (payments.length === 0) return setError("יש לכתוב סכום לפחות לעובדת אחת");
    if (payments.some((p) => !p.method)) return setError("יש לבחור אופן תשלום");
    setSaving(true);
    try {
      const { results } = await attendanceApi.paySalaries(month, payments);
      const failed = results.filter((r) => !r.saved);
      const saved = results.length - failed.length;
      // מה שלא נשמר נשאר בטופס
      setAmounts(Object.fromEntries(failed.map((r) => [r.employee, amounts[r.employee]])));
      if (saved) setDone(saved === 1 ? "נשמרה משכורת אחת" : `נשמרו ${saved} משכורות`);
      if (failed.length) {
        const names = failed.map((f) => rows?.find((r) => r.employee === f.employee)?.name).join(", ");
        setError(`לא נשמר עבור ${names}: הנתונים השתנו בינתיים. יש לבדוק ב"כבר שולם" אם התשלום כבר רשום לפני ששומרים שוב.`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="monthly-nav">
        <button className="nav-arrow" aria-label="חודש קודם" disabled={saving} onClick={() => setMonth(shiftMonthKey(month, -1))}>►</button>
        <span className="monthly-nav-label">משכורות על {formatMonthLabel(month)}</span>
        <button className="nav-arrow" aria-label="חודש הבא" disabled={saving} onClick={() => setMonth(shiftMonthKey(month, 1))}>◄</button>
      </div>

      {!rows && !error && <p>טוען...</p>}

      <form onSubmit={handleSubmit}>
        {rows && (
          <>
            <div className="salary-common">
              <label>
                תאריך התשלום
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
              <label>
                אופן תשלום לכולן
                <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod | "")}>
                  <option value="">בחרי</option>
                  {SALARY_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </label>
            </div>
            <p className="muted">כותבים לכל עובדת את הסכום לתשלום (נטו) מהתלוש. מי שהסכום שלה ריק לא תירשם.</p>

            <table className="salary-table">
              <thead>
                <tr>
                  <th>עובדת</th><th>שעות סטודיו</th><th>עבודות יד</th><th>לפי שעות (להשוואה)</th>
                  <th>כבר שולם</th><th>סכום לתשלום</th><th>אופן תשלום</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Fragment key={r.employee}>
                    <tr>
                      <td>{r.name}</td>
                      <td data-label="שעות סטודיו">{formatHoursAmount(r.studioHours)}</td>
                      <td data-label="עבודות יד">{formatHoursAmount(r.handworkHours)}</td>
                      <td className="muted" data-label="לפי שעות (להשוואה)">
                        {money(r.due)}
                        {r.missingHandworkRate && <div>לא הוגדר שכר לעבודות יד</div>}
                      </td>
                      <td data-label="כבר שולם">
                        {r.payments.length > 0 ? (
                          <button type="button" className="link-btn" onClick={() => setOpen(open === r.employee ? null : r.employee)}>
                            {money(r.paid)}
                          </button>
                        ) : money(r.paid)}
                      </td>
                      <td data-label="סכום לתשלום">
                        <input
                          type="number" min="0.01" step="0.01" inputMode="decimal" className="salary-amount"
                          aria-label={`סכום לתשלום ל${r.name}`}
                          value={amounts[r.employee] ?? ""}
                          onChange={(e) => { setAmounts({ ...amounts, [r.employee]: e.target.value }); setDone(""); }}
                        />
                      </td>
                      <td data-label="אופן תשלום">
                        <select
                          aria-label={`אופן תשלום ל${r.name}`}
                          value={methods[r.employee] ?? method}
                          onChange={(e) => setMethods({ ...methods, [r.employee]: e.target.value as PaymentMethod })}
                        >
                          {!(methods[r.employee] ?? method) && <option value="">בחרי</option>}
                          {SALARY_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>
                      </td>
                    </tr>
                    {open === r.employee && r.recordId && (
                      <tr>
                        <td colSpan={7}>
                          <PaymentsTable
                            payments={r.payments} outgoing onDone={load}
                            onPatch={(index, patch) => attendanceApi.updatePayment(r.recordId!, index, patch)}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {rows.length === 0 && <tr><td colSpan={7}>אין עדיין עובדות</td></tr>}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr>
                    <th>סה"כ</th>
                    <th data-label="שעות סטודיו">{formatHoursAmount(sum("studioHours"))}</th>
                    <th data-label="עבודות יד">{formatHoursAmount(sum("handworkHours"))}</th>
                    <th data-label="לפי שעות (להשוואה)">{money(sum("due"))}</th>
                    <th data-label="כבר שולם">{money(sum("paid"))}</th>
                    <th data-label="סכום לתשלום">{money(total)}</th>
                    <th></th>
                  </tr>
                </tfoot>
              )}
            </table>
          </>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        {done && <p className="salary-done" role="status">{done}</p>}
        {rows && rows.length > 0 && (
          <button type="submit" className="btn" disabled={saving}>{saving ? "שומר..." : "שמירת המשכורות"}</button>
        )}
      </form>
    </>
  );
}
