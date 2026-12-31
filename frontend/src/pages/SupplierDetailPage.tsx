import { FormEvent, Fragment, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { productsApi } from "../api/products";
import { PurchaseLineInput, ReturnLineInput, suppliersApi } from "../api/suppliers";
import { Consignment, LineKind, Product, Supplier, SupplierTransaction, Wig } from "../api/types";
import { wigsApi } from "../api/wigs";
import AddPaymentModal from "../components/AddPaymentModal";
import ConsignmentPanel from "../components/ConsignmentPanel";
import Modal from "../components/Modal";
import PaymentFields from "../components/PaymentFields";
import PaymentsTable from "../components/PaymentsTable";
import { categoryLabel, describeLine, isStocked, LINE_KINDS, linesSum, numberOrEmpty, wigTitle } from "../utils/lines";
import { describePayments, money, newPaymentLine, summarizePayments, todayKey, toPaymentInputs } from "../utils/payments";

const TYPE_LABELS: Record<SupplierTransaction["type"], string> = {
  purchase: "קנייה",
  return: "החזרה",
  payment: "תשלום כללי",
};

export default function SupplierDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [wigs, setWigs] = useState<Wig[]>([]);
  const [consignments, setConsignments] = useState<Consignment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [modal, setModal] = useState<SupplierTransaction["type"] | null>(null);
  const [paying, setPaying] = useState<SupplierTransaction | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const [s, p, w, c] = await Promise.all([
        suppliersApi.get(id), productsApi.list(), wigsApi.list(), suppliersApi.consignments(id),
      ]);
      setSupplier(s);
      setProducts(p);
      setWigs(w);
      setConsignments(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading && !supplier) return <p>טוען...</p>;
  if (error) return <p className="error">{error}</p>;
  if (!supplier) return null;

  const summary = supplier.summary ?? { totalPurchased: 0, totalReturned: 0, totalPaid: 0, upcoming: 0, balance: 0 };
  const transactions = [...supplier.transactions].sort((a, b) => b.date.localeCompare(a.date));
  const closeAndReload = () => { setModal(null); setPaying(null); load(); };

  const handleDelete = async (t: SupplierTransaction) => {
    if (!window.confirm("למחוק את הקנייה? מה שנכנס ממנה למלאי יירד, ושיער מקומיסיון יחזור להיות פתוח.")) return;
    setActionError("");
    try {
      await suppliersApi.deletePurchase(supplier._id, t._id);
      load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="page">
      <div className="toolbar">
        <h1>{supplier.name}</h1>
        <div>
          <button className="btn btn-secondary" onClick={() => setModal("return")}>החזרה לספק</button>{" "}
          <button className="btn btn-secondary" onClick={() => setModal("payment")}>תשלום כללי</button>{" "}
          <button className="btn" onClick={() => setModal("purchase")}>+ קנייה מהספק</button>
        </div>
      </div>
      <p>
        טלפון: {supplier.phone || "-"} | מייל: {supplier.email || "-"} | כתובת: {supplier.address || "-"}
      </p>

      <div className="summary-cards">
        <div className="summary-card">
          <div className="label">סה"כ קניות</div>
          <div className="value">{money(summary.totalPurchased)}</div>
        </div>
        <div className="summary-card">
          <div className="label">סה"כ החזרות</div>
          <div className="value">{money(summary.totalReturned)}</div>
        </div>
        <div className="summary-card">
          <div className="label">שולם עד היום</div>
          <div className="value">{money(summary.totalPaid)}</div>
        </div>
        <div className="summary-card">
          <div className="label">תשלומים עתידיים</div>
          <div className="value amount-upcoming">{money(summary.upcoming)}</div>
        </div>
        <div className="summary-card">
          <div className="label">{summary.balance < 0 ? "יתרת זכות אצל הספק" : "לא הוסדר (חוב)"}</div>
          <div className={`value ${summary.balance > 0 ? "balance-positive" : "balance-zero"}`}>{money(Math.abs(summary.balance))}</div>
        </div>
      </div>

      <ConsignmentPanel supplierId={supplier._id} items={consignments} onChange={load} />

      <h2>קניות, החזרות ותשלומים</h2>
      {actionError && <p className="error">{actionError}</p>}
      <table>
        <thead>
          <tr>
            <th>תאריך</th><th>סוג</th><th>מה</th><th>סכום</th><th>איך שולם</th><th>לא הוסדר</th><th>הערה</th><th></th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((t) => {
            // בקניות ישנות אין פירוט, והתשלומים שלהן נרשמו בנפרד כתשלום כללי
            const detailed = t.type === "purchase" && t.items.length > 0;
            const { unsettled } = summarizePayments(t.payments, t.amount);
            return (
              <Fragment key={t._id}>
                <tr>
                  <td>{new Date(t.date).toLocaleDateString("he-IL")}</td>
                  <td>{TYPE_LABELS[t.type]}</td>
                  <td>{t.items.length ? t.items.map((item, i) => <div key={i}>{describeLine(item)}</div>) : "-"}</td>
                  <td>{money(t.amount)}</td>
                  <td>{describePayments(t.payments)}</td>
                  <td className={detailed && unsettled > 0 ? "balance-positive" : "balance-zero"}>{detailed ? money(unsettled) : "-"}</td>
                  <td>{t.note || "-"}</td>
                  <td>
                    <div className="row-actions">
                      {detailed && unsettled > 0 && <button className="link-btn" onClick={() => setPaying(t)}>הוסף תשלום</button>}
                      {t.payments.length > 0 && (
                        <button className="link-btn" onClick={() => setExpanded(expanded === t._id ? null : t._id)}>
                          {expanded === t._id ? "הסתר תשלומים" : "הצג תשלומים"}
                        </button>
                      )}
                      {detailed && t.payments.length === 0 && (
                        <button className="link-btn link-btn-danger" onClick={() => handleDelete(t)}>מחיקה</button>
                      )}
                    </div>
                  </td>
                </tr>
                {expanded === t._id && (
                  <tr className="payments-row">
                    <td colSpan={8}>
                      <PaymentsTable
                        payments={t.payments}
                        outgoing
                        onPatch={(index, patch) => suppliersApi.updatePayment(supplier._id, t._id, index, patch)}
                        onDone={load}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {transactions.length === 0 && <tr><td colSpan={8}>אין עדיין תנועות מול הספק</td></tr>}
        </tbody>
      </table>

      {modal === "purchase" && (
        <PurchaseModal supplierId={supplier._id} products={products} wigs={wigs} onClose={() => setModal(null)} onDone={closeAndReload} />
      )}
      {modal === "return" && (
        <ReturnModal supplierId={supplier._id} products={products} wigs={wigs} onClose={() => setModal(null)} onDone={closeAndReload} />
      )}
      {modal === "payment" && (
        <GeneralPaymentModal supplierId={supplier._id} onClose={() => setModal(null)} onDone={closeAndReload} />
      )}
      {paying && (
        <AddPaymentModal
          name={supplier.name}
          due={summarizePayments(paying.payments, paying.amount).unsettled}
          outgoing
          onSubmit={(payments) => suppliersApi.addPayment(supplier._id, paying._id, payments)}
          onClose={() => setPaying(null)}
          onDone={closeAndReload}
        />
      )}
    </div>
  );
}

interface PurchaseLine {
  id: number;
  kind: LineKind;
  quantity: number | "";
  unitPrice: number | "";
  description: string; // שיער / סקין / אחר
  itemId: string; // מוצר מהרשימה. "new" = חדש
  name: string; // שם של פאה או מוצר חדש
  code: string;
  color: string;
  size: string;
  category: Wig["category"];
  salePrice: number | "";
  warranty: number | "";
  noStock: boolean; // מוצר שלא מוסיפים למלאי
}

let nextId = 1;
const newPurchaseLine = (): PurchaseLine => ({
  id: nextId++, kind: "Wig", quantity: 1, unitPrice: "", description: "", itemId: "", name: "", code: "",
  color: "", size: "", category: "standard", salePrice: "", warranty: "", noStock: false,
});

const toPurchaseInput = (l: PurchaseLine): PurchaseLineInput => {
  if (l.unitPrice === "") throw new Error("יש להזין כמה עלתה כל שורה");
  const base = { kind: l.kind, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) };
  if (l.kind === "Wig") {
    if (l.salePrice === "") throw new Error("יש להזין מחיר מכירה לפאה");
    return {
      ...base,
      wig: {
        code: l.code, name: l.name, color: l.color, size: l.size, category: l.category,
        price: Number(l.salePrice), warrantyTime: Number(l.warranty || 0),
      },
    };
  }
  if (l.kind !== "Product") return { ...base, description: l.description };
  if (!l.itemId) throw new Error("יש לבחור מוצר");
  const stock = { ...base, ...(l.noStock && { noStock: true }) };
  if (l.itemId !== "new") return { ...stock, productId: l.itemId };
  return { ...stock, product: { type: l.name, price: Number(l.salePrice), warrantyTime: Number(l.warranty || 0) } };
};

interface TransactionModalProps {
  supplierId: string;
  products: Product[];
  wigs: Wig[];
  onClose: () => void;
  onDone: () => void;
}

function PurchaseModal({ supplierId, products, wigs, onClose, onDone }: TransactionModalProps) {
  const [lines, setLines] = useState(() => [newPurchaseLine()]);
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState("");
  const [paymentLines, setPaymentLines] = useState(() => [newPaymentLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const total = linesSum(lines);
  const update = (id: number, patch: Partial<PurchaseLine>) =>
    setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  // דגם אחד מכל סוג, למילוי מהיר של הפרטים
  const models = Array.from(new Map(wigs.map((w) => [[w.name, w.color, w.size, w.category].join("|"), w])).values());

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await suppliersApi.addTransaction(supplierId, {
        type: "purchase", date, note: note || undefined,
        items: lines.map(toPurchaseInput),
        payments: toPaymentInputs(paymentLines, total),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="קנייה מהספק" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          תאריך הקנייה
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>

        <fieldset className="payment-section">
          <legend>מה קניתי</legend>
          {lines.map((l) => {
            const isNewItem = l.kind === "Wig" || (l.kind === "Product" && l.itemId === "new");
            return (
              <div className="line-item" key={l.id}>
                <label>
                  סוג
                  <select value={l.kind} onChange={(e) => update(l.id, { ...newPurchaseLine(), id: l.id, kind: e.target.value as LineKind })}>
                    {LINE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                  </select>
                </label>

                {l.kind === "Product" && (
                  <label>
                    איזה מוצר
                    <select value={l.itemId} onChange={(e) => update(l.id, { itemId: e.target.value })} required>
                      <option value="">בחרי</option>
                      <option value="new">+ מוצר חדש</option>
                      {products.map((p) => <option key={p._id} value={p._id}>{p.type} ({p.quantity} במלאי)</option>)}
                    </select>
                  </label>
                )}

                {l.kind === "Wig" && models.length > 0 && (
                  <label>
                    דגם שכבר היה לי (ממלא את הפרטים)
                    <select value={l.itemId} onChange={(e) => {
                      const w = wigs.find((x) => x._id === e.target.value);
                      update(l.id, w
                        ? { itemId: w._id, name: w.name, color: w.color ?? "", size: w.size ?? "", category: w.category, salePrice: w.price, warranty: w.warrantyTime }
                        : { itemId: "" });
                    }}>
                      <option value="">דגם חדש</option>
                      {models.map((w) => <option key={w._id} value={w._id}>{wigTitle({ ...w, code: undefined })} ({categoryLabel(w.category)})</option>)}
                    </select>
                  </label>
                )}

                {(l.kind === "Product" || l.kind === "other") && (
                  <label>
                    להוסיף למלאי?
                    <select value={l.kind === "Product" && !l.noStock ? "yes" : "no"} onChange={(e) => {
                      const yes = e.target.value === "yes";
                      // "אחר" שנכנס למלאי הופך למוצר, עם השם שכבר נכתב
                      if (l.kind === "other") { if (yes) update(l.id, { kind: "Product", itemId: "new", name: l.description, noStock: false }); }
                      else update(l.id, { noStock: !yes });
                    }}>
                      <option value="yes">כן</option>
                      <option value="no">לא, רק לרשום הוצאה</option>
                    </select>
                  </label>
                )}

                {isNewItem && (
                  <label>
                    {l.kind === "Wig" ? "שם / דגם" : "שם המוצר"}
                    <input value={l.name} onChange={(e) => update(l.id, { name: e.target.value })} required />
                  </label>
                )}

                {l.kind === "Wig" && (
                  <>
                    <div className="form-row">
                      <label>צבע<input value={l.color} onChange={(e) => update(l.id, { color: e.target.value })} /></label>
                      <label>מידה<input value={l.size} onChange={(e) => update(l.id, { size: e.target.value })} /></label>
                    </div>
                    <div className="form-row">
                      <label>
                        קטגוריה
                        <select value={l.category} onChange={(e) => update(l.id, { category: e.target.value as Wig["category"] })}>
                          <option value="standard">סטנדרט</option>
                          <option value="boutique">בוטיק</option>
                        </select>
                      </label>
                      <label>קוד (לא חובה)<input value={l.code} onChange={(e) => update(l.id, { code: e.target.value })} /></label>
                    </div>
                  </>
                )}

                {!isStocked(l.kind) && (
                  <label>
                    תיאור
                    <input value={l.description} required
                      placeholder={l.kind === "hair" ? "לדוגמה: 500 גרם שיער חום" : ""}
                      onChange={(e) => update(l.id, { description: e.target.value })} />
                  </label>
                )}

                <div className="form-row">
                  <label>
                    כמות
                    <input type="number" min="1" step="1" inputMode="numeric" value={l.quantity} required
                      onChange={(e) => update(l.id, { quantity: numberOrEmpty(e.target.value) })} />
                  </label>
                  <label>
                    מחיר קנייה ליחידה
                    <input type="number" min="0" step="0.01" inputMode="decimal" value={l.unitPrice} required
                      onChange={(e) => update(l.id, { unitPrice: numberOrEmpty(e.target.value) })} />
                  </label>
                </div>

                {isNewItem && (
                  <div className="form-row">
                    <label>
                      {l.kind === "Wig" ? "מחיר מכירה" : "מחיר מכירה (לא חובה)"}
                      <input type="number" min="0" step="0.01" inputMode="decimal" value={l.salePrice} required={l.kind === "Wig"}
                        onChange={(e) => update(l.id, { salePrice: numberOrEmpty(e.target.value) })} />
                    </label>
                    <label>
                      אחריות (חודשים)
                      <input type="number" min="0" step="1" inputMode="numeric" value={l.warranty}
                        onChange={(e) => update(l.id, { warranty: numberOrEmpty(e.target.value) })} />
                    </label>
                  </div>
                )}

                {l.kind === "Wig" && Number(l.quantity) > 1 && (
                  <p className="muted">ייפתחו {l.quantity} פאות נפרדות, ולכל אחת קוד משלה.</p>
                )}
                {(!isStocked(l.kind) || l.noStock) && <p className="muted">נרשם כהוצאה בלבד, בלי מלאי.</p>}
                {lines.length > 1 && (
                  <button type="button" className="link-btn link-btn-danger" onClick={() => setLines(lines.filter((x) => x.id !== l.id))}>
                    הסרת השורה
                  </button>
                )}
              </div>
            );
          })}
          <button type="button" className="link-btn" onClick={() => setLines([...lines, newPurchaseLine()])}>+ עוד משהו באותה קנייה</button>
        </fieldset>

        <p className="lines-total">סה"כ הקנייה: {money(total)}</p>

        <fieldset className="payment-section">
          <legend>תשלום (אפשר גם אחר כך)</legend>
          <PaymentFields lines={paymentLines} onChange={(next) => { setPaymentLines(next); setError(""); }} due={total || null} outgoing />
        </fieldset>
        <label>הערה<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}

interface ReturnLine {
  id: number;
  kind: LineKind;
  itemId: string;
  description: string;
  quantity: number | "";
  unitPrice: number | "";
  noStock: boolean; // מוצר שלא היה במלאי
}

const newReturnLine = (): ReturnLine => ({ id: nextId++, kind: "Wig", itemId: "", description: "", quantity: 1, unitPrice: "", noStock: false });

function ReturnModal({ supplierId, products, wigs, onClose, onDone }: TransactionModalProps) {
  const [lines, setLines] = useState(() => [newReturnLine()]);
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const update = (id: number, patch: Partial<ReturnLine>) =>
    setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  // רק פאות שנקנו מהספק הזה ונמצאות אצלי
  const returnable = wigs.filter((w) =>
    w.location === "studio" && (typeof w.supplier === "string" ? w.supplier : w.supplier?._id) === supplierId);

  const toInput = (l: ReturnLine): ReturnLineInput => ({
    kind: l.kind,
    quantity: Number(l.quantity),
    unitPrice: Number(l.unitPrice),
    ...(l.kind === "Wig" ? { wigId: l.itemId } : l.kind === "Product" ? { productId: l.itemId, ...(l.noStock && { noStock: true }) } : { description: l.description }),
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await suppliersApi.addTransaction(supplierId, { type: "return", date, note: note || undefined, items: lines.map(toInput) });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="החזרה לספק" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          תאריך
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <fieldset className="payment-section">
          <legend>מה מחזירים</legend>
          {lines.map((l) => (
            <div className="line-item" key={l.id}>
              <label>
                סוג
                <select value={l.kind} onChange={(e) => update(l.id, { ...newReturnLine(), id: l.id, kind: e.target.value as LineKind })}>
                  {LINE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </label>
              {l.kind === "Wig" && (
                <label>
                  איזו פאה
                  <select value={l.itemId} required onChange={(e) => {
                    const cost = returnable.find((w) => w._id === e.target.value)?.cost;
                    update(l.id, { itemId: e.target.value, unitPrice: cost ?? "" });
                  }}>
                    <option value="">{returnable.length ? "בחרי" : "אין אצלך פאות שנקנו מהספק הזה"}</option>
                    {returnable
                      .filter((w) => w._id === l.itemId || !lines.some((x) => x.itemId === w._id))
                      .map((w) => <option key={w._id} value={w._id}>{wigTitle(w)}</option>)}
                  </select>
                </label>
              )}
              {l.kind === "Product" && (
                <label>
                  להוריד מהמלאי?
                  <select value={l.noStock ? "no" : "yes"} onChange={(e) => update(l.id, { noStock: e.target.value === "no", itemId: "" })}>
                    <option value="yes">כן</option>
                    <option value="no">לא, הוא לא היה במלאי</option>
                  </select>
                </label>
              )}
              {l.kind === "Product" && (
                <label>
                  איזה מוצר
                  <select value={l.itemId} required onChange={(e) => update(l.id, { itemId: e.target.value })}>
                    <option value="">בחרי</option>
                    {products.filter((p) => l.noStock || p.quantity > 0).map((p) => <option key={p._id} value={p._id}>{p.type} ({p.quantity} במלאי)</option>)}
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
                  {l.kind === "Wig" ? "כמה הספק מזכה" : "זיכוי ליחידה"}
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
          <button type="button" className="link-btn" onClick={() => setLines([...lines, newReturnLine()])}>+ עוד משהו באותה החזרה</button>
        </fieldset>
        <p className="lines-total">סה"כ זיכוי: {money(linesSum(lines))}</p>
        <label>הערה<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}

function GeneralPaymentModal({ supplierId, onClose, onDone }: { supplierId: string; onClose: () => void; onDone: () => void }) {
  const [lines, setLines] = useState(() => [newPaymentLine()]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payments = toPaymentInputs(lines, null);
      if (!payments.length) throw new Error("יש להזין תשלום");
      await suppliersApi.addTransaction(supplierId, { type: "payment", date: payments[0].date, note: note || undefined, payments });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="תשלום כללי לספק" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <p className="muted">לתשלום על חוב ישן. אם התשלום הוא על קנייה מסוימת, לחצי "הוסף תשלום" בשורה של הקנייה.</p>
        <PaymentFields lines={lines} onChange={(next) => { setLines(next); setError(""); }} due={null} outgoing />
        <label>הערה<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
