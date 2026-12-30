import { FormEvent, useState } from "react";
import { Payment, PaymentMethod, PaymentPatch } from "../api/types";
import { isUpcoming, methodLabel, money, PAYMENT_METHODS } from "../utils/payments";
import Modal from "./Modal";

interface PaymentsTableProps {
  payments: Payment[];
  outgoing?: boolean; // כסף שיוצא ממני
  onPatch: (index: number, patch: PaymentPatch) => Promise<unknown>;
  onDone: () => void;
}

// רשימת התשלומים של קנייה אחת, עם תיקון וסימון "לא התקבל"
export default function PaymentsTable({ payments, outgoing = false, onPatch, onDone }: PaymentsTableProps) {
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");

  if (payments.length === 0) return <span className="no-payments">אין עדיין תשלומים</span>;

  const failedLabel = outgoing ? "לא עבר" : "לא התקבל";

  const toggleReturned = async (index: number) => {
    const p = payments[index];
    if (!p.returned && !window.confirm(`לסמן שהתשלום של ${money(p.amount)} ${failedLabel}? הסכום יחזור לחוב. אפשר לבטל את הסימון.`)) return;
    setError("");
    try {
      await onPatch(index, { expected: { amount: p.amount, date: p.date }, returned: !p.returned });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const rows = payments.map((payment, index) => ({ payment, index }))
    .sort((a, b) => a.payment.date.localeCompare(b.payment.date));

  return (
    <>
      {error && <p className="error">{error}</p>}
      <table className="payments-table">
        <thead>
          <tr><th>תאריך</th><th>סכום</th><th>אופן תשלום</th><th>מצב</th><th></th></tr>
        </thead>
        <tbody>
          {rows.map(({ payment: p, index }) => (
            <tr key={index} className={p.returned ? "payment-returned" : undefined}>
              <td>{new Date(p.date).toLocaleDateString("he-IL")}</td>
              <td>{money(p.amount)}</td>
              <td>
                {methodLabel(p.method)}
                {p.installments ? ` · ${p.installment} מתוך ${p.installments}` : ""}
                {p.chequeNumber ? ` · מס' ${p.chequeNumber}` : ""}
              </td>
              <td>
                {p.returned ? <span className="tag-expense">{failedLabel}</span>
                  : isUpcoming(p) ? <span className="tag-upcoming">עתידי</span>
                  : <span className="tag-income">{outgoing ? "שולם" : "נכנס"}</span>}
              </td>
              <td>
                <div className="row-actions">
                  <button type="button" className="link-btn" onClick={() => setEditing(index)}>תיקון</button>
                  <button type="button" className="link-btn" onClick={() => toggleReturned(index)}>
                    {p.returned ? "ביטול הסימון" : failedLabel}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editing !== null && payments[editing] && (
        <EditPaymentModal
          payment={payments[editing]}
          onSubmit={(patch) => onPatch(editing, patch)}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); onDone(); }}
        />
      )}
    </>
  );
}

function EditPaymentModal({ payment, onSubmit, onClose, onDone }: {
  payment: Payment;
  onSubmit: (patch: PaymentPatch) => Promise<unknown>;
  onClose: () => void;
  onDone: () => void;
}) {
  const originalDate = payment.date.slice(0, 10);
  const [amount, setAmount] = useState<number | "">(payment.amount);
  const [date, setDate] = useState(originalDate);
  const [method, setMethod] = useState<PaymentMethod | "">(payment.method ?? "");
  const [chequeNumber, setChequeNumber] = useState(payment.chequeNumber ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        expected: { amount: payment.amount, date: payment.date },
        amount: Number(amount),
        date: date !== originalDate ? date : undefined,
        method: method || undefined,
        chequeNumber: method === "cheque" ? chequeNumber : "",
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="תיקון תשלום" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          אופן תשלום
          <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod | "")}>
            {!payment.method && <option value="">לא צוין</option>}
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <label>
          סכום
          <input type="number" min="0" step="0.01" inputMode="decimal" value={amount} required
            onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))} />
        </label>
        <label>
          תאריך
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        {method === "cheque" && (
          <label>
            מספר צ'ק
            <input inputMode="numeric" value={chequeNumber} onChange={(e) => setChequeNumber(e.target.value)} />
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
