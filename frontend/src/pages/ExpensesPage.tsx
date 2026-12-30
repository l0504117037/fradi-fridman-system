import { FormEvent, useEffect, useState } from "react";
import { expensesApi } from "../api/expenses";
import { Expense, PaymentMethod, RecurringExpense } from "../api/types";
import Modal from "../components/Modal";
import PaymentFields from "../components/PaymentFields";
import { formatDateKey, formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from "../utils/date";
import {
  describePayments, isUpcoming, methodLabel, money, newPaymentLine, PAYMENT_METHODS, round2, todayKey, toPaymentInputs, toPaymentLines,
} from "../utils/payments";

const everyLabel = (months: number) =>
  months === 1 ? "כל חודש" : months === 2 ? "כל חודשיים" : months === 12 ? "כל שנה" : `כל ${months} חודשים`;

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [recurring, setRecurring] = useState<RecurringExpense[]>([]);
  const [month, setMonth] = useState(getCurrentMonthKey());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [editingRecurring, setEditingRecurring] = useState<RecurringExpense | "new" | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await expensesApi.list();
      setExpenses(data.expenses);
      setRecurring(data.recurring);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const run = async (question: string, action: () => Promise<unknown>) => {
    if (question && !window.confirm(question)) return;
    setError("");
    try {
      await action();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // הוצאה בתשלומים מופיעה בכל חודש שבו יורד ממנה תשלום
  const rows = expenses
    .map((expense) => ({ expense, payments: expense.payments.filter((p) => p.date.startsWith(month)) }))
    .filter((r) => r.payments.length > 0)
    .sort((a, b) => b.payments[0].date.localeCompare(a.payments[0].date));
  const active = rows.filter((r) => !r.expense.skipped).flatMap((r) => r.payments);
  const sum = (list: typeof active) => round2(list.reduce((s, p) => s + p.amount, 0));
  const paid = sum(active.filter((p) => !isUpcoming(p)));
  const upcoming = sum(active.filter(isUpcoming));

  return (
    <div className="page">
      <div className="toolbar">
        <h1>הוצאות שוטפות</h1>
        <div>
          <button className="btn btn-secondary" onClick={() => setEditingRecurring("new")}>+ הוצאה קבועה</button>{" "}
          <button className="btn" onClick={() => setEditing("new")}>+ הוצאה חד־פעמית</button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p>טוען...</p>}

      <div className="monthly-nav">
        <button className="nav-arrow" aria-label="חודש קודם" onClick={() => setMonth(shiftMonthKey(month, -1))}>►</button>
        <span className="monthly-nav-label">{formatMonthLabel(month)}</span>
        <button className="nav-arrow" aria-label="חודש הבא" onClick={() => setMonth(shiftMonthKey(month, 1))}>◄</button>
      </div>

      <div className="summary-cards">
        <div className="summary-card summary-card--expense">
          <div className="label">ירד עד היום</div>
          <div className="value">{money(paid)}</div>
        </div>
        <div className="summary-card">
          <div className="label">תשלומים עתידיים</div>
          <div className="value amount-upcoming">{money(upcoming)}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr><th>תאריך</th><th>על מה</th><th>סכום</th><th>איך שולם</th><th>סוג</th><th>הערה</th><th></th></tr>
        </thead>
        <tbody>
          {rows.map(({ expense: e, payments }) => (
            <tr key={e._id} className={e.skipped ? "expense-skipped" : undefined}>
              <td>{formatDateKey(payments[0].date.slice(0, 10))}</td>
              <td>{e.name}</td>
              <td>{money(sum(payments))}{e.payments.length > payments.length && ` (מתוך ${money(e.amount)})`}</td>
              <td>{describePayments(e.payments)}</td>
              <td>{e.recurring ? "קבועה" : "חד־פעמית"}</td>
              <td>{e.note || "-"}</td>
              <td>
                <div className="row-actions">
                  {!e.skipped && <button className="link-btn" onClick={() => setEditing(e)}>תיקון</button>}
                  {e.recurring ? (
                    <button className="link-btn" onClick={() =>
                      run(e.skipped ? "" : "לדלג על ההוצאה הזו רק הפעם? היא לא תיספר בסיכומים.", () => expensesApi.skip(e._id, !e.skipped))}>
                      {e.skipped ? "ביטול הדילוג" : "דילוג הפעם"}
                    </button>
                  ) : (
                    <button className="link-btn link-btn-danger" onClick={() =>
                      run(`למחוק את ההוצאה "${e.name}"${e.payments.length > 1 ? " עם כל התשלומים שלה" : ""}?`, () => expensesApi.remove(e._id))}>
                      מחיקה
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 && !loading && <tr><td colSpan={7}>אין הוצאות בחודש הזה</td></tr>}
        </tbody>
      </table>

      <h2>הוצאות קבועות</h2>
      <table>
        <thead>
          <tr><th>על מה</th><th>סכום</th><th>כל כמה זמן</th><th>אופן תשלום</th><th>התחילה</th><th>מצב</th><th></th></tr>
        </thead>
        <tbody>
          {recurring.map((r) => (
            <tr key={r._id}>
              <td>{r.name}</td>
              <td>{money(r.amount)}</td>
              <td>{everyLabel(r.everyMonths)}</td>
              <td>{methodLabel(r.method)}</td>
              <td>{formatDateKey(r.startDate)}</td>
              <td>{r.endDate ? `הופסקה ב-${formatDateKey(r.endDate)}` : <span className="tag-income">פעילה</span>}</td>
              <td>
                <div className="row-actions">
                  {!r.endDate && (
                    <>
                      <button className="link-btn" onClick={() => setEditingRecurring(r)}>עריכה</button>
                      <button className="link-btn" onClick={() =>
                        run(`להפסיק את "${r.name}"? מה שכבר נרשם יישאר, ומעכשיו לא יירשם יותר.`, () => expensesApi.stopRecurring(r._id))}>
                        הפסקה
                      </button>
                    </>
                  )}
                  <button className="link-btn link-btn-danger" onClick={() =>
                    run(`למחוק את "${r.name}" לגמרי? גם כל מה שכבר נרשם ממנה בחודשים קודמים יימחק מהסיכומים. אם היא רק נגמרה, עדיף "הפסקה".`,
                      () => expensesApi.removeRecurring(r._id))}>
                    מחיקה
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {recurring.length === 0 && !loading && <tr><td colSpan={7}>אין עדיין הוצאות קבועות</td></tr>}
        </tbody>
      </table>

      {editing && (
        <ExpenseModal
          expense={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); load(); }}
        />
      )}
      {editingRecurring && (
        <RecurringModal
          recurring={editingRecurring === "new" ? null : editingRecurring}
          onClose={() => setEditingRecurring(null)}
          onDone={() => { setEditingRecurring(null); load(); }}
        />
      )}
    </div>
  );
}

function ExpenseModal({ expense, onClose, onDone }: { expense: Expense | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(expense?.name ?? "");
  const [note, setNote] = useState(expense?.note ?? "");
  const [lines, setLines] = useState(() => (expense ? toPaymentLines(expense.payments) : [newPaymentLine()]));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payments = toPaymentInputs(lines, null);
      if (!payments.length) throw new Error("יש להזין סכום ואופן תשלום");
      const data = { name, note, payments };
      if (expense) await expensesApi.update(expense._id, data);
      else await expensesApi.create(data);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={expense ? "תיקון הוצאה" : "הוצאה חד־פעמית"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        {expense?.recurring && <p className="muted">התיקון הוא רק לפעם הזו. ההוצאה הקבועה לא משתנה.</p>}
        <label>
          על מה ההוצאה
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="לדוגמה: תיקון מזגן" required />
        </label>
        <fieldset className="payment-section">
          <legend>סכום ותשלום</legend>
          <PaymentFields lines={lines} onChange={(next) => { setLines(next); setError(""); }} due={null} outgoing />
        </fieldset>
        <label>הערה<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}

function RecurringModal({ recurring, onClose, onDone }: { recurring: RecurringExpense | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(recurring?.name ?? "");
  const [amount, setAmount] = useState<number | "">(recurring?.amount ?? "");
  const [everyMonths, setEveryMonths] = useState<number | "">(recurring?.everyMonths ?? 1);
  const [startDate, setStartDate] = useState(recurring?.startDate ?? todayKey());
  const [method, setMethod] = useState<PaymentMethod | "">(recurring?.method ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!method) { setError("יש לבחור אופן תשלום"); return; }
    setSaving(true);
    setError("");
    try {
      const data = { name, amount: Number(amount), method };
      if (recurring) await expensesApi.updateRecurring(recurring._id, data);
      else await expensesApi.createRecurring({ ...data, everyMonths: Number(everyMonths), startDate });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={recurring ? "עריכת הוצאה קבועה" : "הוצאה קבועה"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          על מה ההוצאה
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="לדוגמה: ארנונה" required />
        </label>
        <div className="form-row">
          <label>
            סכום בכל פעם
            <input type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} required
              onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))} />
          </label>
          <label>
            אופן תשלום
            <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod | "")}>
              <option value="">בחרי</option>
              {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
        </div>
        {recurring ? (
          <p className="muted">השינוי ישפיע רק מכאן והלאה. מה שכבר ירד נשאר כמו שהיה.</p>
        ) : (
          <>
            <div className="form-row">
              <label>
                כל כמה חודשים
                <input type="number" min="1" max="60" step="1" inputMode="numeric" value={everyMonths} required
                  onChange={(e) => setEveryMonths(e.target.value === "" ? "" : Number(e.target.value))} />
              </label>
              <label>
                תאריך התשלום הראשון
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
              </label>
            </div>
            {startDate && startDate < todayKey() && (
              <p className="payment-hint">התאריך כבר עבר, ולכן יירשמו גם כל הפעמים מאז ועד היום.</p>
            )}
          </>
        )}
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
