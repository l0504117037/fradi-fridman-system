import { FormEvent, Fragment, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { hairdressersApi } from "../api/hairdressers";
import { productsApi } from "../api/products";
import { reportsApi } from "../api/reports";
import { wigsApi } from "../api/wigs";
import { Hairdresser, HairdresserLoan, HairdresserSale, LineItem, LineKind, MonthlySummaryEntry, Product, Wig } from "../api/types";
import Modal from "../components/Modal";
import MonthlySummaryModal from "../components/MonthlySummaryModal";
import AddPaymentModal from "../components/AddPaymentModal";
import PaymentFields from "../components/PaymentFields";
import PaymentsTable from "../components/PaymentsTable";
import { categoryLabel, describeLine, isStocked, LINE_KINDS, linesSum, numberOrEmpty, wigTitle } from "../utils/lines";
import { describePayments, money as fmt, newPaymentLine, summarizePayments, todayKey, toPaymentInputs } from "../utils/payments";

const formatDate = (s: string) => {
  const d = new Date(s);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
};

// במכירות ישנות אין פירוט, רק פאה אחת
const itemsOf = (sale: HairdresserSale): LineItem[] =>
  sale.items.length
    ? sale.items
    : [{ kind: "Wig", refs: [], description: sale.wig ? wigTitle(sale.wig) : "-", quantity: 1, unitPrice: sale.totalPrice }];

const LOAN_STATUS: Record<HairdresserLoan["status"], string> = { out: "אצלה", sold: "נמכרה", returned: "הוחזרה" };

export default function HairdresserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [hairdresser, setHairdresser] = useState<Hairdresser | null>(null);
  const [sales, setSales] = useState<HairdresserSale[]>([]);
  const [loans, setLoans] = useState<HairdresserLoan[]>([]);
  const [wigs, setWigs] = useState<Wig[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showEdit, setShowEdit] = useState(false);
  // הפאות שנפתחות מראש בטופס המכירה. null = הטופס סגור
  const [saleLoans, setSaleLoans] = useState<HairdresserLoan[] | null>(null);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [paymentSale, setPaymentSale] = useState<HairdresserSale | null>(null);
  const [summary, setSummary] = useState<MonthlySummaryEntry[] | null>(null);
  const [expandedSale, setExpandedSale] = useState<string | null>(null);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const [detail, wigsData, productsData] = await Promise.all([
        hairdressersApi.detail(id),
        wigsApi.list(),
        productsApi.list(),
      ]);
      setHairdresser(detail.hairdresser);
      setSales(detail.sales);
      setLoans(detail.loans);
      setWigs(wigsData);
      setProducts(productsData);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const handleDeleteSale = async (saleId: string) => {
    if (!id || !confirm("למחוק מכירה זו?")) return;
    try {
      await hairdressersApi.deleteSale(id, saleId);
      load();
    } catch (e) { alert(e instanceof Error ? e.message : String(e)); }
  };

  const handleReturn = async (loan: HairdresserLoan) => {
    if (!id || !confirm("לסמן שהפאה חזרה אלייך?")) return;
    try {
      await hairdressersApi.returnLoan(id, loan._id, todayKey());
      load();
    } catch (e) { alert(e instanceof Error ? e.message : String(e)); }
  };

  const openSummary = async () => {
    if (!hairdresser) return;
    const prefix = `${hairdresser.firstName} ${hairdresser.lastName} — `;
    try {
      const { hairdressersByCategory } = await reportsApi.monthlySummary();
      setSummary(hairdressersByCategory
        .filter((e) => e.itemName.startsWith(prefix))
        .map((e) => ({ ...e, itemName: e.itemName.slice(prefix.length) })));
    } catch (e) { alert(e instanceof Error ? e.message : String(e)); }
  };

  const held = loans.filter((l) => l.status === "out");
  const closed = loans.filter((l) => l.status !== "out");

  const totalDue = sales.reduce((s, r) => s + r.totalPrice, 0);
  const { received: totalPaid, upcoming: totalUpcoming, unsettled: balance } =
    summarizePayments(sales.flatMap((s) => s.payments), totalDue);

  if (loading) return <div className="page"><p>טוען...</p></div>;
  if (error) return <div className="page"><p className="error">{error}</p></div>;
  if (!hairdresser) return null;

  return (
    <div className="page">
      <div className="toolbar">
        <h1>{hairdresser.firstName} {hairdresser.lastName}</h1>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="btn btn-secondary" onClick={openSummary}>סיכום חודשי</button>
          <button className="btn btn-secondary" onClick={() => setShowEdit(true)}>עריכה</button>
        </div>
      </div>

      <p>טלפון: {hairdresser.phone || "-"}{hairdresser.email ? ` | מייל: ${hairdresser.email}` : ""}</p>

      <div className="summary-cards" style={{ marginBottom: "1.5rem" }}>
        <div className="summary-card">
          <div className="label">פאות אצלה עכשיו</div>
          <div className="value">{held.length}</div>
          {held.length > 0 && <div className="card-note">בשווי {fmt(linesSum(held.map((l) => ({ quantity: 1, unitPrice: l.price }))))}</div>}
        </div>
        <div className="summary-card summary-card--expense">
          <div className="label">סה"כ מכירות</div>
          <div className="value">{fmt(totalDue)}</div>
        </div>
        <div className="summary-card summary-card--income">
          <div className="label">נכנס עד היום</div>
          <div className="value">{fmt(totalPaid)}</div>
        </div>
        <div className="summary-card">
          <div className="label">עתיד להיכנס</div>
          <div className="value amount-upcoming">{fmt(totalUpcoming)}</div>
        </div>
        <div className="summary-card summary-card--profit">
          <div className="label">לא הוסדר</div>
          <div className="value">{fmt(balance)}</div>
        </div>
      </div>

      <div className="toolbar">
        <h2 style={{ margin: 0 }}>נמצא אצלה עכשיו</h2>
        <div>
          {held.length > 1 && <><button className="btn btn-secondary" onClick={() => setSaleLoans(held)}>נמכרו כמה יחד</button>{" "}</>}
          <button className="btn" onClick={() => setShowLoanModal(true)}>+ לקחה לניסיון</button>
        </div>
      </div>
      <p className="muted">פאות שהיא לקחה כדי לנסות למכור. אין עליהן חוב עד שמסמנים שנמכרו.</p>
      <table>
        <thead><tr><th>לקחה בתאריך</th><th>פאה</th><th>קטגוריה</th><th>מחיר שסוכם</th><th></th></tr></thead>
        <tbody>
          {held.map((l) => (
            <tr key={l._id}>
              <td>{formatDate(l.takenAt)}</td>
              <td>{l.wig ? wigTitle(l.wig) : "-"}</td>
              <td>{l.wig ? categoryLabel(l.wig.category) : "-"}</td>
              <td>{fmt(l.price)}</td>
              <td>
                <div className="row-actions">
                  <button className="link-btn" onClick={() => setSaleLoans([l])}>נמכרה</button>
                  <button className="link-btn" onClick={() => handleReturn(l)}>הוחזרה</button>
                </div>
              </td>
            </tr>
          ))}
          {held.length === 0 && <tr><td colSpan={5}>אין פאות אצלה כרגע</td></tr>}
        </tbody>
      </table>

      {closed.length > 0 && (
        <details style={{ margin: "0.75rem 0" }}>
          <summary className="link-btn">מה קרה עם פאות קודמות ({closed.length})</summary>
          <table>
            <thead><tr><th>לקחה</th><th>פאה</th><th>מה קרה</th><th>מתי</th></tr></thead>
            <tbody>
              {closed.map((l) => (
                <tr key={l._id}>
                  <td>{formatDate(l.takenAt)}</td>
                  <td>{l.wig ? wigTitle(l.wig) : "-"}</td>
                  <td>{LOAN_STATUS[l.status]}</td>
                  <td>{l.closedAt ? formatDate(l.closedAt) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      <div className="toolbar" style={{ marginTop: "1.5rem" }}>
        <h2 style={{ margin: 0 }}>מכירות</h2>
        <button className="btn" onClick={() => setSaleLoans([])}>+ מכירה חדשה</button>
      </div>

      <table>
        <thead>
          <tr>
            <th>תאריך</th>
            <th>מה קנתה</th>
            <th>מחיר</th>
            <th>איך שילמה</th>
            <th>נכנס עד היום</th>
            <th>עתיד להיכנס</th>
            <th>לא הוסדר</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {sales.map((s) => {
            const { received, upcoming, unsettled } = summarizePayments(s.payments, s.totalPrice);
            const isExpanded = expandedSale === s._id;
            return (
              <Fragment key={s._id}>
              <tr>
                <td>{formatDate(s.date)}</td>
                <td>{itemsOf(s).map((item, i) => <div key={i}>{describeLine(item)}</div>)}</td>
                <td>{fmt(s.totalPrice)}</td>
                <td>{describePayments(s.payments)}</td>
                <td>{fmt(received)}</td>
                <td className="amount-upcoming">{fmt(upcoming)}</td>
                <td className={unsettled > 0 ? "balance-positive" : "balance-zero"}>{fmt(unsettled)}</td>
                <td>
                  <div className="row-actions">
                  {unsettled > 0 && <button className="link-btn" onClick={() => setPaymentSale(s)}>הוסף תשלום</button>}
                  <button className="link-btn" onClick={() => setExpandedSale(isExpanded ? null : s._id)}>
                    {isExpanded ? "הסתר תשלומים" : "הצג תשלומים"}
                  </button>
                  <button className="link-btn link-btn-danger" onClick={() => handleDeleteSale(s._id)}>מחיקה</button>
                  </div>
                </td>
              </tr>
              {isExpanded && (
                <tr className="payments-row">
                  <td colSpan={8}>
                    <PaymentsTable
                      payments={s.payments}
                      onPatch={(index, patch) => hairdressersApi.updatePayment(hairdresser._id, s._id, index, patch)}
                      onDone={load}
                    />
                  </td>
                </tr>
              )}
              </Fragment>
            );
          })}
          {sales.length === 0 && <tr><td colSpan={8}>אין עדיין מכירות</td></tr>}
        </tbody>
      </table>

      {showEdit && (
        <EditHairdresserModal
          hairdresser={hairdresser}
          onClose={() => setShowEdit(false)}
          onSaved={() => { setShowEdit(false); load(); }}
        />
      )}

      {saleLoans && id && (
        <AddSaleModal
          hairdresserId={id}
          wigs={wigs}
          products={products}
          held={held}
          initialLoans={saleLoans}
          onClose={() => setSaleLoans(null)}
          onSaved={() => { setSaleLoans(null); load(); }}
        />
      )}

      {showLoanModal && id && (
        <AddLoansModal
          hairdresserId={id}
          wigs={wigs}
          onClose={() => setShowLoanModal(false)}
          onSaved={() => { setShowLoanModal(false); load(); }}
        />
      )}

      {paymentSale && id && (
        <AddPaymentModal
          name={itemsOf(paymentSale).map(describeLine).join(", ")}
          due={summarizePayments(paymentSale.payments, paymentSale.totalPrice).unsettled}
          onSubmit={(payments) => hairdressersApi.addPayment(id, paymentSale._id, payments)}
          onClose={() => setPaymentSale(null)}
          onDone={() => { setPaymentSale(null); load(); }}
        />
      )}

      {summary && (
        <MonthlySummaryModal
          title={`סיכום חודשי — ${hairdresser.firstName} ${hairdresser.lastName}`}
          entries={summary}
          onClose={() => setSummary(null)}
          labels={{ itemName: "סוג", unitPrice: null, quantity: "כמות", totalPrice: "סה\"כ", paid: "שולם", remaining: "יתרה",
            cards: { quantity: "פריטים שנמכרו", paid: "שולם", remaining: "יתרה", total: "סה\"כ" } }}
        />
      )}
    </div>
  );
}

function EditHairdresserModal({ hairdresser, onClose, onSaved }: {
  hairdresser: Hairdresser; onClose: () => void; onSaved: () => void;
}) {
  const [firstName, setFirstName] = useState(hairdresser.firstName);
  const [lastName, setLastName] = useState(hairdresser.lastName);
  const [phone, setPhone] = useState(hairdresser.phone ?? "");
  const [email, setEmail] = useState(hairdresser.email ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await hairdressersApi.update(hairdresser._id, { firstName, lastName, phone, email });
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setSaving(false); }
  };

  return (
    <Modal title="עריכת פאנית" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <div className="form-row">
          <label>שם פרטי<input value={firstName} onChange={e => setFirstName(e.target.value)} required /></label>
          <label>שם משפחה<input value={lastName} onChange={e => setLastName(e.target.value)} required /></label>
        </div>
        <label>טלפון<input value={phone} onChange={e => setPhone(e.target.value)} /></label>
        <label>מייל<input type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}

interface SaleLine {
  id: number;
  kind: LineKind;
  itemId: string; // פאה או מוצר. לפאה שכבר אצלה: "loan:" ואחריו המזהה
  description: string;
  quantity: number | "";
  unitPrice: number | "";
}

let nextId = 1;
const newSaleLine = (patch: Partial<SaleLine> = {}): SaleLine => ({
  id: nextId++, kind: "Wig", itemId: "", description: "", quantity: 1, unitPrice: "", ...patch,
});

function AddSaleModal({ hairdresserId, wigs, products, held, initialLoans, onClose, onSaved }: {
  hairdresserId: string; wigs: Wig[]; products: Product[]; held: HairdresserLoan[]; initialLoans: HairdresserLoan[];
  onClose: () => void; onSaved: () => void;
}) {
  const [lines, setLines] = useState<SaleLine[]>(() =>
    initialLoans.length ? initialLoans.map((l) => newSaleLine({ itemId: `loan:${l._id}`, unitPrice: l.price })) : [newSaleLine()]);
  const [date, setDate] = useState(todayKey());
  const [paymentLines, setPaymentLines] = useState(() => [newPaymentLine()]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const total = linesSum(lines);
  const update = (id: number, patch: Partial<SaleLine>) =>
    setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const free = (line: SaleLine, itemId: string) => line.itemId === itemId || !lines.some((l) => l.itemId === itemId);

  const priceOf = (itemId: string): number | "" =>
    held.find((l) => `loan:${l._id}` === itemId)?.price ??
    wigs.find((w) => w._id === itemId)?.price ??
    products.find((p) => p._id === itemId)?.price ?? "";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await hairdressersApi.addSale(hairdresserId, {
        items: lines.map((l) => ({
          kind: l.kind,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          ...(l.kind === "Product" ? { productId: l.itemId }
            : l.kind !== "Wig" ? { description: l.description }
            : l.itemId.startsWith("loan:") ? { loanId: l.itemId.slice(5) }
            : { wigId: l.itemId }),
        })),
        date,
        payments: toPaymentInputs(paymentLines, total),
        note: note || undefined,
      });
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setSaving(false); }
  };

  return (
    <Modal title="מכירה לפאנית" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          תאריך מכירה
          <input type="date" value={date} onChange={e => { setDate(e.target.value); e.target.blur(); }} required />
        </label>
        <fieldset className="payment-section">
          <legend>מה היא קנתה</legend>
          {lines.map((l) => (
            <div className="line-item" key={l.id}>
              <label>
                סוג
                <select value={l.kind} onChange={(e) => update(l.id, { ...newSaleLine({ kind: e.target.value as LineKind }), id: l.id })}>
                  {LINE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </label>
              {l.kind === "Wig" && (
                <label>
                  איזו פאה
                  <select value={l.itemId} required onChange={(e) => update(l.id, { itemId: e.target.value, unitPrice: priceOf(e.target.value) })}>
                    <option value="">בחרי פאה</option>
                    {held.length > 0 && (
                      <optgroup label="כבר אצלה">
                        {held.filter((h) => free(l, `loan:${h._id}`)).map((h) => (
                          <option key={h._id} value={`loan:${h._id}`}>{h.wig ? wigTitle(h.wig) : "פאה"} - {fmt(h.price)}</option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="מהמלאי שלי">
                      {wigs.filter((w) => w.quantity > 0 && free(l, w._id)).map((w) => (
                        <option key={w._id} value={w._id}>{wigTitle(w)} ({categoryLabel(w.category)}) - {fmt(w.price)}</option>
                      ))}
                    </optgroup>
                  </select>
                </label>
              )}
              {l.kind === "Product" && (
                <label>
                  איזה מוצר
                  <select value={l.itemId} required onChange={(e) => update(l.id, { itemId: e.target.value, unitPrice: priceOf(e.target.value) })}>
                    <option value="">בחרי מוצר</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id} disabled={p.quantity <= 0}>
                        {p.type} - {fmt(p.price)} {p.quantity <= 0 ? "(נגמר)" : `(${p.quantity} במלאי)`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!isStocked(l.kind) && (
                <label>תיאור<input value={l.description} onChange={(e) => update(l.id, { description: e.target.value })} required /></label>
              )}
              <div className="form-row">
                {l.kind !== "Wig" && (
                  <label>
                    כמות
                    <input type="number" min="1" step="1" inputMode="numeric" value={l.quantity} required
                      onChange={(e) => update(l.id, { quantity: numberOrEmpty(e.target.value) })} />
                  </label>
                )}
                <label>
                  {l.kind === "Wig" ? "מחיר" : "מחיר ליחידה"}
                  <input type="number" min="0" step="0.01" inputMode="decimal" value={l.unitPrice} required
                    onChange={(e) => update(l.id, { unitPrice: numberOrEmpty(e.target.value) })} />
                </label>
              </div>
              {lines.length > 1 && (
                <button type="button" className="link-btn link-btn-danger" onClick={() => setLines(lines.filter((x) => x.id !== l.id))}>
                  הסרת השורה
                </button>
              )}
            </div>
          ))}
          <button type="button" className="link-btn" onClick={() => setLines([...lines, newSaleLine()])}>+ עוד משהו באותה מכירה</button>
        </fieldset>
        <p className="lines-total">סה"כ: {fmt(total)}</p>
        <fieldset className="payment-section">
          <legend>תשלום (אפשר גם אחר כך)</legend>
          <PaymentFields lines={paymentLines} onChange={(next) => { setPaymentLines(next); setError(""); }} due={total || null} />
        </fieldset>
        <label>הערה<textarea value={note} onChange={e => setNote(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}

function AddLoansModal({ hairdresserId, wigs, onClose, onSaved }: {
  hairdresserId: string; wigs: Wig[]; onClose: () => void; onSaved: () => void;
}) {
  const [chosen, setChosen] = useState<{ wig: Wig; price: number | "" }[]>([]);
  const [date, setDate] = useState(todayKey());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const available = wigs.filter((w) => w.quantity > 0 && !chosen.some((c) => c.wig._id === w._id));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!chosen.length) { setError("יש לבחור לפחות פאה אחת"); return; }
    setSaving(true);
    setError("");
    try {
      await hairdressersApi.addLoans(hairdresserId, { date, items: chosen.map((c) => ({ wigId: c.wig._id, price: Number(c.price) })) });
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setSaving(false); }
  };

  return (
    <Modal title="לקחה פאות לניסיון" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          תאריך
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label>
          הוספת פאה
          <select value="" onChange={(e) => {
            const wig = wigs.find((w) => w._id === e.target.value);
            if (wig) setChosen([...chosen, { wig, price: wig.price }]);
          }}>
            <option value="">{available.length ? "בחרי פאה (אפשר כמה, אחת אחרי השנייה)" : "אין עוד פאות אצלך"}</option>
            {available.map((w) => <option key={w._id} value={w._id}>{wigTitle(w)} ({categoryLabel(w.category)}) - {fmt(w.price)}</option>)}
          </select>
        </label>
        {chosen.map((c) => (
          <div className="line-item" key={c.wig._id}>
            <label>
              {wigTitle(c.wig)} — מחיר אם תימכר
              <input type="number" min="0" step="0.01" inputMode="decimal" value={c.price} required
                onChange={(e) => setChosen(chosen.map((x) => (x === c ? { ...x, price: numberOrEmpty(e.target.value) } : x)))} />
            </label>
            <button type="button" className="link-btn link-btn-danger" onClick={() => setChosen(chosen.filter((x) => x !== c))}>הסרה</button>
          </div>
        ))}
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
