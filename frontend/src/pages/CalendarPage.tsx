import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { appointmentsApi } from "../api/appointments";
import { customersApi } from "../api/customers";
import { Appointment, Customer } from "../api/types";
import {
  ALL_HOURS,
  DAY_NAMES,
  addDays,
  formatDateDisplay,
  formatDateISO,
  formatHebrewDate,
  formatHour,
  getRegularHours,
  getWeekStart,
} from "../utils/date";
import { useAuth } from "../auth/AuthContext";
import AppointmentActionModal from "../components/AppointmentActionModal";

const NOTE_TRUNCATE_LENGTH = 18;

// "YYYY-MM-DD" כתאריך מקומי. שנה חלקית שעוד מקלידים (0002) נחשבת לא תקינה
const parseDay = (key: string | null): Date | null => {
  const date = new Date(`${key}T00:00:00`);
  return isNaN(date.getTime()) || date.getFullYear() < 2000 ? null : date;
};

// אין שבת בלוח, ולכן בתצוגת יום ממשיכים ליום הסמוך
const skipSaturday = (date: Date, by: 1 | -1): Date => (date.getDay() === 6 ? addDays(date, by) : date);

export default function CalendarPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // מתעדכן גם בטאבלט שנשאר פתוח בלילה, כדי שהלוח יעבור ליום החדש
  const [todayKey, setTodayKey] = useState(formatDateISO(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setTodayKey(formatDateISO(new Date())), 60_000);
    return () => clearInterval(timer);
  }, []);

  // התצוגה והתאריך נשמרים בכתובת, ולכן נשארים ברענון ובחזרה אחורה. week הוא הפורמט הישן
  const oldWeek = searchParams.get("week");
  const isWeek = searchParams.get("view") === "week" || Boolean(oldWeek);
  const requested = parseDay(searchParams.get("date") ?? oldWeek) ?? parseDay(todayKey)!;
  const selected = isWeek ? requested : skipSaturday(requested, 1);
  const weekStart = getWeekStart(selected);
  const weekKey = formatDateISO(weekStart);
  // כשמסתכלים על יום או שבוע אחר, הכפתור "היום" מודגש
  const today = parseDay(todayKey)!;
  const isCurrent = isWeek
    ? weekKey === formatDateISO(getWeekStart(today))
    : formatDateISO(selected) === formatDateISO(skipSaturday(today, 1));

  const show = (date: Date | null, week = isWeek) => {
    const params: Record<string, string> = {};
    if (date) params.date = formatDateISO(date);
    if (week) params.view = "week";
    setFilterDate("");
    setSearchParams(params);
  };
  const move = (by: 1 | -1) =>
    show(isWeek ? addDays(selected, by * 7) : skipSaturday(addDays(selected, by), by));

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [addModal, setAddModal] = useState<{ date: Date; time: string } | null>(null);
  const [editAppointment, setEditAppointment] = useState<Appointment | null>(null);
  const [expandedNote, setExpandedNote] = useState<string | null>(null);
  const [filterDate, setFilterDate] = useState("");
  const [filterName, setFilterName] = useState("");

  const apptMatch = (a: Appointment) =>
    !filterName ||
    `${a.customer.firstname} ${a.customer.lastname}`.includes(filterName);

  const days = isWeek ? Array.from({ length: 6 }, (_, i) => addDays(weekStart, i)) : [selected];
  const hours = isWeek ? ALL_HOURS : getRegularHours(selected.getDay());

  useEffect(() => {
    loadWeek();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey]);

  useEffect(() => {
    customersApi.list().then(setCustomers).catch(() => {});
  }, []);

  // בטלפון הלוח רחב מהמסך - גוללים אותו כך שהיום הנוכחי צמוד לעמודת השעות
  const calendarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrapper = calendarRef.current;
    const today = wrapper?.querySelector(".today-col");
    const hours = wrapper?.querySelector(".hour-col");
    if (!wrapper || !today || !hours) return;
    wrapper.scrollLeft += today.getBoundingClientRect().right - hours.getBoundingClientRect().left;
  }, [weekKey, isWeek]);

  const requestId = useRef(0);
  const loadWeek = async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const start = formatDateISO(weekStart);
      const end = formatDateISO(addDays(weekStart, 6));
      const data = await appointmentsApi.listRange(start, end);
      if (id === requestId.current) setAppointments(data); // מתעלמים מתשובה ישנה אם עברו שבוע בינתיים
    } catch (e) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  const appointmentsForDay = (date: Date) => {
    const key = formatDateISO(date);
    return appointments
      .filter((a) => a.date.slice(0, 10) === key)
      .sort((a, b) => a.time.localeCompare(b.time));
  };

  const goToCustomerHistory = (a: Appointment) => {
    navigate(`/customers/${a.customer._id}?highlightKind=${a.actionKind}&highlightId=${a.actionId}`);
  };

  const handleDeleteAppointment = async (a: Appointment) => {
    if (!window.confirm("למחוק את התור הזה? אם הלקוחה כבר שילמה, רק התור יימחק מהלוח, והקנייה והתשלומים יישארו בכרטיס שלה. אם עוד לא שילמה, הפעולה תימחק גם מהכרטיס והמלאי יוחזר.")) {
      return;
    }
    try {
      await appointmentsApi.remove(a._id);
      loadWeek();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const renderChip = (a: Appointment) => {
    const note = a.note ?? "";
    const isExpanded = expandedNote === a._id;
    const showFull = !note || note.length <= NOTE_TRUNCATE_LENGTH || isExpanded;
    return (
      <div className="appt-chip" key={a._id} onClick={() => setEditAppointment(a)} style={{ opacity: apptMatch(a) ? 1 : 0.25 }}>
        <button
          className="chip-delete"
          title="מחיקה"
          onClick={(e) => {
            e.stopPropagation();
            handleDeleteAppointment(a);
          }}
        >
          ×
        </button>
        {user?.role === "manager" && (
          <button
            className="chip-history"
            title="להיסטוריית הלקוחה"
            onClick={(e) => {
              e.stopPropagation();
              goToCustomerHistory(a);
            }}
          >
            היסטוריה
          </button>
        )}
        <div className="chip-time">{a.time}</div>
        <div className="chip-customer">
          {a.customer.firstname} {a.customer.lastname}
        </div>
        <div className="chip-action">
          {a.actionLabel} - {a.actionPrice}₪
        </div>
        {note && (
          <div
            className="chip-note"
            onClick={(e) => {
              e.stopPropagation();
              setExpandedNote(isExpanded ? null : a._id);
            }}
          >
            {showFull ? note : `${note.slice(0, NOTE_TRUNCATE_LENGTH)}...`}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="page">
      <div className="calendar-header">
        <div className="calendar-views" role="group" aria-label="תצוגת הלוח">
          <button className={isWeek ? undefined : "active"} aria-pressed={!isWeek} onClick={() => show(selected, false)}>לוח יומי</button>
          <button className={isWeek ? "active" : undefined} aria-pressed={isWeek} onClick={() => show(selected, true)}>לוח שבועי</button>
        </div>
        <button onClick={() => move(-1)}>&larr; {isWeek ? "שבוע קודם" : "יום קודם"}</button>
        <h2>
          {isWeek ? (
            <>{formatDateDisplay(weekStart)} - {formatDateDisplay(addDays(weekStart, 5))}</>
          ) : (
            <>
              יום {DAY_NAMES[selected.getDay()]}, {formatDateDisplay(selected)}
              <div className="hebrew-date">{formatHebrewDate(selected)}</div>
            </>
          )}
        </h2>
        <div className="calendar-tools">
          <div className="search-box">
            <input
              className="search-input"
              type="date"
              title="קפוץ לתאריך"
              value={filterDate}
              onChange={e => {
                const date = parseDay(e.target.value);
                if (date) show(date);
                setFilterDate(e.target.value);
              }}
              style={{ minWidth: 130 }}
            />
            {filterDate && <button className="search-reset" onClick={() => setFilterDate("")}>✕</button>}
          </div>
          <div className="search-box">
            <input
              className="search-input"
              placeholder="חיפוש לפי שם לקוחה"
              value={filterName}
              onChange={e => setFilterName(e.target.value)}
              style={{ minWidth: 130 }}
            />
            {filterName && <button className="search-reset" onClick={() => setFilterName("")}>✕</button>}
          </div>
          <button onClick={() => move(1)}>{isWeek ? "שבוע הבא" : "יום הבא"} &rarr;</button>
          <button className={isCurrent ? "today-btn" : "today-btn today-btn--away"} title={isCurrent ? undefined : "חזרה להיום"} onClick={() => show(null)}>היום</button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p>טוען...</p>}

      <div className="calendar-table-wrapper" ref={calendarRef}>
        <table className={isWeek ? "calendar-table" : "calendar-table calendar-table--day"}>
          {isWeek && <thead>
            <tr>
              <th className="hour-col"></th>
              {days.map((day, i) => (
                <th key={i} className={formatDateISO(day) === todayKey ? "today-col" : undefined}>
                  <button className="day-link" title="פתיחת היום הזה" onClick={() => show(day, false)}>
                    <div>{DAY_NAMES[day.getDay()]}</div>
                    <div>{formatDateDisplay(day)}</div>
                    <div className="hebrew-date">{formatHebrewDate(day)}</div>
                  </button>
                </th>
              ))}
            </tr>
          </thead>}
          <tbody>
            {hours.map((hour) => (
              <tr key={hour}>
                <td className="hour-col">{formatHour(hour)}</td>
                {days.map((day, i) => {
                  const regular = getRegularHours(day.getDay());
                  if (!regular.includes(hour)) {
                    return <td key={i} className="calendar-cell disabled"></td>;
                  }
                  const cellAppointments = appointmentsForDay(day).filter(
                    (a) => parseInt(a.time, 10) === hour
                  );
                  return (
                    <td key={i} className="calendar-cell">
                      {cellAppointments.map(renderChip)}
                      <button
                        className="add-chip-btn"
                        onClick={() => setAddModal({ date: day, time: formatHour(hour) })}
                      >
                        +
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <td className="hour-col extra-label">תוספות</td>
              {days.map((day, i) => {
                const regular = getRegularHours(day.getDay());
                const extras = appointmentsForDay(day).filter((a) => !regular.includes(parseInt(a.time, 10)));
                return (
                  <td key={i} className="calendar-cell extra-cell">
                    {extras.map(renderChip)}
                    <button className="add-chip-btn" onClick={() => setAddModal({ date: day, time: "" })}>
                      +
                    </button>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>

      {addModal && (
        <AppointmentActionModal
          customers={customers}
          initialDate={formatDateISO(addModal.date)}
          initialTime={addModal.time}
          onClose={() => setAddModal(null)}
          onDone={() => {
            setAddModal(null);
            loadWeek();
          }}
        />
      )}

      {editAppointment && (
        <AppointmentActionModal
          appointment={editAppointment}
          initialDate={editAppointment.date.slice(0, 10)}
          initialTime={editAppointment.time}
          onClose={() => setEditAppointment(null)}
          onDone={() => {
            setEditAppointment(null);
            loadWeek();
          }}
        />
      )}
    </div>
  );
}
