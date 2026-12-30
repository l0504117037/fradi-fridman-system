import { FormEvent, useEffect, useState } from "react";
import { productsApi } from "../api/products";
import { reportsApi } from "../api/reports";
import { MonthlySummaryReport, Product } from "../api/types";
import Modal from "../components/Modal";
import MonthlySummaryModal from "../components/MonthlySummaryModal";

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [monthlySummary, setMonthlySummary] = useState<MonthlySummaryReport | null>(null);
  const [stocking, setStocking] = useState<Product | null>(null);
  const [search, setSearch] = useState("");

  const load = async (q = search) => {
    setLoading(true);
    setError("");
    try {
      setProducts(await productsApi.list(q ? { search: q } : undefined));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(search); }, [search]);

  const handleDelete = async (id: string) => {
    if (!confirm("למחוק את המוצר?")) return;
    await productsApi.remove(id);
    load();
  };

  const openSummary = async () => {
    try {
      setMonthlySummary(await reportsApi.monthlySummary());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const outOfStock = products.filter((p) => p.quantity <= 0);

  return (
    <div className="page">
      <div className="toolbar">
        <h1>מוצרים</h1>
        <div className="search-box">
          <input className="search-input" placeholder="חיפוש לפי סוג מוצר" value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button className="search-reset" onClick={() => setSearch("")}>✕</button>}
        </div>
        <div>
          <button className="btn btn-secondary" onClick={openSummary}>
            מכירות
          </button>{" "}
          <button className="btn" onClick={() => setEditing("new")}>
            + מוצר חדש
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p>טוען...</p>}

      <div className="summary-cards">
        <div className="summary-card">
          <div className="label">סוגי מוצרים</div>
          <div className="value">{products.length}</div>
        </div>
        <div className="summary-card">
          <div className="label">יחידות במלאי</div>
          <div className="value">{products.reduce((s, p) => s + p.quantity, 0)}</div>
        </div>
        <div className="summary-card">
          <div className="label">נגמרו</div>
          <div className={`value ${outOfStock.length ? "amount-remaining" : ""}`}>{outOfStock.length}</div>
          {outOfStock.length > 0 && <div className="card-note">{outOfStock.map((p) => p.type).join(", ")}</div>}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>סוג</th>
            <th>מחיר</th>
            <th>נשאר במלאי</th>
            <th>אחריות (חודשים)</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p._id}>
              <td>{p.type}</td>
              <td>{p.price}₪</td>
              <td className={p.quantity <= 0 ? "amount-remaining" : undefined}>{p.quantity <= 0 ? "נגמר" : p.quantity}</td>
              <td>{p.warrantyTime}</td>
              <td>
                <button className="link-btn" onClick={() => setStocking(p)}>
                  הוספה למלאי
                </button>{" "}
                <button className="link-btn" onClick={() => setEditing(p)}>
                  עריכה
                </button>{" "}
                <button className="link-btn" onClick={() => handleDelete(p._id)}>
                  מחיקה
                </button>
              </td>
            </tr>
          ))}
          {products.length === 0 && !loading && (
            <tr>
              <td colSpan={5}>אין עדיין מוצרים</td>
            </tr>
          )}
        </tbody>
      </table>

      {editing && (
        <ProductModal
          product={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            load();
          }}
        />
      )}

      {stocking && (
        <AddStockModal
          product={stocking}
          onClose={() => setStocking(null)}
          onDone={() => { setStocking(null); load(); }}
        />
      )}

      {monthlySummary && (
        <MonthlySummaryModal
          title="מכירות מוצרים לפי חודש"
          entries={monthlySummary.products}
          onClose={() => setMonthlySummary(null)}
        />
      )}
    </div>
  );
}

function AddStockModal({ product, onClose, onDone }: { product: Product; onClose: () => void; onDone: () => void }) {
  const [quantity, setQuantity] = useState<number | "">("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await productsApi.addStock(product._id, Number(quantity));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`הוספה למלאי — ${product.type}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          כמה יחידות נוספו
          <input
            type="number" min="1" step="1" inputMode="numeric" autoFocus required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value === "" ? "" : Number(e.target.value))}
          />
        </label>
        <p className="payment-hint">
          יש עכשיו {product.quantity}{Number(quantity) > 0 && `, ואחרי ההוספה יהיו ${product.quantity + Number(quantity)}`}
        </p>
        <p className="muted">זה לא נרשם כהוצאה. קנייה מספק רושמים בכרטיס הספק, והיא מתווספת למלאי לבד.</p>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "הוספה למלאי"}</button>
      </form>
    </Modal>
  );
}

function ProductModal({
  product,
  onClose,
  onDone,
}: {
  product: Product | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [type, setType] = useState(product?.type ?? "");
  const [price, setPrice] = useState<number | "">(product?.price ?? "");
  const [quantity, setQuantity] = useState<number | "">(product?.quantity ?? "");
  const [warrantyTime, setWarrantyTime] = useState<number | "">(product?.warrantyTime ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const data = {
        type,
        price: Number(price),
        quantity: Number(quantity),
        warrantyTime: Number(warrantyTime),
      };
      if (product) {
        await productsApi.update(product._id, data);
      } else {
        await productsApi.create(data);
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={product ? "עריכת מוצר" : "מוצר חדש"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          סוג מוצר
          <input value={type} onChange={(e) => setType(e.target.value)} required />
        </label>
        <label>
          מחיר
          <input
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value === "" ? "" : Number(e.target.value))}
            required
          />
        </label>
        <label>
          כמות במלאי
          <input
            type="number"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value === "" ? "" : Number(e.target.value))}
            required
          />
        </label>
        <label>
          אחריות (חודשים)
          <input
            type="number"
            value={warrantyTime}
            onChange={(e) => setWarrantyTime(e.target.value === "" ? "" : Number(e.target.value))}
            required
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>
          {saving ? "שומר..." : "שמירה"}
        </button>
      </form>
    </Modal>
  );
}
