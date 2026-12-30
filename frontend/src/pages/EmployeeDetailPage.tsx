import { FormEvent, Fragment, useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { employeesApi } from "../api/employees";
import { Employee, EmployeeMonthly } from "../api/types";
import { attendanceApi } from "../api/attendance";
import Modal from "../components/Modal";
import PaymentsTable from "../components/PaymentsTable";
import PaySalaryModal from "../components/PaySalaryModal";
import ClockCodeField from "../components/ClockCodeField";
import { formatHoursAmount, getCurrentMonthKey, GREGORIAN_MONTH_NAMES } from "../utils/date";
import { round2 } from "../utils/payments";

const fmt = (n: number) => `₪${n.toLocaleString("he-IL")}`;

const formatMonth = (dateStr: string) => {
  const d = new Date(dateStr);
  return `${GREGORIAN_MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
};

export default function EmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [monthly, setMonthly] = useState<EmployeeMonthly[]>([]);
  const [paying, setPaying] = useState<EmployeeMonthly | null>(null);
  const [openPayments, setOpenPayments] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<EmployeeMonthly | null>(null);
  const [addMonth, setAddMonth] = useState<string | null>(null); // הוספת שעות לחודש קיים
  const [showMonthlyModal, setShowMonthlyModal] = useState(false);

  const load = async () => {
    if (!id) return;
    setLoading(!employee); // ברענון אחרי שמירה הדף נשאר במקום
    setError("");
    try {
      const [emp, monthlyRes] = await Promise.all([
        employeesApi.get(id),
        employeesApi.getMonthly(id),
      ]);
      setEmployee(emp);
      setMonthly([...monthlyRes.months].sort((a, b) => b.date.localeCompare(a.date)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const handleDeleteRecord = async (recId: string) => {
    if (!confirm("למחוק רשומה זו?")) return;
    try {
      await employeesApi.deleteMonthly(recId);
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  };

  const totalDue = round2(monthly.reduce((s, r) => s + r.salaryDue, 0));
  const totalPaid = round2(monthly.reduce((s, r) => s + r.salaryPaid, 0));
  const balance = round2(totalDue - totalPaid);

  if (loading) return <div className="page"><p>טוען...</p></div>;
  if (error) return <div className="page"><p className="error">{error}</p></div>;
  if (!employee) return null;

  return (
    <div className="page">


      <div className="toolbar">
        <h1>{employee.firstName} {employee.lastName}</h1>
        <button className="btn btn-secondary" onClick={() => setShowEditModal(true)}>
          עריכה
        </button>
      </div>

      <div className="summary-section">
        <p>טלפון: {employee.phone || "-"} | מייל: {employee.email || "-"} </p>
        <p>
          שכר לשעה – סטודיו: {fmt(employee.hourlyRate)} | עבודות יד: {fmt(employee.handworkRate ?? 0)} | קוד לשעון: {employee.clockCode ?? "לא הוגדר"}
        </p>
      </div>

      <div className="summary-cards" style={{ marginBottom: "1.5rem" }}>
        <div className="summary-card summary-card--expense">
          <div className="label">סה"כ לתשלום</div>
          <div className="value">{fmt(totalDue)}</div>
        </div>
        <div className="summary-card summary-card--income">
          <div className="label">סה"כ שולם</div>
          <div className="value">{fmt(totalPaid)}</div>
        </div>
        <div className="summary-card summary-card--profit">
          <div className="label">יתרה</div>
          <div className={`value ${balance > 0 ? "" : ""}`}>{fmt(balance)}</div>
        </div>
      </div>

      <div className="toolbar">
        <h2 style={{ margin: 0 }}>רשומות חודשיות</h2>
        <button
          className="btn"
          onClick={() => { setEditingRecord(null); setAddMonth(null); setShowMonthlyModal(true); }}
        >
          + רשומה חדשה
        </button>
      </div>

      <table>
        <thead>
          <tr>
            <th>חודש</th>
            <th>שעות סטודיו</th>
            <th>שעות עבודות יד</th>
            <th>שכר לתשלום</th>
            <th>שולם</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {monthly.map((r) => {
            const payments = r.payments ?? [];
            const undocumented = round2(r.salaryPaid - payments.reduce((s, p) => s + (p.returned ? 0 : p.amount), 0));
            return (
            <Fragment key={r._id}>
            <tr>
              <td>{formatMonth(r.date)}</td>
              <td>{formatHoursAmount(r.studioHours)}</td>
              <td>{formatHoursAmount(r.handworkHours)}</td>
              <td>{fmt(r.salaryDue)}</td>
              <td className={r.salaryPaid >= r.salaryDue ? "balance-zero" : "balance-positive"}>
                {fmt(r.salaryPaid)}
              </td>
              <td>
                <div className="row-actions">
                {r.salaryDue > r.salaryPaid && (
                  <button className="btn" onClick={() => setPaying(r)}>תשלום</button>
                )}
                {payments.length > 0 && (
                  <button className="link-btn" onClick={() => setOpenPayments(openPayments === r._id ? null : r._id)}>
                    {openPayments === r._id ? "סגירה" : "תשלומים"}
                  </button>
                )}
                {r.fromClock ? <button
                  className="link-btn"
                  onClick={() => { setEditingRecord(null); setAddMonth(r.date.slice(0, 7)); setShowMonthlyModal(true); }}
                >
                  הוספת שעות
                </button> : <button
                  className="link-btn"
                  onClick={() => { setEditingRecord(r); setShowMonthlyModal(true); }}
                >
                  עריכה
                </button>}
                {payments.length === 0 && <button
                  className="link-btn link-btn-danger"
                  onClick={() => handleDeleteRecord(r._id)}
                >
                  מחיקה
                </button>}
                </div>
              </td>
            </tr>
            {openPayments === r._id && (
              <tr>
                <td colSpan={6}>
                  <PaymentsTable
                    payments={payments} outgoing onDone={load}
                    onPatch={(index, patch) => attendanceApi.updatePayment(r._id, index, patch)}
                  />
                  {undocumented > 0 && <p className="muted">ועוד {fmt(undocumented)} שנרשמו בלי תאריך ואופן תשלום</p>}
                </td>
              </tr>
            )}
            </Fragment>
            );
          })}
          {monthly.length === 0 && (
            <tr><td colSpan={6}>אין עדיין רשומות</td></tr>
          )}
        </tbody>
      </table>

      {paying && (
        <PaySalaryModal
          month={paying.date.slice(0, 7)}
          summary={{
            name: `${employee.firstName} ${employee.lastName}`,
            studioHours: paying.studioHours,
            handworkHours: paying.handworkHours,
            due: paying.salaryDue,
            paid: paying.salaryPaid,
            remaining: round2(paying.salaryDue - paying.salaryPaid),
            openCount: 0,
            missingHandworkRate: paying.handworkHours > 0 && !employee.handworkRate,
            replacedHours: null,
          }}
          onPay={(payments) => attendanceApi.pay(employee._id, paying.date.slice(0, 7), payments, true)}
          onClose={() => setPaying(null)}
          onDone={() => { setPaying(null); load(); }}
        />
      )}

      {showEditModal && (
        <EditEmployeeModal
          employee={employee}
          onClose={() => setShowEditModal(false)}
          onSaved={() => { setShowEditModal(false); load(); }}
        />
      )}

      {showMonthlyModal && (
        <MonthlyRecordModal
          employeeId={employee._id}
          existing={editingRecord}
          records={monthly}
          defaultMonth={addMonth}
          onClose={() => setShowMonthlyModal(false)}
          onSaved={() => { setShowMonthlyModal(false); load(); }}
        />
      )}
    </div>
  );
}

function EditEmployeeModal({
  employee,
  onClose,
  onSaved,
}: {
  employee: Employee;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [firstName, setFirstName] = useState(employee.firstName);
  const [lastName, setLastName] = useState(employee.lastName);
  const [phone, setPhone] = useState(employee.phone ?? "");
  const [email, setEmail] = useState(employee.email ?? "");
  const [hourlyRate, setHourlyRate] = useState(String(employee.hourlyRate));
  const [handworkRate, setHandworkRate] = useState(String(employee.handworkRate ?? 0));
  const [clockCode, setClockCode] = useState(employee.clockCode ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await employeesApi.update(employee._id, {
        firstName, lastName, phone, email, hourlyRate: Number(hourlyRate),
        handworkRate: Number(handworkRate), clockCode,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="עריכת פרטי עובדת" onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <div className="form-row">
          <label>שם פרטי<input value={firstName} onChange={(e) => setFirstName(e.target.value)} required /></label>
          <label>שם משפחה<input value={lastName} onChange={(e) => setLastName(e.target.value)} required /></label>
        </div>
        <label>טלפון<input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label>מייל<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>
          שכר לשעה – סטודיו (₪)
          <input type="number" min="0" step="0.01" value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} required />
        </label>
        <label>
          שכר לשעה – עבודות יד (₪)
          <input type="number" min="0" step="0.01" value={handworkRate} onChange={(e) => setHandworkRate(e.target.value)} required />
        </label>
        <ClockCodeField value={clockCode} onChange={setClockCode} />
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}

function MonthlyRecordModal({
  employeeId,
  existing,
  records,
  defaultMonth,
  onClose,
  onSaved,
}: {
  employeeId: string;
  existing: EmployeeMonthly | null;
  records: EmployeeMonthly[];
  defaultMonth: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initMonth = existing
    ? existing.date.slice(0, 7)
    : defaultMonth ?? getCurrentMonthKey();

  // כשיש תשלומים רשומים, מתקנים אותם ברשימת התשלומים
  const hasPayments = !!existing?.payments?.length;
  const [month, setMonth] = useState(initMonth);
  const [studioHours, setStudioHours] = useState(existing ? String(existing.studioHours) : "0");
  const [handworkHours, setHandworkHours] = useState(existing ? String(existing.handworkHours) : "0");
  const [salaryPaid, setSalaryPaid] = useState(existing ? String(existing.salaryPaid) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // לחודש שכבר יש לו רשומה, השעות מתווספות אליה
  const addTo = existing ? undefined : records.find((r) => r.date.slice(0, 7) === month);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const date = `${month}-01`;
    try {
      if (existing) {
        await employeesApi.updateMonthly({
          employeeId,
          date,
          studioHours: Number(studioHours),
          handworkHours: Number(handworkHours),
          salaryPaid: hasPayments ? undefined : Number(salaryPaid),
        });
      } else if (addTo) {
        await attendanceApi.addToMonth(employeeId, month, Number(studioHours), Number(handworkHours));
      } else {
        await employeesApi.createMonthly({
          employee: employeeId,
          date,
          studioHours: Number(studioHours),
          handworkHours: Number(handworkHours),
          salaryPaid: Number(salaryPaid),
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={existing ? "עריכת רשומה חודשית" : addTo ? "הוספת שעות לחודש קיים" : "רשומה חודשית חדשה"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        <label>
          חודש
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            required
            disabled={!!existing}
          />
        </label>
        {addTo && (
          <p className="payment-hint">
            לחודש הזה כבר רשומות {formatHoursAmount(addTo.studioHours)} שעות סטודיו ו-{formatHoursAmount(addTo.handworkHours)} שעות
            עבודות יד. כותבים רק את השעות שרוצים <strong>להוסיף</strong>. לתשלום לוחצים אחר כך על "תשלום".
          </p>
        )}
        <label>
          שעות סטודיו
          <input
            type="number"
            min="0"
            step="0.01"
            value={studioHours}
            onChange={(e) => setStudioHours(e.target.value)}
            required
          />
        </label>
        <label>
          שעות עבודות יד
          <input
            type="number"
            min="0"
            step="0.01"
            value={handworkHours}
            onChange={(e) => setHandworkHours(e.target.value)}
            required
          />
        </label>
        {!hasPayments && !addTo && <label>
          שכר ששולם (₪)
          <input
            type="number"
            min="0"
            step="0.01"
            value={salaryPaid}
            onChange={(e) => setSalaryPaid(e.target.value)}
            required
          />
        </label>}
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
