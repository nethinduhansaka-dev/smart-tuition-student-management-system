import { login } from "../data/session";
import ThemeToggle from "../components/ThemeToggle";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { roleInfo } from "../data/navigation";
import { Badge, Button, Field, Icon, Logo, Notice } from "../components/ui";

export function Portal() {
  return (
    <main className="portal-frame">
      <ThemeToggle className="public-theme-toggle" />
      <div className="portal-inner">
        <header className="portal-heading">
          <Logo subtitle />
          <p>Ziyora Institute, Akuressa — Student Management Prototype</p>
          <Badge>Academic Year 2025 / 2026</Badge>
        </header>
        <p className="portal-prompt">Select Your Portal</p>
        <div className="portal-cards">
          {Object.entries(roleInfo).map(([role, info], i) => (
            <Link
              to={`/${role}/login`}
              key={role}
              className={`portal-card ${i === 0 ? "featured" : ""}`}
            >
              <div className="flex items-center justify-between">
                <span className="portal-icon">
                  <Icon
                    name={["graduation", "clipboard", "sun"][i]}
                    size={24}
                  />
                </span>
                <span className="portal-arrow">
                  <Icon name="arrow" />
                </span>
              </div>
              <h1>{info.label} Portal</h1>
              <p>{info.description}</p>
              <Badge>{[14, 11, 19][i]} pages</Badge>
            </Link>
          ))}
        </div>
        <section className="portal-features">
          <h2>System Features</h2>
          <div>
            {[
              "User Authentication",
              "Class Management",
              "Fee Collection",
              "Payment Verification",
              "Attendance Tracking",
              "Marks & Grading",
              "Class Ranking",
              "Academic Analytics",
              "Announcement Board",
              "Report Generation",
              "Financial Dashboard",
              "System Monitoring",
            ].map((feature) => (
              <span key={feature}>
                <Icon name="circlecheck" size={17} />
                {feature}
              </span>
            ))}
          </div>
        </section>
        <footer>
          STSMS Prototype v2.0 — Ziyora Institute, Akuressa — 2026
        </footer>
      </div>
    </main>
  );
}
export function Auth({ recovery = false, status }) {
  const { role = "student" } = useParams();
  const info = roleInfo[role] || roleInfo.student;
  const navigate = useNavigate();
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const user = await login(values);
      navigate(`/${user.role}/dashboard`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const title = status
    ? status === "expired"
      ? "You’ve been signed out"
      : "You don’t have permission"
    : recovery
      ? "Account Recovery"
      : `${info.label} Login`;
  return (
    <main className="auth-page">
      <ThemeToggle className="public-theme-toggle" />
      <div className="auth-mobile-brand">
        <Link to="/">
          <Logo subtitle />
        </Link>
      </div>
      <div className="auth-frame">
        <aside className="auth-panel">
          <Link to="/">
            <Logo subtitle />
          </Link>
          <div>
            <h2>{info.label} Portal</h2>
            <p>{info.description}</p>
          </div>
          <small>Ziyora Institute</small>
        </aside>
        <section className="auth-form-panel">
          <Badge>{info.label} Portal</Badge>
          <h1>{title}</h1>
          <Notice kind="error">{error}</Notice>
          {status ? (
            <Button to="/">Back to Portal Select</Button>
          ) : recovery ? (
            <>
              <p className="auth-description">
                Contact your institute administrator for account assistance.
                Email recovery is not enabled.
              </p>
              <Link to={`/${role}/login`}>Back to Login</Link>
            </>
          ) : (
            <>
              <p className="auth-description">
                Sign in with your registered username and password.
              </p>
              <form onSubmit={submit}>
                <Field
                  name="username"
                  label="Username"
                  autoComplete="username"
                  required
                />
                <div className="password-label">
                  <span>Password</span>
                  <Link to={`/${role}/forgot-password`}>Forgot password?</Link>
                </div>
                <div className="password-input">
                  <Icon name="lock" />
                  <input
                    name="password"
                    aria-label="Password"
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    maxLength={128}
                  />
                  <button
                    type="button"
                    aria-label={show ? "Hide password" : "Show password"}
                    onClick={() => setShow(!show)}
                  >
                    <Icon name={show ? "eyeoff" : "eye"} />
                  </button>
                </div>
                <Button
                  type="submit"
                  icon="login"
                  className="auth-submit"
                  disabled={busy}
                >
                  {busy ? "Signing in…" : "Login"}
                </Button>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
