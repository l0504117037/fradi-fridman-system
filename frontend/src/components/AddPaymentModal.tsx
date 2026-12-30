import { FormEvent, useState } from "react";
import { PaymentInput } from "../api/types";
import { money, newPaymentLine, toPaymentInputs } from "../utils/payments";
import Modal from "./Modal";
import PaymentFields from "./PaymentFields";

// הוספת תשלום לקנייה / שירות / מכירה קיימים
export default function AddPaymentModal({
  name,
  due,
  outgoing,
  onSubmit,
  onClose,
  onDone,
}: {
  name: string;
  due: number;
  outgoing?: boolean;
  onSubmit: (payments: PaymentInput[]) => Promise<unknown>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [lines, setLines] = useState(() => [newPaymentLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payments = toPaymentInputs(lines, due);
      if (payments.length === 0) throw new Error("יש להזין תשלום");
      await onSubmit(payments);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`הוספת תשלום — ${name} (נשאר להסדיר ${money(due)})`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <PaymentFields lines={lines} onChange={(next) => { setLines(next); setError(""); }} due={due} outgoing={outgoing} />
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
