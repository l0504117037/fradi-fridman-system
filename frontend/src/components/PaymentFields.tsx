import {
  ChequeRow, linesTotal, MAX_INSTALLMENTS, money, newPaymentLine, PAYMENT_METHODS, PaymentLine, round2,
  splitAmount, withCheques,
} from "../utils/payments";
import { PaymentMethod } from "../api/types";

const numberOrEmpty = (value: string): number | "" => (value === "" ? "" : Number(value));

interface PaymentFieldsProps {
  lines: PaymentLine[];
  onChange: (lines: PaymentLine[]) => void;
  outgoing?: boolean; // כסף שיוצא ממני, ולא נכנס
  due: number | null; // כמה נשאר לשלם. null = עוד לא ידוע
  methods?: typeof PAYMENT_METHODS; // אילו אמצעי תשלום להציע
}

// בחירת אופן תשלום, כולל חלוקה לתשלומים ושילוב של כמה אמצעים
export default function PaymentFields({ lines, onChange, due, outgoing = false, methods = PAYMENT_METHODS }: PaymentFieldsProps) {
  const left = due === null ? null : round2(due - linesTotal(lines));

  const update = (id: number, patch: Partial<PaymentLine>, refill = true) =>
    onChange(lines.map((l) => {
      if (l.id !== id) return l;
      const next = { ...l, ...patch };
      return refill ? withCheques(next) : next;
    }));

  const updateCheque = (line: PaymentLine, index: number, patch: Partial<ChequeRow>) => {
    const cheques = line.cheques.map((c, i) => (i === index ? { ...c, ...patch } : c));
    // הסכום הכולל הוא תמיד סכום הצ'קים
    const amount = round2(cheques.reduce((s, c) => s + Number(c.amount || 0), 0));
    update(line.id, { cheques, amount }, false);
  };

  return (
    <div className="payment-fields">
      {lines.map((line) => {
        const canSplit = line.method === "credit" || line.method === "cheque";
        const count = Number(line.installments);
        const parts =
          line.method === "credit" && count > 1 && count <= MAX_INSTALLMENTS && Number.isInteger(count) && Number(line.amount) > 0
            ? splitAmount(Number(line.amount), count)
            : null;
        return (
          <div className="payment-line" key={line.id}>
            <div className="form-row">
              <label>
                אופן תשלום
                <select
                  value={line.method}
                  onChange={(e) => {
                    const method = e.target.value as PaymentMethod | "";
                    update(line.id, {
                      method,
                      installments: method === "credit" || method === "cheque" ? line.installments : 1,
                    });
                  }}
                >
                  <option value="">בחרי</option>
                  {methods.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </label>
              <label>
                סכום
                <input
                  type="number" min="0" step="0.01" inputMode="decimal"
                  value={line.amount}
                  onChange={(e) => update(line.id, { amount: numberOrEmpty(e.target.value) })}
                />
              </label>
            </div>
            <div className="form-row">
              {canSplit && (
                <label>
                  {line.method === "cheque" ? "כמה צ'קים" : "כמה תשלומים"}
                  <input
                    type="number" min="1" max={MAX_INSTALLMENTS} inputMode="numeric"
                    value={line.installments}
                    onChange={(e) => update(line.id, { installments: numberOrEmpty(e.target.value) })}
                  />
                </label>
              )}
              <label>
                {canSplit && count > 1 ? "תאריך התשלום הראשון" : outgoing ? "תאריך התשלום" : "תאריך כניסת הכסף"}
                <input type="date" value={line.date} onChange={(e) => update(line.id, { date: e.target.value })} />
              </label>
            </div>

            {parts && (
              <p className="payment-hint">
                {parts[0] === parts[1]
                  ? `${count} תשלומים של ${money(parts[0])}, אחד בכל חודש`
                  : `תשלום ראשון ${money(parts[0])}, ועוד ${count - 1} תשלומים של ${money(parts[1])}`}
              </p>
            )}

            {line.cheques.length > 0 && (
              <div className="cheque-list">
                <div className="cheque-row cheque-row--head">
                  <span></span><span>תאריך</span><span>סכום</span><span>מספר צ'ק</span>
                </div>
                {line.cheques.map((c, i) => (
                  <div className="cheque-row" key={i}>
                    <span>{i + 1}</span>
                    <input type="date" aria-label={`תאריך צ'ק ${i + 1}`} value={c.date}
                      onChange={(e) => updateCheque(line, i, { date: e.target.value })} />
                    <input type="number" min="0" step="0.01" inputMode="decimal" aria-label={`סכום צ'ק ${i + 1}`} value={c.amount}
                      onChange={(e) => updateCheque(line, i, { amount: numberOrEmpty(e.target.value) })} />
                    <input inputMode="numeric" placeholder="מספר צ'ק" aria-label={`מספר צ'ק ${i + 1}`} value={c.chequeNumber}
                      onChange={(e) => updateCheque(line, i, { chequeNumber: e.target.value })} />
                  </div>
                ))}
              </div>
            )}

            {lines.length > 1 && (
              <button type="button" className="link-btn link-btn-danger"
                onClick={() => onChange(lines.filter((l) => l.id !== line.id))}>
                הסרת אמצעי התשלום הזה
              </button>
            )}
          </div>
        );
      })}

      <div className="payment-footer">
        <button type="button" className="link-btn" onClick={() => onChange([...lines, newPaymentLine()])}>
          + הוספת אמצעי תשלום
        </button>
        {left !== null && (
          <span className={left < 0 ? "amount-remaining" : "muted"}>
            {left < 0 ? `${money(-left)} יותר מדי` : left === 0 ? "הכול הוסדר" : `עוד נשאר להסדיר: ${money(left)}`}
          </span>
        )}
        {left !== null && left > 0 && (
          <button type="button" className="link-btn" onClick={() => {
            const last = lines[lines.length - 1];
            update(last.id, { amount: round2(Number(last.amount || 0) + left) });
          }}>
            מילוי כל היתרה
          </button>
        )}
      </div>
    </div>
  );
}
