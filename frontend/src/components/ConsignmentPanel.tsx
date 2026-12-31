import { FormEvent, useState } from "react";
import { suppliersApi } from "../api/suppliers";
import { Consignment } from "../api/types";
import { numberOrEmpty } from "../utils/lines";
import { money, newPaymentLine, round2, todayKey, toPaymentInputs } from "../utils/payments";
import Modal from "./Modal";
import PaymentFields from "./PaymentFields";

const PER_LABELS: Record<Consignment["per"], string> = { 1000: "לקילו", 100: "ל-100 גרם", 1: "לגרם" };
const grams = (n: number) => `${n.toLocaleString("he-IL")} גרם`;
const costOf = (c: Consignment, used: number) => round2((used * c.price) / c.per);

// שיער שנלקח מהספק בקומיסיון: משלמים רק על מה שלא הוחזר
export default function ConsignmentPanel({ supplierId, items, onChange }: {
  supplierId: string;
  items: Consignment[];
  onChange: () => void;
}) {
  const [modal, setModal] = useState<"take" | "settle" | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [error, setError] = useState("");

  const openItems = items.filter((c) => c.status === "out");
  const closedItems = items.filter((c) => c.status === "closed");

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const done = () => { setModal(null); onChange(); };

  return (
    <section className="consignments">
      <div className="toolbar">
        <h2>שיער בקומיסיון</h2>
        <div>
          {openItems.length > 0 && <button className="btn btn-secondary" onClick={() => setModal("settle")}>החזרה וחישוב</button>}{" "}
          <button className="btn" onClick={() => setModal("take")}>+ לקחתי בקומיסיון</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {openItems.length === 0 ? <p className="muted">אין אצלך עכשיו שיער בקומיסיון מהספק הזה.</p> : (
        <table className="card-table">
          <thead><tr><th>נלקח בתאריך</th><th>שיער</th><th>כמה</th><th>מחיר</th><th></th></tr></thead>
          <tbody>
            {openItems.map((c) => (
              <tr key={c._id}>
                <td data-label="נלקח בתאריך">{new Date(c.takenAt).toLocaleDateString("he-IL")}</td>
                <td className="card-title">{c.description}</td>
                <td data-label="כמה">{grams(c.grams)}</td>
                <td data-label="מחיר">{money(c.price)} {PER_LABELS[c.per]}</td>
                <td className="card-wide">
                  <button className="link-btn link-btn-danger" onClick={() => {
                    if (window.confirm("למחוק את השורה? מתאים רק ללקיחה שנרשמה בטעות.")) run(() => suppliersApi.deleteConsignment(supplierId, c._id));
                  }}>מחיקה</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {closedItems.length > 0 && (
        <button className="link-btn" onClick={() => setShowClosed(!showClosed)}>
          {showClosed ? "הסתרת מה שכבר נסגר" : `מה שכבר נסגר (${closedItems.length})`}
        </button>
      )}
      {showClosed && closedItems.length > 0 && (
        <table className="card-table">
          <thead><tr><th>נסגר בתאריך</th><th>שיער</th><th>נלקח</th><th>הוחזר</th><th>השתמשתי</th><th>לתשלום</th><th></th></tr></thead>
          <tbody>
            {closedItems.map((c) => {
              const used = round2(c.grams - (c.returnedGrams ?? 0));
              return (
                <tr key={c._id}>
                  <td data-label="נסגר בתאריך">{c.closedAt ? new Date(c.closedAt).toLocaleDateString("he-IL") : "-"}</td>
                  <td className="card-title">{c.description}</td>
                  <td data-label="נלקח">{grams(c.grams)}</td>
                  <td data-label="הוחזר">{grams(c.returnedGrams ?? 0)}</td>
                  <td data-label="השתמשתי">{grams(used)}</td>
                  <td data-label="לתשלום">{money(costOf(c, used))}</td>
                  <td className="card-wide">
                    {c.purchase
                      ? <span className="muted">לביטול: מוחקים את הקנייה למטה</span>
                      : <button className="link-btn" onClick={() => run(() => suppliersApi.reopenConsignment(supplierId, c._id))}>ביטול הסגירה</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {modal === "take" && <TakeModal supplierId={supplierId} onClose={() => setModal(null)} onDone={done} />}
      {modal === "settle" && <SettleModal supplierId={supplierId} items={openItems} onClose={() => setModal(null)} onDone={done} />}
    </section>
  );
}

interface TakeLine {
  id: number;
  description: string;
  grams: number | "";
  price: number | "";
  per: Consignment["per"];
}

let nextId = 1;
const newTakeLine = (): TakeLine => ({ id: nextId++, description: "", grams: "", price: "", per: 1000 });

function TakeModal({ supplierId, onClose, onDone }: { supplierId: string; onClose: () => void; onDone: () => void }) {
  const [lines, setLines] = useState(() => [newTakeLine()]);
  const [date, setDate] = useState(todayKey());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const update = (id: number, patch: Partial<TakeLine>) => setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await suppliersApi.addConsignments(supplierId, {
        date,
        items: lines.map((l) => ({ description: l.description, grams: Number(l.grams), price: Number(l.price), per: l.per })),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="לקחתי שיער בקומיסיון" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <p className="muted">לא נרשם חוב ולא הוצאה. הסכום יחושב רק כשתחזירי את מה שנשאר.</p>
        <label>תאריך<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <fieldset className="payment-section">
          <legend>מה לקחתי</legend>
          {lines.map((l) => (
            <div className="line-item" key={l.id}>
              <label>
                איזה שיער
                <input value={l.description} placeholder={'לדוגמה: חום 50 ס"מ'} required onChange={(e) => update(l.id, { description: e.target.value })} />
              </label>
              <label>
                כמה גרם
                <input type="number" min="0.01" step="0.01" inputMode="decimal" value={l.grams} required
                  onChange={(e) => update(l.id, { grams: numberOrEmpty(e.target.value) })} />
              </label>
              <div className="form-row">
                <label>
                  מחיר
                  <input type="number" min="0.01" step="0.01" inputMode="decimal" value={l.price} required
                    onChange={(e) => update(l.id, { price: numberOrEmpty(e.target.value) })} />
                </label>
                <label>
                  המחיר הוא
                  <select value={l.per} onChange={(e) => update(l.id, { per: Number(e.target.value) as Consignment["per"] })}>
                    {([1000, 100, 1] as const).map((per) => <option key={per} value={per}>{PER_LABELS[per]}</option>)}
                  </select>
                </label>
              </div>
              {lines.length > 1 && (
                <button type="button" className="link-btn link-btn-danger" onClick={() => setLines(lines.filter((x) => x.id !== l.id))}>הסרת השורה</button>
              )}
            </div>
          ))}
          <button type="button" className="link-btn" onClick={() => setLines([...lines, newTakeLine()])}>+ עוד סוג שיער</button>
        </fieldset>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}

function SettleModal({ supplierId, items, onClose, onDone }: {
  supplierId: string; items: Consignment[]; onClose: () => void; onDone: () => void;
}) {
  const [returned, setReturned] = useState<Record<string, number | "">>({});
  const [date, setDate] = useState(todayKey());
  const [paymentLines, setPaymentLines] = useState(() => [newPaymentLine()]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const filled = items.filter((c) => (returned[c._id] ?? "") !== "");
  const usedOf = (c: Consignment) => Math.max(0, round2(c.grams - Number(returned[c._id])));
  const total = round2(filled.reduce((s, c) => s + costOf(c, usedOf(c)), 0));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!filled.length) return setError("יש לכתוב כמה הוחזר, לפחות בשורה אחת");
    setSaving(true);
    try {
      await suppliersApi.settleConsignments(supplierId, {
        date,
        items: filled.map((c) => ({ id: c._id, returnedGrams: Number(returned[c._id]) })),
        payments: total > 0 ? toPaymentInputs(paymentLines, total) : [],
        note: note || undefined,
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="החזרת שיער וחישוב לתשלום" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <p className="muted">כתבי כמה גרם את מחזירה. לא מחזירה כלום? כתבי 0. שורה ריקה תישאר פתוחה אצלך.</p>
        <label>תאריך ההחזרה<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        {items.map((c) => (
          <div className="line-item" key={c._id}>
            <strong>{c.description}</strong>
            <span className="muted">לקחתי {grams(c.grams)} · {money(c.price)} {PER_LABELS[c.per]}</span>
            <label>
              כמה גרם מחזירה
              <input type="number" min="0" max={c.grams} step="0.01" inputMode="decimal" aria-label={`כמה גרם מחזירה: ${c.description}`}
                value={returned[c._id] ?? ""} onChange={(e) => setReturned({ ...returned, [c._id]: numberOrEmpty(e.target.value) })} />
            </label>
            {(returned[c._id] ?? "") !== "" && <span>השתמשתי ב-{grams(usedOf(c))} = <strong>{money(costOf(c, usedOf(c)))}</strong></span>}
          </div>
        ))}
        <p className="lines-total">סה"כ לתשלום לספק: {money(total)}</p>
        {total > 0 && (
          <fieldset className="payment-section">
            <legend>תשלום (אפשר גם אחר כך)</legend>
            <PaymentFields lines={paymentLines} onChange={(next) => { setPaymentLines(next); setError(""); }} due={total} outgoing />
          </fieldset>
        )}
        <label>הערה<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
