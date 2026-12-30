import { FormEvent, useState } from "react";
import { AttendanceSummary, PaymentInput } from "../api/types";
import { formatHoursAmount, formatMonthLabel } from "../utils/date";
import { money, newPaymentLine, PAYMENT_METHODS, PaymentLine, toPaymentInputs } from "../utils/payments";
import Modal from "./Modal";
import PaymentFields from "./PaymentFields";

const SALARY_METHODS = PAYMENT_METHODS.filter((m) => m.value !== "credit");

type SalarySummary = Omit<AttendanceSummary, "employee">;

// תשלום לעובדת על חודש אחד. השעות מגיעות מהשעון או מהכרטיס שלה
export default function PaySalaryModal({ summary, month, onPay, onClose, onDone }: {
  summary: SalarySummary;
  month: string;
  onPay: (payments: PaymentInput[]) => Promise<unknown>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [lines, setLines] = useState<PaymentLine[]>(() => [{ ...newPaymentLine(), amount: summary.remaining }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payments = toPaymentInputs(lines, summary.remaining);
      if (payments.length === 0) throw new Error("יש להזין תשלום");
      await onPay(payments);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <Modal title={`תשלום ל${summary.name} – ${formatMonthLabel(month)}`} onClose={onClose}>
      <table>
        <tbody>
          <tr><td>שעות סטודיו</td><td>{formatHoursAmount(summary.studioHours)}</td></tr>
          <tr><td>שעות עבודות יד</td><td>{formatHoursAmount(summary.handworkHours)}</td></tr>
          <tr><td>מגיע לה</td><td>{money(summary.due)}</td></tr>
          <tr><td>כבר שולם</td><td>{money(summary.paid)}</td></tr>
          <tr className="total-row"><td>נשאר לשלם</td><td>{money(summary.remaining)}</td></tr>
        </tbody>
      </table>
      {summary.openCount > 0 && (
        <p className="error">
          {summary.openCount === 1 ? "יש כניסה אחת בלי יציאה. היא לא נכללת בחישוב." : `יש ${summary.openCount} כניסות בלי יציאה. הן לא נכללות בחישוב.`}
        </p>
      )}
      {summary.missingHandworkRate && (
        <p className="error">לא הוגדר שכר לעבודות יד, ולכן השעות האלה מחושבות כ-₪0.</p>
      )}
      {summary.replacedHours !== null && (
        <p className="error">בכרטיס העובדת הוקלדו {formatHoursAmount(summary.replacedHours)} שעות. בתשלום הן יוחלפו בשעות מהשעון.</p>
      )}
      <form onSubmit={handleSubmit} className="form">
        <PaymentFields
          lines={lines} due={summary.remaining} outgoing methods={SALARY_METHODS}
          onChange={(next) => { setLines(next); setError(""); }}
        />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירת התשלום"}</button>
      </form>
    </Modal>
  );
}
