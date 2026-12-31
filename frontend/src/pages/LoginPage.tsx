import { FormEvent, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { authApi } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import ForgotPasswordForm from "../components/ForgotPasswordForm";

export default function LoginPage() {
  const { token, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [forgot, setForgot] = useState(false);

  if (token) {
    const from = (location.state as { from?: string })?.from || "/";
    return <Navigate to={from} replace />;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await authApi.login(username, password);
      login(res.token, { username: res.username, role: res.role });
      navigate("/", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  if (forgot) {
    return (
      <div className="login-page">
        <ForgotPasswordForm onBack={() => { setForgot(false); setError(""); setPassword(""); }} />
      </div>
    );
  }

  return (
    <div className="login-page">
      <form className="form login-form" onSubmit={submit}>
        <h1>כניסה למערכת</h1>
        {error && <p className="error">{error}</p>}
        <label>
          שם משתמש
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            autoFocus
            required
          />
        </label>
        <label>
          סיסמא
          <input
            type={showPassword ? "text" : "password"}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <label className="show-password">
          <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
          הצגת הסיסמה
        </label>
        <button type="submit" disabled={loading}>
          {loading ? "מתחברת..." : "כניסה"}
        </button>
        <button type="button" className="link-btn" onClick={() => setForgot(true)}>שכחתי סיסמה</button>
      </form>
    </div>
  );
}
