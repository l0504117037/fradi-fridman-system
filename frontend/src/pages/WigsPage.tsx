import { FormEvent, useEffect, useState } from "react";
import { wigsApi } from "../api/wigs";
import { suppliersApi } from "../api/suppliers";
import { reportsApi } from "../api/reports";
import { MonthlySummaryReport, Supplier, Wig, WigInput } from "../api/types";
import { Link } from "react-router-dom";
import { categoryLabel } from "../utils/lines";
import Modal from "../components/Modal";
import MonthlySummaryModal from "../components/MonthlySummaryModal";

type Location = NonNullable<Wig["location"]>;

const LOCATIONS: { value: Location; label: string }[] = [
  { value: "studio", label: "אצלי" },
  { value: "hairdresser", label: "אצל פאניות" },
  { value: "sold", label: "נמכרו" },
  { value: "supplier", label: "הוחזרו לספק" },
];

export default function WigsPage() {
  const [wigs, setWigs] = useState<Wig[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // copy = פאה חדשה עם אותם פרטים
  const [editing, setEditing] = useState<{ wig: Wig | null; copy?: boolean } | null>(null);
  const [location, setLocation] = useState<Location | "all">("studio");
  const [monthlySummary, setMonthlySummary] = useState<MonthlySummaryReport | null>(null);
  const [summaryTarget, setSummaryTarget] = useState<{ type: "customer" | "hairdresser"; cat: "boutique" | "standard" } | null>(null);
  const [search, setSearch] = useState("");

  const load = async (q = search) => {
    setLoading(true);
    setError("");
    try {
      setWigs(await wigsApi.list(q ? { search: q } : undefined));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(search);
    suppliersApi.list().then(setSuppliers).catch(() => {});
  }, [search]);

  const handleDelete = async (id: string) => {
    if (!confirm("למחוק את הפאה?")) return;
    try {
      await wigsApi.remove(id);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const supplierName = (wig: Wig) => {
    if (!wig.supplier) return "-";
    if (typeof wig.supplier === "string") return suppliers.find((s) => s._id === wig.supplier)?.name ?? "-";
    return wig.supplier.name;
  };

  const countAt = (l: Location) => wigs.filter((w) => w.location === l).length;
  const shown = location === "all" ? wigs : wigs.filter((w) => w.location === location);

  const whereIs = (w: Wig) => {
    if (w.location === "hairdresser") {
      return w.holder?._id ? <Link to={`/hairdressers/${w.holder._id}`}>אצל {w.holder.name}</Link> : "אצל פאנית";
    }
    if (w.location === "sold") return "נמכרה";
    if (w.location === "supplier") return "הוחזרה לספק";
    return w.quantity > 1 ? `אצלי (${w.quantity})` : "אצלי";
  };

  const openSummary = async (type: "customer" | "hairdresser", cat: "boutique" | "standard") => {
    try {
      setMonthlySummary(await reportsApi.monthlySummary());
      setSummaryTarget({ type, cat });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="page">
      <div className="toolbar">
        <h1>פאות</h1>
        <div className="search-box">
          <input className="search-input" placeholder="חיפוש לפי שם / קוד / צבע" value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button className="search-reset" onClick={() => setSearch("")}>✕</button>}
        </div>
        <div>
          <button className="btn btn-secondary" onClick={() => openSummary("customer", "boutique")}>לקוחות - בוטיק</button>{" "}
          <button className="btn btn-secondary" onClick={() => openSummary("customer", "standard")}>לקוחות - סטנדרט</button>{" "}
          <button className="btn btn-secondary" onClick={() => openSummary("hairdresser", "boutique")}>פאניות - בוטיק</button>{" "}
          <button className="btn btn-secondary" onClick={() => openSummary("hairdresser", "standard")}>פאניות - סטנדרט</button>{" "}
          <button className="btn" onClick={() => setEditing({ wig: null })}>
            + פאה חדשה
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p>טוען...</p>}

      <div className="filter-row">
        {LOCATIONS.map((l) => (
          <button key={l.value} className={`filter-btn ${location === l.value ? "filter-btn--active" : ""}`} onClick={() => setLocation(l.value)}>
            {l.label} ({countAt(l.value)})
          </button>
        ))}
        <button className={`filter-btn ${location === "all" ? "filter-btn--active" : ""}`} onClick={() => setLocation("all")}>
          הכול ({wigs.length})
        </button>
      </div>

      <table>
        <thead>
          <tr>
            <th>קוד</th>
            <th>שם / דגם</th>
            <th>צבע</th>
            <th>מידה</th>
            <th>איפה הפאה</th>
            <th>מחיר</th>
            <th>אחריות (חודשים)</th>
            <th>קטגוריה</th>
            <th>ספק</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((w) => (
            <tr key={w._id}>
              <td style={{ whiteSpace: "nowrap" }}><bdi>{w.code || "-"}</bdi></td>
              <td>{w.name}</td>
              <td>{w.color || "-"}</td>
              <td>{w.size || "-"}</td>
              <td>{whereIs(w)}</td>
              <td>{w.price}₪</td>
              <td>{w.warrantyTime}</td>
              <td>{categoryLabel(w.category)}</td>
              <td>{supplierName(w)}</td>
              <td>
                <button className="link-btn" onClick={() => setEditing({ wig: w })}>
                  עריכה
                </button>{" "}
                <button className="link-btn" onClick={() => setEditing({ wig: w, copy: true })}>
                  עוד אחת כזו
                </button>{" "}
                <button className="link-btn" onClick={() => handleDelete(w._id)}>
                  מחיקה
                </button>
              </td>
            </tr>
          ))}
          {shown.length === 0 && !loading && (
            <tr>
              <td colSpan={10}>אין פאות להצגה</td>
            </tr>
          )}
        </tbody>
      </table>

      {editing && (
        <WigModal
          wig={editing.wig}
          copy={editing.copy}
          suppliers={suppliers}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            load();
          }}
        />
      )}

      {monthlySummary && summaryTarget && (() => {
        const catHeb = summaryTarget.cat === "boutique" ? "(בוטיק)" : "(סטנדרט)";
        const entries = summaryTarget.type === "customer"
          ? monthlySummary.customerWigs.filter(e => e.itemName.includes(catHeb))
          : monthlySummary.hairdresserWigs.filter(e => e.itemName.includes(catHeb));
        const title = `סיכום ${summaryTarget.type === "customer" ? "לקוחות" : "פאניות"} — ${summaryTarget.cat === "boutique" ? "בוטיק" : "סטנדרט"}`;
        return (
          <MonthlySummaryModal
            title={title}
            entries={entries}
            onClose={() => { setMonthlySummary(null); setSummaryTarget(null); }}
          />
        );
      })()}
    </div>
  );
}

function WigModal({
  wig,
  copy = false,
  suppliers,
  onClose,
  onDone,
}: {
  wig: Wig | null;
  copy?: boolean;
  suppliers: Supplier[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [code, setCode] = useState(copy ? "" : wig?.code ?? "");
  const [name, setName] = useState(wig?.name ?? "");
  const [color, setColor] = useState(wig?.color ?? "");
  const [size, setSize] = useState(wig?.size ?? "");
  const [price, setPrice] = useState<number | "">(wig?.price ?? "");
  const [cost, setCost] = useState<number | "">(wig?.cost ?? "");
  const [count, setCount] = useState<number | "">(1);
  const isNew = !wig || copy;
  const [warrantyTime, setWarrantyTime] = useState<number | "">(wig?.warrantyTime ?? "");
  const [supplier, setSupplier] = useState(typeof wig?.supplier === "string" ? wig.supplier : wig?.supplier?._id ?? "");
  const [category, setCategory] = useState<"boutique" | "standard">(wig?.category ?? "standard");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const data: WigInput = {
        code: code || undefined,
        name,
        color: color || undefined,
        size: size || undefined,
        price: Number(price),
        cost: cost === "" ? undefined : Number(cost),
        warrantyTime: Number(warrantyTime),
        supplier: supplier || undefined,
        category,
      };
      if (wig && !copy) {
        await wigsApi.update(wig._id, data);
      } else {
        await wigsApi.create({ ...data, count: Number(count) });
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={isNew ? "פאה חדשה" : "עריכת פאה"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          קוד {isNew && "(אם לא תכתבי, יינתן קוד זמני)"}
          <input value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        <label>
          שם / דגם
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          צבע
          <input value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
        <label>
          מידה
          <input value={size} onChange={(e) => setSize(e.target.value)} />
        </label>
        <label>
          מחיר מכירה
          <input
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value === "" ? "" : Number(e.target.value))}
            required
          />
        </label>
        <label>
          כמה עלתה לי (לא חובה)
          <input
            type="number"
            value={cost}
            onChange={(e) => setCost(e.target.value === "" ? "" : Number(e.target.value))}
          />
        </label>
        {isNew && (
          <label>
            כמה פאות כאלה להוסיף (כל אחת תקבל שורה וקוד משלה)
            <input
              type="number" min="1" max="50" step="1" inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value === "" ? "" : Number(e.target.value))}
              required
            />
          </label>
        )}
        <label>
          אחריות (חודשים)
          <input
            type="number"
            value={warrantyTime}
            onChange={(e) => setWarrantyTime(e.target.value === "" ? "" : Number(e.target.value))}
            required
          />
        </label>
        <label>
          קטגוריה
          <select value={category} onChange={(e) => setCategory(e.target.value as "boutique" | "standard")}>
            <option value="standard">סטנדרט</option>
            <option value="boutique">בוטיק</option>
          </select>
        </label>
        <label>
          ספק
          <select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">ללא</option>
            {suppliers.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>
          {saving ? "שומר..." : "שמירה"}
        </button>
      </form>
    </Modal>
  );
}
