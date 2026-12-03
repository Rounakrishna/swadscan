import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { SwadScanLogo } from "../../components/brand/SwadScanLogo";
import { ThemeToggle } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError } from "../../lib/api";

export default function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSubmitting(true);
    try {
      const profile = await login(email.trim(), password);
      showToast(`Welcome back, ${profile.full_name}`, "success");
      if (profile.is_platform_admin && profile.memberships.length === 0) {
        navigate("/admin-console");
      } else {
        navigate("/dashboard/orders");
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof TypeError
          ? "Cannot connect to backend API. Ensure Daphne is running on port 8000."
          : "Unable to sign in.";
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        padding: 20,
        background: "var(--bg-page)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          maxWidth: 1120,
          width: "100%",
          margin: "0 auto",
        }}
      >
        <Link to="/">
          <SwadScanLogo size="sm" />
        </Link>
        <ThemeToggle />
      </div>

      <div style={{ flex: 1, display: "grid", placeItems: "center", padding: "24px 0" }}>
        <div
          className="card animate-in"
          style={{
            width: "100%",
            maxWidth: 430,
            padding: 30,
            borderRadius: 18,
            boxShadow: "var(--shadow-lg), var(--inner-highlight)",
          }}
        >
          <div style={{ marginBottom: 22, display: "grid", gap: 12 }}>
            <SwadScanLogo size="md" showTagline />
            <div>
              <h1 style={{ fontSize: "1.45rem", marginBottom: 4 }}>Staff &amp; Admin Sign In</h1>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem" }}>
                Sign in with your restaurant or SwadScan operator credentials.
              </p>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: "10px 12px",
                borderRadius: "var(--radius-sm)",
                background: "var(--danger-soft)",
                color: "var(--danger)",
                fontSize: "0.875rem",
                fontWeight: 500,
                marginBottom: 16,
              }}
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: "grid", gap: 14 }}>
            <div>
              <label className="field-label" htmlFor="login-email">
                Email Address
              </label>
              <div style={{ position: "relative" }}>
                <Mail
                  size={16}
                  style={{
                    position: "absolute",
                    left: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                  }}
                />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  className="input"
                  style={{ paddingLeft: 36 }}
                  placeholder="owner@restaurant.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="login-password">
                Password
              </label>
              <div style={{ position: "relative" }}>
                <Lock
                  size={16}
                  style={{
                    position: "absolute",
                    left: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                  }}
                />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  className="input"
                  style={{ paddingLeft: 36, paddingRight: 40 }}
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  style={{
                    position: "absolute",
                    right: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--text-muted)",
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting} style={{ marginTop: 4 }}>
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div
            style={{
              marginTop: 20,
              paddingTop: 14,
              borderTop: "1px solid var(--border-color)",
              textAlign: "center",
              fontSize: "0.76rem",
              color: "var(--text-muted)",
            }}
          >
            SwadScan — powered by Better Inside
          </div>
        </div>
      </div>
    </div>
  );
}
