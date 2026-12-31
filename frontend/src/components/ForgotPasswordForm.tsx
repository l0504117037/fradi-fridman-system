import { FormEvent, useState } from "react";
import { authApi } from "../api/auth";
import { useAuth } from "../auth/AuthContext";

// איפוס סיסמה: קודם שולחים קוד למייל, ואז מחליפים איתו את הסיסמה ונכנסים למערכת
export default function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (!sent) {
        await authApi.forgotPassword(email);
        setSent(true);
        return;
      }
      const { username } = await authApi.resetPassword(email, code, password);
      setChanged(true); // הקוד כבר נוצל, גם אם הכניסה עצמה תיכשל
      const res = await authApi.login(username, password);
      login(res.token, { username: res.username, role: res.role });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  if (changed) {
    return (
      <div className="form login-form">
        <h1>הסיסמה הוחלפה</h1>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" disabled={loading} onClick={onBack}>{loading ? "מתחברת..." : "חזרה לכניסה"}</button>
      </div>
    );
  }

  return (
    <form className="form login-form" onSubmit={submit}>
      <h1>שכחתי סיסמה</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {!sent ? (
        <>
          <p className="muted">כותבים את המייל שרשום במערכת, ונשלח אליו קוד.</p>
          <label>
            מייל
            <input
              key="email" type="email" dir="ltr" autoComplete="email" autoFocus required
              value={email} onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        </>
      ) : (
        <>
          <p className="muted">אם המייל רשום במערכת, נשלח אליו קוד שתקף ל-15 דקות. כדאי לבדוק גם בספאם.</p>
          <label>
            הקוד מהמייל
            <input
              key="code" inputMode="numeric" dir="ltr" autoComplete="one-time-code" autoFocus required
              value={code} onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <label>
            סיסמה חדשה (לפחות 6 תווים)
            <input
              type={showPassword ? "text" : "password"} autoComplete="new-password" autoCapitalize="none"
              autoCorrect="off" minLength={6} required
              value={password} onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className="show-password">
            <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
            הצגת הסיסמה
          </label>
        </>
      )}
      <button type="submit" disabled={loading}>
        {loading ? "רגע..." : sent ? "החלפת הסיסמה וכניסה" : "שליחת קוד למייל"}
      </button>
      {sent && (
        <button type="button" className="link-btn" disabled={loading} onClick={() => { setSent(false); setCode(""); setError(""); }}>
          לא הגיע? שליחת קוד חדש
        </button>
      )}
      <button type="button" className="link-btn" disabled={loading} onClick={onBack}>חזרה לכניסה</button>
    </form>
  );
}
