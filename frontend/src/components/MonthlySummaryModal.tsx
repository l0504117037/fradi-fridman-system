import { useState } from "react";
import { MonthlySummaryEntry } from "../api/types";
import { formatMonthLabel, getCurrentMonthKey } from "../utils/date";
import { addToMethods, money, round2 } from "../utils/payments";
import MethodsTable from "./MethodsTable";
import Modal from "./Modal";

interface ColumnLabels {
  itemName?: string;
  unitPrice?: string | null;
  quantity?: string | null;
  totalPrice?: string;
  paid?: string;
  remaining?: string;
  cards?: {
    quantity?: string | null;
    paid?: string;
    remaining?: string;
    total?: string;
  };
}

interface MonthlySummaryModalProps {
  title: string;
  entries: MonthlySummaryEntry[];
  onClose: () => void;
  labels?: ColumnLabels;
}

const prevMonthKey = (month: string): string => {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

const nextMonthKey = (month: string): string => {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

export default function MonthlySummaryModal({ title, entries, onClose, labels = {} }: MonthlySummaryModalProps) {
  // בסיכומי מכירות יש גם תשלומים עתידיים; אצל ספקים ועובדות אין
  const isSales = entries.some((e) => e.upcoming !== undefined);
  const col = {
    itemName:   labels.itemName   ?? "שם מוצר",
    unitPrice:  "unitPrice"  in labels ? labels.unitPrice  : "מחיר ליחידה",
    quantity:   "quantity"   in labels ? labels.quantity   : "כמות",
    totalPrice: labels.totalPrice ?? "סהכ לתשלום",
    paid:       isSales ? "נכנס עד היום" : labels.paid ?? "שולם",
    remaining:  isSales ? "לא הוסדר" : labels.remaining ?? "לתשלום",
  };
  const [month, setMonth] = useState(getCurrentMonthKey());
  const monthEntries = entries.filter((e) => e.month === month);

  const totalQuantity = monthEntries.reduce((sum, e) => sum + e.quantity, 0);
  const totalPrice = monthEntries.reduce((sum, e) => sum + e.totalPrice, 0);
  const totalPaid = monthEntries.reduce((sum, e) => sum + e.paid, 0);
  const totalUpcoming = round2(monthEntries.reduce((sum, e) => sum + (e.upcoming ?? 0), 0));
  const methods = monthEntries.reduce((list, e) => addToMethods(list, e.methods ?? []), addToMethods([], []));
  const totalRemaining = monthEntries.reduce((sum, e) => sum + e.remaining, 0);

  return (
    <Modal title={title} onClose={onClose}>
      <div className="monthly-nav">
        <button className="nav-arrow" onClick={() => setMonth(prevMonthKey(month))}>
          ►
        </button>
        <span className="monthly-nav-label">{formatMonthLabel(month)}</span>
        <button className="nav-arrow" onClick={() => setMonth(nextMonthKey(month))}>
          ◄
        </button>
      </div>

      <div className="summary-cards">
        {labels.cards?.quantity !== null && (
          <div className="summary-card">
            <div className="label">{labels.cards?.quantity ?? "פריטים שנקנו"}</div>
            <div className="value">{totalQuantity}</div>
          </div>
        )}
        <div className="summary-card">
          <div className="label">{isSales ? "נכנס עד היום" : labels.cards?.paid ?? "שולם"}</div>
          <div className="value amount-paid">{money(round2(totalPaid))}</div>
        </div>
        {isSales && (
          <div className="summary-card">
            <div className="label">עתיד להיכנס</div>
            <div className="value amount-upcoming">{money(totalUpcoming)}</div>
          </div>
        )}
        <div className="summary-card">
          <div className="label">{isSales ? "לא הוסדר" : labels.cards?.remaining ?? "צריך להיכנס"}</div>
          <div className={`value ${totalRemaining > 0 ? "amount-remaining" : "amount-paid"}`}>
            {money(round2(totalRemaining))}
          </div>
        </div>
        <div className="summary-card">
          <div className="label">{isSales ? "נכנס החודש" : labels.cards?.total ?? "הכנסות"}</div>
          <div className="value">{money(round2(totalPrice))}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>{col.itemName}</th>
            {col.unitPrice  != null && <th>{col.unitPrice}</th>}
            {col.quantity   != null && <th>{col.quantity}</th>}
            <th>{col.totalPrice}</th>
            <th>{col.paid}</th>
            {isSales && <th>עתיד להיכנס</th>}
            <th>{col.remaining}</th>
          </tr>
        </thead>
        <tbody>
          {monthEntries.map((e) => (
            <tr key={e.itemName}>
              <td>{e.itemName}</td>
              {col.unitPrice  != null && <td>{money(e.unitPrice)}</td>}
              {col.quantity   != null && <td>{e.quantity}</td>}
              <td>{money(e.totalPrice)}</td>
              <td className="amount-paid">{money(e.paid)}</td>
              {isSales && <td className="amount-upcoming">{money(e.upcoming ?? 0)}</td>}
              <td>
                {e.remaining === 0 ? (
                  <span className="tag-paid">{isSales ? "הוסדר" : "שולם"}</span>
                ) : (
                  <span className="amount-remaining">{money(e.remaining)}</span>
                )}
              </td>
            </tr>
          ))}
          {monthEntries.length === 0 && (
            <tr>
              <td colSpan={4 + [col.unitPrice != null, col.quantity != null, isSales].filter(Boolean).length}>
                אין נתונים לחודש זה
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {isSales && methods.length > 0 && (
        <>
          <h3 className="summary-subtitle">איך שילמו על המכירות של החודש</h3>
          <MethodsTable methods={methods} upcomingLabel="עתיד להיכנס" />
        </>
      )}

      {monthEntries.length > 0 && (
        <p className="summary-footer">{monthEntries.length} פריטים</p>
      )}
    </Modal>
  );
}
