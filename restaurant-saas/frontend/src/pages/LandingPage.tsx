import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChefHat, QrCode, ShieldCheck, Zap } from "lucide-react";
import { ThemeToggle } from "../components/ui/Primitives";
import { useAuth } from "../contexts/AuthContext";

export default function LandingPage() {
  const { user } = useAuth();
  const [qrToken, setQrToken] = useState("");
  const navigate = useNavigate();

  const handleOpenMenu = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = qrToken.trim();
    if (!cleaned) return;
    navigate(`/m/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header
        style={{
          borderBottom: "1px solid var(--border-color)",
          background: "var(--bg-surface)",
          padding: "14px 24px",
        }}
      >
        <div
          style={{
            maxWidth: 1180,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "var(--accent)",
                color: "#fff",
                display: "grid",
                placeItems: "center",
                fontWeight: 800,
                fontFamily: "var(--font-display)",
              }}
            >
              D
            </div>
            <span style={{ fontWeight: 800, fontSize: "1.1rem", fontFamily: "var(--font-display)" }}>
              DinePulse
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ThemeToggle />
            {user ? (
              <Link
                to={user.is_platform_admin && !user.memberships.length ? "/admin-console" : "/dashboard/orders"}
                className="btn btn-primary btn-sm"
              >
                <span>Open Workspace</span>
                <ArrowRight size={15} />
              </Link>
            ) : (
              <Link to="/login" className="btn btn-primary btn-sm">
                <span>Staff Sign In</span>
                <ArrowRight size={15} />
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        style={{
          flex: 1,
          maxWidth: 1180,
          width: "100%",
          margin: "0 auto",
          padding: "56px 24px",
          display: "grid",
          gap: 48,
        }}
      >
        <section
          className="animate-in"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: 32,
            alignItems: "center",
          }}
        >
          <div style={{ display: "grid", gap: 18 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "5px 12px",
                borderRadius: "var(--radius-full)",
                background: "var(--accent-soft)",
                color: "var(--accent-text)",
                fontSize: "0.8rem",
                fontWeight: 600,
                width: "fit-content",
              }}
            >
              <Zap size={14} />
              <span>Multi-Tenant Restaurant QR Ordering SaaS</span>
            </div>

            <h1 style={{ fontSize: "clamp(2rem, 4vw, 3rem)", lineHeight: 1.12 }}>
              Scan, Customize &amp; Dispatch Kitchen Orders in Real Time.
            </h1>

            <p style={{ color: "var(--text-secondary)", fontSize: "1.05rem", maxWidth: 560 }}>
              Frictionless dine-in QR menus for guests, instant WebSocket order boards and Kitchen
              Display tickets for teams, and automated WhatsApp Cloud alerts backed by strict
              server-side tenant isolation.
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              <Link to="/login" className="btn btn-primary btn-lg">
                <span>Sign In to Dashboard</span>
                <ArrowRight size={17} />
              </Link>
              <a href="http://localhost:8000/api/docs/" target="_blank" rel="noreferrer" className="btn btn-secondary btn-lg">
                <span>OpenAPI Docs</span>
              </a>
            </div>
          </div>

          <div className="card" style={{ padding: 26, boxShadow: "var(--shadow-md)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
              <QrCode size={22} style={{ color: "var(--accent)" }} />
              <h2 style={{ fontSize: "1.2rem" }}>Open Customer QR Menu</h2>
            </div>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginBottom: 16 }}>
              Have a table QR token? Enter it below to launch the zero-signup guest ordering
              experience directly.
            </p>
            <form onSubmit={handleOpenMenu} style={{ display: "grid", gap: 12 }}>
              <div>
                <label className="field-label" htmlFor="qr-token-input">
                  Table QR Token
                </label>
                <input
                  id="qr-token-input"
                  className="input mono"
                  placeholder="Paste table QR token..."
                  value={qrToken}
                  onChange={(e) => setQrToken(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={!qrToken.trim()}>
                <span>Launch Table Menu</span>
                <ArrowRight size={16} />
              </button>
            </form>
          </div>
        </section>

        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 18,
          }}
        >
          {[
            {
              icon: <QrCode size={20} />,
              title: "Guest QR Ordering",
              desc: "Cryptographic table QR tokens, addon constraints, cart persistence, and live order tracking without login.",
            },
            {
              icon: <ChefHat size={20} />,
              title: "Live Kitchen Display",
              desc: "Instant WebSocket order dispatch, elapsed timer alerts, and role-based kitchen/waiter bump flows.",
            },
            {
              icon: <ShieldCheck size={20} />,
              title: "Strict Tenant Isolation",
              desc: "Server-side Decimal price snapshots, idempotency keys, RBAC, audit logs, and SaaS subscription quotas.",
            },
          ].map((f) => (
            <div key={f.title} className="card" style={{ padding: 20, display: "grid", gap: 8 }}>
              <div style={{ color: "var(--accent)" }}>{f.icon}</div>
              <h3 style={{ fontSize: "1.02rem" }}>{f.title}</h3>
              <p style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>{f.desc}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
