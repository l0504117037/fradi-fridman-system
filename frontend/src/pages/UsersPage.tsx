import { FormEvent, useEffect, useState } from "react";
import { SystemUser, usersApi } from "../api/users";
import { Role } from "../auth/AuthContext";
import Modal from "../components/Modal";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function UsersPage() {
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  // "new" = משתמש חדש, משתמש קיים = שינוי הסיסמה שלו
  const [editing, setEditing] = useState<SystemUser | "new" | null>(null);

  const load = () => usersApi.list().then(setUsers).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);

  return (
    <div className="page">
      <div className="toolbar">
        <h1>משתמשים</h1>
        <button className="btn" onClick={() => setEditing("new")}>+ משתמש חדש</button>
      </div>
      <p>משתמש מסוג "עובדת" רואה רק את לוח השנה ואת שעון הנוכחות. "מנהלת" רואה הכול.</p>
      {error && <p className="error">{error}</p>}
      {message && <p className="amount-paid" role="status">{message}</p>}

      <table>
        <thead><tr><th>שם משתמש</th><th>מייל</th><th>סוג</th><th></th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u._id}>
              <td>{u.username}</td>
              <td>{u.email}</td>
              <td>{u.role === "manager" ? "מנהלת" : "עובדת"}</td>
              <td><button className="link-btn" onClick={() => setEditing(u)}>שינוי סיסמה</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {editing && (
        <UserModal
          user={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(text) => { setEditing(null); setMessage(text); load(); }}
        />
      )}
    </div>
  );
}

function UserModal({
  user, onClose, onSaved,
}: {
  user: SystemUser | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("employee");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== repeat) {
      setError("שתי הסיסמאות לא זהות");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (user) await usersApi.changePassword(user._id, password);
      else await usersApi.create({ username: username.trim(), email: email.trim(), password, role });
      onSaved(user ? "הסיסמה שונתה" : "המשתמש נוצר");
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  return (
    <Modal title={user ? `שינוי סיסמה – ${user.username}` : "משתמש חדש"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="form">
        {!user && (
          <>
            <label>
              שם משתמש
              <input autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} required />
            </label>
            <label>
              מייל (לאיפוס סיסמה)
              <input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label>
              סוג
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="employee">עובדת – לוח שנה ושעון נוכחות בלבד</option>
                <option value="manager">מנהלת – הכול</option>
              </select>
            </label>
          </>
        )}
        <label>
          סיסמה (לפחות 6 תווים)
          <input
            type="password" autoComplete="new-password" minLength={6}
            value={password} onChange={(e) => setPassword(e.target.value)} required
          />
        </label>
        <label>
          אותה סיסמה שוב
          <input
            type="password" autoComplete="new-password"
            value={repeat} onChange={(e) => setRepeat(e.target.value)} required
          />
        </label>
        {user && <p className="muted">אחרי השינוי המשתמש ינותק מכל המכשירים ויצטרך להתחבר מחדש.</p>}
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? "שומר..." : "שמירה"}</button>
      </form>
    </Modal>
  );
}
