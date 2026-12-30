import { FormEvent, useState } from "react";

const lastDayOf = (month: string): string => {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

// בחירת חודש שלם או טווח תאריכים, להוצאת קובץ שעות
export default function HoursRangeForm({ defaultMonth, submitLabel, busyLabel, onSubmit, onDone }: {
  defaultMonth: string;
  submitLabel: string;
  busyLabel: string;
  onSubmit: (from: string, to: string) => Promise<unknown>;
  onDone?: () => void;
}) {
  const [mode, setMode] = useState<"month" | "range">("month");
  const [month, setMonth] = useState(defaultMonth);
  const [from, setFrom] = useState(`${defaultMonth}-01`);
  const [to, setTo] = useState(lastDayOf(defaultMonth));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "month") await onSubmit(`${month}-01`, lastDayOf(month));
      else await onSubmit(from, to);
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label>
        אילו תאריכים
        <select value={mode} onChange={(e) => setMode(e.target.value as "month" | "range")}>
          <option value="month">חודש שלם</option>
          <option value="range">מתאריך עד תאריך</option>
        </select>
      </label>
      {mode === "month" ? (
        <label>
          חודש
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} required />
        </label>
      ) : (
        <div className="form-row">
          <label>
            מתאריך
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
          </label>
          <label>
            עד תאריך
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
          </label>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? busyLabel : submitLabel}</button>
    </form>
  );
}
