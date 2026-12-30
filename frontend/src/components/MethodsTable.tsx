import { MethodAmount } from "../api/types";
import { methodLabel, money, PAYMENT_METHODS } from "../utils/payments";

const ORDER: string[] = [...PAYMENT_METHODS.map((m) => m.value), "none"];

// סיכום לפי אופן תשלום: כמה נכנס וכמה עוד צפוי
export default function MethodsTable({ methods, upcomingLabel = "עוד צפוי" }: { methods: MethodAmount[]; upcomingLabel?: string }) {
  const sorted = [...methods].sort((a, b) => ORDER.indexOf(a.method) - ORDER.indexOf(b.method));
  return (
    <table className="methods-table">
      <thead><tr><th>אופן תשלום</th><th>נכנס</th><th>{upcomingLabel}</th></tr></thead>
      <tbody>
        {sorted.map((m) => (
          <tr key={m.method}>
            <td>{methodLabel(m.method)}</td>
            <td className="amount-paid">{money(m.received)}</td>
            <td className="amount-upcoming">{money(m.upcoming)}</td>
          </tr>
        ))}
        {sorted.length === 0 && <tr><td colSpan={3}>אין תשלומים</td></tr>}
      </tbody>
    </table>
  );
}
