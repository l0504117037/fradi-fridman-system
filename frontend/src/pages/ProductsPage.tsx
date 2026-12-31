import { FormEvent, useEffect, useState } from "react";
import { Tabs } from "antd";
import { productsApi } from "../api/products";
import { reportsApi } from "../api/reports";
import { MonthlySummaryReport, Product, ProductStat } from "../api/types";
import Modal from "../components/Modal";
import MonthlySummaryModal from "../components/MonthlySummaryModal";
import ProductSaleModal from "../components/ProductSaleModal";
import ProductSalesList from "../components/ProductSalesList";
import { formatMonthLabel, getCurrentMonthKey } from "../utils/date";
import { money, round2 } from "../utils/payments";

type Period = "month" | "year" | "all";

const sumStats = (stats: ProductStat[]) => stats.reduce(
  (s, x) => ({
    bought: s.bought + x.bought, boughtAmount: round2(s.boughtAmount + x.boughtAmount),
    sold: s.sold + x.sold, soldAmount: round2(s.soldAmount + x.soldAmount),
  }),
  { bought: 0, boughtAmount: 0, sold: 0, soldAmount: 0 }
);

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [monthlySummary, setMonthlySummary] = useState<MonthlySummaryReport | null>(null);
  const [stocking, setStocking] = useState<Product | null>(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("stock");
  const [stats, setStats] = useState<ProductStat[]>([]);
  const [period, setPeriod] = useState<Period>("month");
  const [selling, setSelling] = useState<Product | "any" | null>(null);
  const [allProducts, setAllProducts] = useState<Product[]>([]); // למכירה, בלי קשר לחיפוש
  const [salesVersion, setSalesVersion] = useState(0);
  const [detail, setDetail] = useState<Product | null>(null);

  const load = async (q = search) => {
    setLoading(true);
    setError("");
    try {
      const [list, productStats] = await Promise.all([
        productsApi.list(q ? { search: q } : undefined),
        productsApi.stats(),
      ]);
      setProducts(list);
      setStats(productStats);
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

  const openSale = async (product: Product | "any") => {
    setError("");
    try {
      setAllProducts(await productsApi.list());
      setSelling(product);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const currentMonth = getCurrentMonthKey();
  const statsOf = (id: string) => sumStats(stats.filter((s) =>
    s.product === id && (period === "all" || s.month.startsWith(period === "month" ? currentMonth : currentMonth.slice(0, 4)))));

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
            סיכום מכירות
          </button>{" "}
          <button className="btn btn-secondary" onClick={() => setEditing("new")}>
            + מוצר חדש
          </button>{" "}
          <button className="btn" onClick={() => openSale("any")}>
            + מכירה
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p>טוען...</p>}

      <Tabs activeKey={tab} onChange={setTab} items={[{ key: "stock", label: "מלאי" }, { key: "sales", label: "מכירות" }]} />
      {tab === "sales" && <ProductSalesList key={salesVersion} onStockChange={load} />}
      {tab === "stock" && <>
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

      <div className="filter-row" role="group" aria-label="כמה נקנה ונמכר, לפי תקופה">
        <span className="muted">נקנו ונמכרו:</span>
        {([["month", "החודש"], ["year", "השנה"], ["all", "הכול"]] as const).map(([value, label]) => (
          <button key={value} className={period === value ? "filter-btn filter-btn--active" : "filter-btn"} aria-pressed={period === value}
            onClick={() => setPeriod(value)}>{label}</button>
        ))}
      </div>

      <table className="card-table">
        <thead>
          <tr>
            <th>סוג</th>
            <th>מחיר</th>
            <th>נשאר במלאי</th>
            <th>נקנו מספקים</th>
            <th>נמכרו</th>
            <th>אחריות (חודשים)</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p._id}>
              <td className="card-wide"><button className="link-btn" title="פירוט לפי חודש" onClick={() => setDetail(p)}>{p.type}</button></td>
              <td data-label="מחיר">{p.price ? money(p.price) : "-"}</td>
              <td data-label="נשאר במלאי" className={p.quantity <= 0 ? "amount-remaining" : undefined}>{p.quantity <= 0 ? "נגמר" : p.quantity}</td>
              <td data-label="נקנו מספקים">{statsOf(p._id).bought}</td>
              <td data-label="נמכרו">{statsOf(p._id).sold}</td>
              <td data-label="אחריות (חודשים)">{p.warrantyTime}</td>
              <td className="card-wide">
                <button className="link-btn" disabled={p.quantity <= 0} onClick={() => openSale(p)}>
                  מכירה
                </button>{" "}
                <button className="link-btn" onClick={() => setStocking(p)}>
                  עדכון מלאי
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
              <td className="card-wide" colSpan={7}>אין עדיין מוצרים</td>
            </tr>
          )}
        </tbody>
      </table>
      </>}

      {selling && (
        <ProductSaleModal
          products={allProducts}
          product={selling === "any" ? undefined : allProducts.find((p) => p._id === selling._id)}
          onClose={() => setSelling(null)}
          onDone={() => { setSelling(null); setSalesVersion((v) => v + 1); load(); }}
        />
      )}

      {detail && <ProductStatsModal product={detail} stats={stats.filter((s) => s.product === detail._id)} onClose={() => setDetail(null)} />}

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

function ProductStatsModal({ product, stats, onClose }: { product: Product; stats: ProductStat[]; onClose: () => void }) {
  const total = sumStats(stats);
  return (
    <Modal title={`כמה נקנה ונמכר — ${product.type}`} onClose={onClose}>
      <table>
        <thead><tr><th>חודש</th><th>נקנו מספקים</th><th>סכום הקנייה</th><th>נמכרו</th><th>סכום המכירה</th></tr></thead>
        <tbody>
          {[...stats].sort((a, b) => b.month.localeCompare(a.month)).map((s) => (
            <tr key={s.month}>
              <td>{formatMonthLabel(s.month)}</td><td>{s.bought}</td><td>{money(s.boughtAmount)}</td><td>{s.sold}</td><td>{money(s.soldAmount)}</td>
            </tr>
          ))}
          {stats.length === 0 && <tr><td colSpan={5}>עוד לא נקנה ולא נמכר</td></tr>}
          {stats.length > 1 && (
            <tr className="total-row"><td>סה"כ</td><td>{total.bought}</td><td>{money(total.boughtAmount)}</td><td>{total.sold}</td><td>{money(total.soldAmount)}</td></tr>
          )}
        </tbody>
      </table>
      <p className="muted">"נקנו" הוא קניות פחות החזרות לספק. עדכון מלאי ידני לא נספר כאן.</p>
    </Modal>
  );
}

function AddStockModal({ product, onClose, onDone }: { product: Product; onClose: () => void; onDone: () => void }) {
  const [quantity, setQuantity] = useState<number | "">("");
  const [direction, setDirection] = useState<1 | -1>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await productsApi.addStock(product._id, direction * Number(quantity));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`עדכון מלאי — ${product.type}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          מה לעשות
          <select value={direction} onChange={(e) => setDirection(Number(e.target.value) as 1 | -1)}>
            <option value={1}>להוסיף למלאי</option>
            <option value={-1}>להוריד מהמלאי (השתמשתי, נשבר...)</option>
          </select>
        </label>
        <label>
          כמה יחידות
          <input
            type="number" min="1" max={direction === -1 ? product.quantity : undefined} step="1" inputMode="numeric" autoFocus required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value === "" ? "" : Number(e.target.value))}
          />
        </label>
        <p className="payment-hint">
          יש עכשיו {product.quantity}{Number(quantity) > 0 && `, ואחרי העדכון יהיו ${product.quantity + direction * Number(quantity)}`}
        </p>
        <p className="muted">זה לא נרשם כהוצאה או כמכירה. קנייה מספק רושמים בכרטיס הספק, והיא מתווספת למלאי לבד.</p>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "עדכון"}</button>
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
