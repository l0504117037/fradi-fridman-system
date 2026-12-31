import { Fragment, useEffect, useState } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { customersApi } from "../api/customers";
import { productSalesApi } from "../api/productSales";
import { CustomerHistory, HistoryItem, Product, Wig } from "../api/types";
import AddPaymentModal from "../components/AddPaymentModal";
import PaymentsTable from "../components/PaymentsTable";
import { money, todayKey } from "../utils/payments";
import { describeLine, wigTitle } from "../utils/lines";
import AppointmentActionModal from "../components/AppointmentActionModal";

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const [data, setData] = useState<CustomerHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showActionModal, setShowActionModal] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<HistoryItem | null>(null);
  const [expandedPayments, setExpandedPayments] = useState<Set<string>>(new Set());

  const highlightKind = searchParams.get("highlightKind");
  const highlightId = searchParams.get("highlightId");

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      setData(await customersApi.history(id));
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

  useEffect(() => {
    if (!data || !highlightKind || !highlightId) return;
    const el = document.getElementById(`history-${highlightKind}-${highlightId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [data, highlightKind, highlightId]);

  if (loading && !data) return <p>טוען...</p>;
  if (error) return <p className="error">{error}</p>;
  if (!data) return null;

  const { customer, history } = data;

  const togglePayments = (itemId: string) => {
    setExpandedPayments((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const handleDeleteItem = async (item: HistoryItem) => {
    if (!window.confirm("למחוק פעולה זו? היא תימחק גם מלוח השנה והמלאי יוחזר אם רלוונטי.")) return;
    try {
      if (item.kind === "purchase") {
        await customersApi.deletePurchase(customer._id, item._id);
      } else if (item.kind === "sale") {
        await productSalesApi.remove(item._id);
      } else {
        await customersApi.deleteServiceRecord(customer._id, item._id);
      }
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="page">

      <div className="toolbar">
        <h1>
          {customer.firstname} {customer.lastname}
        </h1>
        <button className="btn" onClick={() => setShowActionModal(true)}>
          + הוסף פעולה
        </button>
      </div>
      <p>
        טלפון: {customer.phone || "-"} | מייל: {customer.mail || "-"}
      </p>

      <table>
        <thead>
          <tr>
            <th>תאריך</th>
            <th>סוג</th>
            <th>פריט / שירות</th>
            <th>מחיר</th>
            <th>נכנס עד היום</th>
            <th>עתיד להיכנס</th>
            <th>לא הוסדר</th>
            <th>אחריות עד</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {history.map((item) => {
            const isHighlighted = highlightKind === item.kind && highlightId === item._id;
            const isExpanded = expandedPayments.has(item._id);
            return (
              <Fragment key={item._id}>
                <tr
                  id={`history-${item.kind}-${item._id}`}
                  className={isHighlighted ? "history-row highlighted" : "history-row"}
                >
                  <td>{new Date(item.date).toLocaleDateString("he-IL")}</td>
                  <td>{kindLabel(item)}</td>
                  <td>{item.kind === "sale" ? item.items?.map((line, i) => <div key={i}>{describeLine(line)}</div>) : itemName(item)}</td>
                  <td>{money((item.kind === "service" ? item.price : item.totalPrice) ?? 0)}</td>
                  <td>{money(item.paid)}</td>
                  <td className="amount-upcoming">{money(item.upcoming)}</td>
                  <td className={item.balance > 0 ? "balance-positive" : "balance-zero"}>{money(item.balance)}</td>
                  <td>
                    {item.kind === "sale"
                      ? item.items?.map((line, i) => <div key={i}>{line.warrantyEnd ? new Date(line.warrantyEnd).toLocaleDateString("he-IL") : "-"}</div>)
                      : item.warrantyEnd ? new Date(item.warrantyEnd).toLocaleDateString("he-IL") : "-"}
                  </td>
                  <td>
                    {item.balance > 0 && (
                      <button className="link-btn" onClick={() => setPaymentTarget(item)}>
                        הוסף תשלום
                      </button>
                    )}{" "}
                    <button className="link-btn" onClick={() => togglePayments(item._id)}>
                      {isExpanded ? "הסתר תשלומים" : "הצג תשלומים"}
                    </button>{" "}
                    <button className="link-btn link-btn-danger" onClick={() => handleDeleteItem(item)}>
                      מחיקה
                    </button>
                  </td>
                </tr>
                {isExpanded && (
                  <tr className="payments-row">
                    <td colSpan={9}>
                      <PaymentsTable
                        payments={item.payments}
                        onPatch={(index, patch) =>
                          item.kind === "purchase"
                            ? customersApi.updatePurchasePayment(customer._id, item._id, index, patch)
                            : item.kind === "sale"
                            ? productSalesApi.updatePayment(item._id, index, patch)
                            : customersApi.updateServicePayment(customer._id, item._id, index, patch)
                        }
                        onDone={load}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {history.length === 0 && (
            <tr>
              <td colSpan={9}>אין עדיין היסטוריה ללקוחה זו</td>
            </tr>
          )}
        </tbody>
      </table>

      {showActionModal && (
        <AppointmentActionModal
          fixedCustomer={customer}
          initialDate={todayKey()}
          initialTime=""
          onClose={() => setShowActionModal(false)}
          onDone={() => {
            setShowActionModal(false);
            load();
          }}
        />
      )}

      {paymentTarget && (
        <AddPaymentModal
          name={itemName(paymentTarget)}
          due={paymentTarget.balance}
          onSubmit={(payments) =>
            paymentTarget.kind === "purchase"
              ? customersApi.addPurchasePayment(customer._id, paymentTarget._id, payments)
              : paymentTarget.kind === "sale"
              ? productSalesApi.addPayment(paymentTarget._id, payments)
              : customersApi.addServicePayment(customer._id, paymentTarget._id, payments)
          }
          onClose={() => setPaymentTarget(null)}
          onDone={() => {
            setPaymentTarget(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function kindLabel(item: HistoryItem): string {
  if (item.kind === "service") return "שירות";
  if (item.kind === "sale") return "מוצרים";
  return item.itemType === "Wig" ? "פאה" : "מוצר";
}

function itemName(item: HistoryItem): string {
  if (item.kind === "purchase") {
    const it = item.item as (Product & { name?: string }) | (Wig & { type?: string }) | undefined;
    if (!it) return "-";
    return item.itemType === "Wig" ? wigTitle(it as Wig) : (it as Product).type;
  }
  if (item.kind === "sale") return item.items?.map(describeLine).join(", ") ?? "-";
  return item.service?.name ?? "-";
}
