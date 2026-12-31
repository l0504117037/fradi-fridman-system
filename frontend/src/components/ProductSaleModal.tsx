import { FormEvent, useEffect, useState } from "react";
import { customersApi } from "../api/customers";
import { hairdressersApi } from "../api/hairdressers";
import { productSalesApi } from "../api/productSales";
import { Product } from "../api/types";
import { linesSum, numberOrEmpty } from "../utils/lines";
import { linesTotal, money, newPaymentLine, todayKey, toPaymentInputs } from "../utils/payments";
import Modal from "./Modal";
import PaymentFields from "./PaymentFields";

type BuyerType = "customer" | "hairdresser" | "none";

interface SaleLine {
  id: number;
  productId: string;
  quantity: number | "";
  unitPrice: number | "";
}

let nextId = 1;
const newLine = (product?: Product): SaleLine => ({
  id: nextId++, productId: product?._id ?? "", quantity: 1, unitPrice: product?.price || "",
});

// מכירת מוצרים בלי תור: ללקוחה, לפאנית, או לקונה בלי כרטיס
export default function ProductSaleModal({ products, product, onClose, onDone }: {
  products: Product[];
  product?: Product; // המוצר שממנו פתחו את המכירה
  onClose: () => void;
  onDone: () => void;
}) {
  const [buyerType, setBuyerType] = useState<BuyerType>("customer");
  const [buyers, setBuyers] = useState<Record<"customer" | "hairdresser", { id: string; name: string }[]>>({ customer: [], hairdresser: [] });
  const [buyerId, setBuyerId] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [lines, setLines] = useState(() => [newLine(product)]);
  const [date, setDate] = useState(todayKey());
  const [paymentLines, setPaymentLines] = useState(() => [newPaymentLine()]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([customersApi.list(), hairdressersApi.list()])
      .then(([customers, hairdressers]) => {
        const sorted = (list: { id: string; name: string }[]) => list.sort((a, b) => a.name.localeCompare(b.name, "he"));
        setBuyers({
          customer: sorted(customers.map((c) => ({ id: c._id, name: `${c.firstname} ${c.lastname}` }))),
          hairdresser: sorted(hairdressers.map((h) => ({ id: h._id, name: `${h.firstName} ${h.lastName}` }))),
        });
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const total = linesSum(lines);
  const update = (id: number, patch: Partial<SaleLine>) =>
    setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payments = toPaymentInputs(paymentLines, total);
      if (buyerType === "none" && linesTotal(paymentLines) !== total) {
        throw new Error("במכירה בלי כרטיס צריך לרשום תשלום על כל הסכום");
      }
      const items = lines.map((l) => ({ productId: l.productId, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) }));
      const common = { date, payments, note: note || undefined };
      if (buyerType === "hairdresser") {
        await hairdressersApi.addSale(buyerId, { ...common, items: items.map((i) => ({ ...i, kind: "Product" as const })) });
      } else {
        await productSalesApi.create({
          ...common, items,
          ...(buyerType === "customer" ? { customer: buyerId } : { buyerName: buyerName || undefined }),
        });
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="מכירת מוצרים" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          למי מוכרים
          <select value={buyerType} onChange={(e) => { setBuyerType(e.target.value as BuyerType); setBuyerId(""); }}>
            <option value="customer">לקוחה</option>
            <option value="hairdresser">פאנית</option>
            <option value="none">בלי כרטיס</option>
          </select>
        </label>
        {buyerType === "none" ? (
          <label>שם (לא חובה)<input value={buyerName} onChange={(e) => setBuyerName(e.target.value)} /></label>
        ) : (
          <label>
            {buyerType === "customer" ? "איזו לקוחה" : "איזו פאנית"}
            <select value={buyerId} onChange={(e) => setBuyerId(e.target.value)} required>
              <option value="">בחרי</option>
              {buyers[buyerType].map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
        <label>
          תאריך
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>

        <fieldset className="payment-section">
          <legend>מה נמכר</legend>
          {lines.map((l) => (
            <div className="line-item" key={l.id}>
              <label>
                מוצר
                <select value={l.productId} required onChange={(e) =>
                  update(l.id, { productId: e.target.value, unitPrice: products.find((p) => p._id === e.target.value)?.price || "" })}>
                  <option value="">בחרי</option>
                  {products.map((p) => (
                    <option key={p._id} value={p._id} disabled={p.quantity <= 0}>
                      {p.type} {p.quantity <= 0 ? "(נגמר)" : `(${p.quantity} במלאי)`}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-row">
                <label>
                  כמות
                  <input type="number" min="1" step="1" inputMode="numeric" value={l.quantity} required
                    onChange={(e) => update(l.id, { quantity: numberOrEmpty(e.target.value) })} />
                </label>
                <label>
                  מחיר ליחידה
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
          <button type="button" className="link-btn" onClick={() => setLines([...lines, newLine()])}>+ עוד מוצר</button>
        </fieldset>
        <p className="lines-total">סה"כ: {money(total)}</p>

        <fieldset className="payment-section">
          <legend>{buyerType === "none" ? "תשלום (על כל הסכום)" : "תשלום (אפשר גם אחר כך)"}</legend>
          <PaymentFields lines={paymentLines} onChange={(next) => { setPaymentLines(next); setError(""); }} due={total || null} />
        </fieldset>
        <label>הערה<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירת המכירה"}</button>
      </form>
    </Modal>
  );
}
