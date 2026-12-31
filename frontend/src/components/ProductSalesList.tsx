import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { productSalesApi } from "../api/productSales";
import { ProductSale } from "../api/types";
import { describeLine } from "../utils/lines";
import { describePayments, money, summarizePayments } from "../utils/payments";
import AddPaymentModal from "./AddPaymentModal";
import PaymentsTable from "./PaymentsTable";

const buyerOf = (sale: ProductSale) =>
  sale.customer ? `${sale.customer.firstname} ${sale.customer.lastname}` : sale.buyerName || "בלי כרטיס";

// המכירות שנרשמו ממסך המוצרים, ללקוחות ובלי כרטיס
export default function ProductSalesList({ onStockChange }: { onStockChange: () => void }) {
  const [sales, setSales] = useState<ProductSale[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [paying, setPaying] = useState<ProductSale | null>(null);

  const load = async () => {
    try {
      setSales(await productSalesApi.list());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  useEffect(() => { load(); }, []);

  const handleDelete = async (sale: ProductSale) => {
    if (!window.confirm("למחוק את המכירה? המוצרים יחזרו למלאי.")) return;
    setError("");
    try {
      await productSalesApi.remove(sale._id);
      await load();
      onStockChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <p className="muted">מכירות שנרשמו כאן, ללקוחות ובלי כרטיס. מכירה לפאנית מופיעה בכרטיס שלה, ומכירה מלוח השנה בכרטיס הלקוחה.</p>
      {error && <p className="error">{error}</p>}
      {!sales && !error && <p>טוען...</p>}
      {sales && (
        <table className="product-sales card-table">
          <thead>
            <tr><th>תאריך</th><th>למי</th><th>מה</th><th>סכום</th><th>איך שולם</th><th>לא הוסדר</th><th>הערה</th><th></th></tr>
          </thead>
          <tbody>
            {sales.map((s) => {
              const { unsettled } = summarizePayments(s.payments, s.totalPrice);
              return (
                <Fragment key={s._id}>
                  <tr>
                    <td data-label="תאריך">{new Date(s.date).toLocaleDateString("he-IL")}</td>
                    <td className="card-title">{s.customer ? <Link to={`/customers/${s.customer._id}`}>{buyerOf(s)}</Link> : buyerOf(s)}</td>
                    <td data-label="מה">{s.items.map((item, i) => <div key={i}>{describeLine(item)}</div>)}</td>
                    <td data-label="סכום">{money(s.totalPrice)}</td>
                    <td data-label="איך שולם">{describePayments(s.payments)}</td>
                    <td data-label="לא הוסדר" className={unsettled > 0 ? "balance-positive" : "balance-zero"}>{money(unsettled)}</td>
                    <td data-label="הערה">{s.note || "-"}</td>
                    <td className="card-wide">
                      <div className="row-actions">
                        {unsettled > 0 && <button className="link-btn" onClick={() => setPaying(s)}>הוסף תשלום</button>}
                        {s.payments.length > 0 ? (
                          <button className="link-btn" onClick={() => setOpen(open === s._id ? null : s._id)}>
                            {open === s._id ? "הסתר תשלומים" : "הצג תשלומים"}
                          </button>
                        ) : (
                          <button className="link-btn link-btn-danger" onClick={() => handleDelete(s)}>מחיקה</button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {open === s._id && (
                    <tr className="payments-row">
                      <td className="card-wide" colSpan={8}>
                        <PaymentsTable payments={s.payments} onDone={load}
                          onPatch={(index, patch) => productSalesApi.updatePayment(s._id, index, patch)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {sales.length === 0 && <tr><td className="card-wide" colSpan={8}>אין עדיין מכירות</td></tr>}
          </tbody>
        </table>
      )}
      {paying && (
        <AddPaymentModal
          name={buyerOf(paying)}
          due={summarizePayments(paying.payments, paying.totalPrice).unsettled}
          onSubmit={(payments) => productSalesApi.addPayment(paying._id, payments)}
          onClose={() => setPaying(null)}
          onDone={() => { setPaying(null); load(); }}
        />
      )}
    </>
  );
}
