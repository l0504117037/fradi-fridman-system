import { useEffect, useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { reportsApi } from "../api/reports";
import { PeriodSummary, YearlySummaryResponse } from "../api/types";
import MethodsTable from "../components/MethodsTable";
import { formatMonthLabel, GREGORIAN_MONTH_NAMES, SHORT_MONTH_NAMES } from "../utils/date";
import { money, round2, todayKey } from "../utils/payments";

const EMPTY: PeriodSummary = {
  incomeCommitted: 0,
  incomeReceived: 0,
  receivedFrom: { current: 0, previous: 0, advance: 0 },
  expected: 0,
  salesStatus: { received: 0, upcoming: 0, unsettled: 0 },
  methods: [],
  expenses: 0,
  expectedExpenses: 0,
  profit: 0,
  categories: [],
};

const fmtK = (n: number) => (Math.abs(n) >= 1000 ? `₪${Number((n / 1000).toFixed(1))}k` : `₪${n}`);

const hasData = (p: PeriodSummary) =>
  p.incomeCommitted > 0 || p.incomeReceived > 0 || p.expected > 0 || p.expenses > 0 || p.expectedExpenses > 0;

interface Row {
  label: string;
  amount: number;
  className?: string;
  total?: boolean;
}

function AmountTable({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <div>
      <h3 className="summary-subtitle">{title}</h3>
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={r.total ? "total-row" : undefined}>
              <td>{r.label}</td>
              <td className={r.className}>{money(r.amount)}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td>אין נתונים</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// הפירוט המלא של חודש או של שנה
function PeriodDetails({ data, kind }: { data: PeriodSummary; kind: "month" | "year" }) {
  const t = kind === "month"
    ? { made: "נכנס החודש", physical: "פיזית מהחודש", previousCard: "מחודשים קודמים", sales: "ממכירות של החודש הזה", previous: "ממכירות של חודשים קודמים", advance: "מקדמות על מכירות של חודשים הבאים",
        expected: "עוד צפוי להיכנס החודש", status: "מה קורה עם המכירות של החודש" }
    : { made: "נכנס השנה", physical: "פיזית מהשנה", previousCard: "משנים קודמות", sales: "ממכירות של השנה הזו", previous: "ממכירות של שנים קודמות", advance: "מקדמות על מכירות של שנים הבאות",
        expected: "עוד צפוי להיכנס השנה", status: "מה קורה עם המכירות של השנה" };
  const { receivedFrom, salesStatus } = data;
  const byType = (type: "income" | "expense", className: string): Row[] =>
    data.categories.filter((c) => c.type === type).map((c) => ({ label: c.label, amount: c.amount, className }));

  return (
    <>
      <div className="summary-cards">
        <div className="summary-card summary-card--made">
          <div className="label">{t.made}</div>
          <div className="value">{money(data.incomeCommitted)}</div>
        </div>
        <div className="summary-card summary-card--income">
          <div className="label">{t.physical}</div>
          <div className="value">{money(round2(receivedFrom.current + receivedFrom.advance))}</div>
          {receivedFrom.advance > 0 && <div className="card-note">כולל מקדמות {money(receivedFrom.advance)}</div>}
          {data.expected > 0 && <div className="card-note">ועוד צפוי {money(data.expected)}</div>}
        </div>
        <div className="summary-card summary-card--previous">
          <div className="label">{t.previousCard}</div>
          <div className="value">{money(receivedFrom.previous)}</div>
        </div>
        <div className="summary-card summary-card--expense">
          <div className="label">הוצאות</div>
          <div className="value">{money(data.expenses)}</div>
          {data.expectedExpenses > 0 && <div className="card-note">תשלומים עתידיים: {money(data.expectedExpenses)}</div>}
        </div>
        <div className="summary-card summary-card--profit">
          <div className="label">רווח לאחר הוצאות</div>
          <div className="value">{money(data.profit)}</div>
          <div className="card-note">פיזית + קודמות − הוצאות</div>
        </div>
      </div>

      <div className="summary-tables">
        <AmountTable title="מאיפה הגיע הכסף שנכנס" rows={[
          { label: t.sales, amount: receivedFrom.current, className: "amount-paid" },
          { label: t.previous, amount: receivedFrom.previous, className: "amount-paid" },
          ...(receivedFrom.advance > 0 ? [{ label: t.advance, amount: receivedFrom.advance, className: "amount-paid" }] : []),
          { label: 'סה"כ נכנס פיזית', amount: data.incomeReceived, total: true },
          ...(data.expected > 0 ? [{ label: t.expected, amount: data.expected, className: "amount-upcoming" }] : []),
        ]} />
        <AmountTable title={t.status} rows={[
          { label: "נכנס עד היום", amount: salesStatus.received, className: "amount-paid" },
          { label: "ייכנס בהמשך", amount: salesStatus.upcoming, className: "amount-upcoming" },
          { label: "לא הוסדר (חוב)", amount: salesStatus.unsettled, className: "amount-remaining" },
          { label: `סה"כ ${t.made}`, amount: data.incomeCommitted, total: true },
        ]} />
        <div>
          <h3 className="summary-subtitle">לפי אופן תשלום</h3>
          <MethodsTable methods={data.methods} />
        </div>
        <AmountTable title="פירוט מה שנכנס" rows={byType("income", "amount-paid")} />
        <AmountTable title="פירוט הוצאות" rows={[
          ...byType("expense", "amount-remaining"),
          { label: 'סה"כ הוצאות', amount: data.expenses, total: true },
          ...(data.expectedExpenses > 0 ? [{ label: "תשלומים עתידיים", amount: data.expectedExpenses, className: "amount-upcoming" }] : []),
        ]} />
      </div>
    </>
  );
}

export default function SummariesPage() {
  const [report, setReport] = useState<YearlySummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError("");
    reportsApi
      .yearlySummary()
      .then(setReport)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  const months = useMemo(() => {
    const byMonth = new Map(report?.months.map((m) => [m.month, m]));
    return Array.from({ length: 12 }, (_, i) => {
      const month = `${year}-${String(i + 1).padStart(2, "0")}`;
      return { ...(byMonth.get(month) ?? EMPTY), month };
    });
  }, [report, year]);

  const yearData = report?.years.find((y) => y.year === String(year)) ?? EMPTY;
  const currentMonth = (report?.today ?? todayKey()).slice(0, 7);
  const selectedData = months.find((m) => m.month === selectedMonth);

  const chartData = months.map((m, i) => ({
    name: SHORT_MONTH_NAMES[i],
    "נכנס החודש": m.incomeCommitted,
    "נכנס פיזית": m.incomeReceived,
    "עוד צפוי": m.expected,
    הוצאות: m.expenses,
  }));

  const handleYearChange = (newYear: number) => {
    setYear(newYear);
    setSelectedMonth(null);
  };

  return (
    <div className="page">
      {error && <p className="error">{error}</p>}
      {loading && <p>טוען...</p>}

      <div className="year-nav">
        <button className="nav-arrow" aria-label="שנה קודמת" onClick={() => handleYearChange(year - 1)}>►</button>
        <span className="year-nav-label">{year}</span>
        <button className="nav-arrow" aria-label="שנה הבאה" onClick={() => handleYearChange(year + 1)}>◄</button>
        <div className="year-legend">
          <span className="legend-dot legend-dot--made" /> נכנס החודש
          <span className="legend-dot legend-dot--income" /> נכנס פיזית
          <span className="legend-dot legend-dot--expected" /> עוד צפוי
          <span className="legend-dot legend-dot--expense" /> הוצאות
        </div>
      </div>

      <div className="yearly-chart">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} barGap={1} maxBarSize={14}>
            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
            <YAxis tickFormatter={fmtK} tick={{ fontSize: 11 }} width={48} />
            <Tooltip formatter={(val) => (typeof val === "number" ? money(val) : val)} />
            <Bar dataKey="נכנס החודש" fill="#8B3A5A" radius={[3, 3, 0, 0]} />
            <Bar dataKey="נכנס פיזית" stackId="in" fill="#00b894" />
            <Bar dataKey="עוד צפוי" stackId="in" fill="#a3dccb" />
            <Bar dataKey="הוצאות" fill="#e17055" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {selectedData && (
        <div className="month-detail">
          <div className="month-detail-header">
            <span className="month-detail-title">{formatMonthLabel(selectedData.month)} — פירוט</span>
            <button className="month-detail-close" onClick={() => setSelectedMonth(null)}>✕ סגור</button>
          </div>
          <PeriodDetails data={selectedData} kind="month" />
        </div>
      )}

      <p className="muted">לחיצה על חודש פותחת את הפירוט שלו</p>
      <div className="month-grid">
        {months.map((m, i) => {
          const active = hasData(m);
          return (
            <div
              key={m.month}
              className={`month-cell ${m.month === selectedMonth ? "month-cell--selected" : ""} ${active ? "" : "month-cell--empty"}`}
              onClick={() => active && setSelectedMonth((prev) => (prev === m.month ? null : m.month))}
            >
              <div className="month-cell-name">{GREGORIAN_MONTH_NAMES[i]}</div>
              {active ? (
                <>
                  {(m.incomeCommitted > 0 || m.month <= currentMonth) && (
                    <div className="month-cell-made">החודש {money(m.incomeCommitted)}</div>
                  )}
                  {m.month <= currentMonth && <div className="month-cell-income">נכנס פיזית {money(m.incomeReceived)}</div>}
                  {m.expected > 0 && <div className="month-cell-expected">צפוי להיכנס {money(m.expected)}</div>}
                  {m.expenses > 0 && <div className="month-cell-expenses">הוצאות {money(m.expenses)}</div>}
                  {m.expectedExpenses > 0 && <div className="month-cell-expected">תשלומים עתידיים {money(m.expectedExpenses)}</div>}
                </>
              ) : (
                <div className="month-cell-empty">-</div>
              )}
            </div>
          );
        })}
      </div>

      <h2>סיכום שנת {year}</h2>
      <PeriodDetails data={yearData} kind="year" />
    </div>
  );
}
