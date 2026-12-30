import { FormEvent, useState } from "react";

// העובדת רושמת לעצמה שעות עבודות יד. השעות מחכות לאישור המנהלת
export default function HandworkForm({ today, onSubmit }: {
  today: string;
  onSubmit: (input: { date: string; hours: number; note: string }) => Promise<unknown>;
}) {
  const [date, setDate] = useState(today);
  const [hours, setHours] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit({ date, hours: Number(hours), note });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={handleSubmit}>
      <div className="form-row">
        <label>
          תאריך
          <input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label>
          מספר שעות
          <input
            type="number" min="0.01" max="24" step="0.01" inputMode="decimal"
            value={hours} onChange={(e) => setHours(e.target.value)} required
          />
        </label>
      </div>
      <label>
        הערה
        <input value={note} maxLength={200} placeholder="למשל: עבודה מהבית" onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={saving}>{saving ? "שולח..." : "שליחה לאישור"}</button>
    </form>
  );
}
