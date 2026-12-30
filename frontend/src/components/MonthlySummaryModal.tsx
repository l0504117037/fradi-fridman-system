import { useState } from "react";
import { MonthlySummaryEntry } from "../api/types";
import { formatMonthLabel, getCurrentMonthKey } from "../utils/date";
import { addToMethods, money, round2 } from "../utils/payments";
import MethodsTable from "./MethodsTable";
import Modal from "./Modal";

// null = בלי העמודה הזו
interface SummaryLabels {
  itemName?: string;
  unitPrice?: string | null;
  quantity?: string | null;
  total?: string;
  current?: string;
  previous?: string;
  unsettled?: string | null;
}

interface MonthlySummaryModalProps {
  title: string;
  entries: MonthlySummaryEntry[];
  onClose: () => void;
  kind?: "income" | "expense";
  labels?: SummaryLabels;
}

const prevMonthKey = (month: string): string => {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

const nextMonthKey = (month: string): string => {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

export default function MonthlySummaryModal({ title, entries, onClose, kind = "income", labels = {} }: MonthlySummaryModalProps) {
  const isIncome = kind === "income";
  const col = {
    itemName: "שם",
    unitPrice: "מחיר ליחידה" as string | null,
    quantity: "כמות" as string | null,
    total: "נכנס החודש",
    current: "פיזית מהחודש",
    previous: "מחודשים קודמים",
    unsettled: "לא הוסדר" as string | null,
    ...labels,
  };
  const [month, setMonth] = useState(getCurrentMonthKey());
  const monthEntries = entries.filter((e) => e.month === month);

  const sum = (field: "quantity" | "totalPrice" | "received" | "previous" | "advance" | "upcoming" | "unsettled") =>
    round2(monthEntries.reduce((s, e) => s + e[field], 0));
  // מה שעבר בחודש, חוץ ממה ששייך לחודשים קודמים
  const current = round2(sum("received") - sum("previous"));
  const methods = monthEntries.reduce((list, e) => addToMethods(list, e.methods), addToMethods([], []));
  const moneyClass = isIncome ? "amount-paid" : "amount-remaining";

  return (
    <Modal title={title} onClose={onClose} width={1000}>
      <div className="monthly-nav">
        <button className="nav-arrow" aria-label="חודש קודם" onClick={() => setMonth(prevMonthKey(month))}>
          ►
        </button>
        <span className="monthly-nav-label">{formatMonthLabel(month)}</span>
        <button className="nav-arrow" aria-label="חודש הבא" onClick={() => setMonth(nextMonthKey(month))}>
          ◄
        </button>
      </div>

      <div className="summary-cards">
        <div className="summary-card summary-card--made">
          <div className="label">{col.total}</div>
          <div className="value">{money(sum("totalPrice"))}</div>
        </div>
        <div className={`summary-card summary-card--${kind}`}>
          <div className="label">{col.current}</div>
          <div className="value">{money(current)}</div>
          {sum("advance") > 0 && <div className="card-note">כולל מקדמות {money(sum("advance"))}</div>}
        </div>
        <div className="summary-card summary-card--previous">
          <div className="label">{col.previous}</div>
          <div className="value">{money(sum("previous"))}</div>
        </div>
        <div className="summary-card">
          <div className="label">תשלומים עתידיים</div>
          <div className="value amount-upcoming">{money(sum("upcoming"))}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>{col.itemName}</th>
            {col.unitPrice !== null && <th>{col.unitPrice}</th>}
            {col.quantity !== null && <th>{col.quantity}</th>}
            <th>{col.total}</th>
            <th>{col.current}</th>
            <th>{col.previous}</th>
            <th>תשלומים עתידיים</th>
            {col.unsettled !== null && <th>{col.unsettled}</th>}
          </tr>
        </thead>
        <tbody>
          {monthEntries.map((e) => (
            <tr key={e.itemName}>
              <td>{e.itemName}</td>
              {col.unitPrice !== null && <td>{money(e.unitPrice)}</td>}
              {col.quantity !== null && <td>{e.quantity}</td>}
              <td>{money(e.totalPrice)}</td>
              <td className={moneyClass}>{money(round2(e.received - e.previous))}</td>
              <td className={moneyClass}>{money(e.previous)}</td>
              <td className="amount-upcoming">{money(e.upcoming)}</td>
              {col.unsettled !== null && (
                <td>
                  {e.unsettled !== 0 ? (
                    <span className="amount-remaining">{money(e.unsettled)}</span>
                  ) : e.totalPrice > 0 ? (
                    <span className="tag-paid">הוסדר</span>
                  ) : "-"}
                </td>
              )}
            </tr>
          ))}
          {monthEntries.length > 1 && (
            <tr className="total-row">
              <td>סה"כ</td>
              {col.unitPrice !== null && <td></td>}
              {col.quantity !== null && <td>{sum("quantity")}</td>}
              <td>{money(sum("totalPrice"))}</td>
              <td>{money(current)}</td>
              <td>{money(sum("previous"))}</td>
              <td>{money(sum("upcoming"))}</td>
              {col.unsettled !== null && <td>{money(sum("unsettled"))}</td>}
            </tr>
          )}
          {monthEntries.length === 0 && (
            <tr>
              <td colSpan={5 + [col.unitPrice, col.quantity, col.unsettled].filter((c) => c !== null).length}>
                אין נתונים לחודש זה
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {isIncome && methods.length > 0 && (
        <>
          <h3 className="summary-subtitle">לפי אופן תשלום</h3>
          <MethodsTable methods={methods} upcomingLabel="תשלומים עתידיים" />
        </>
      )}
    </Modal>
  );
}
