import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChefHat, QrCode, ShieldCheck, Sparkles } from "lucide-react";
import { SwadScanLogo } from "../components/brand/SwadScanLogo";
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
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "#151515",
        color: "#FFFFFF",
      }}
    >
      {/* Frosted macOS Top Bar */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          background: "rgba(21, 21, 21, 0.78)",
          backdropFilter: "blur(22px) saturate(180%)",
          WebkitBackdropFilter: "blur(22px) saturate(180%)",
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
          <SwadScanLogo size="md" tone="dark" />

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ThemeToggle />
            {user ? (
              <Link
                to={user.is_platform_admin && !user.memberships.length ? "/admin-console" : "/dashboard/overview"}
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
          padding: "64px 24px 48px",
          display: "grid",
          gap: 56,
        }}
      >
        <section
          className="animate-in"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: 36,
            alignItems: "center",
          }}
        >
          <div style={{ display: "grid", gap: 20 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 13px",
                borderRadius: "var(--radius-full)",
                background: "rgba(245, 166, 35, 0.14)",
                border: "1px solid rgba(245, 166, 35, 0.3)",
                color: "#F5A623",
                fontSize: "0.8rem",
                fontWeight: 600,
                width: "fit-content",
              }}
            >
              <Sparkles size={14} />
              <span>Scan. Order. Enjoy.</span>
            </div>

            <h1 style={{ fontSize: "clamp(2.2rem, 4.4vw, 3.3rem)", lineHeight: 1.08, color: "#FFFFFF" }}>
              Your table is now digital.
            </h1>

            <p style={{ color: "#C7C7CC", fontSize: "1.06rem", maxWidth: 540, lineHeight: 1.6 }}>
              SwadScan makes restaurant ordering effortless for guests and seamless to manage for
              kitchen and floor teams—with real-time WebSocket tickets, WhatsApp alerts, and strict
              multi-tenant isolation.
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, paddingTop: 4 }}>
              <Link to="/login" className="btn btn-primary btn-lg">
                <span>Sign In to Dashboard</span>
                <ArrowRight size={17} />
              </Link>
              <a
                href="http://localhost:8000/api/docs/"
                target="_blank"
                rel="noreferrer"
                className="btn btn-lg"
                style={{
                  background: "#222222",
                  color: "#FFFFFF",
                  border: "1px solid rgba(255, 255, 255, 0.16)",
                }}
              >
                <span>OpenAPI Docs</span>
              </a>
            </div>
          </div>

          {/* Charcoal Glass QR Launcher Card */}
          <div
            style={{
              background: "#222222",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: 18,
              padding: 28,
              boxShadow: "0 24px 60px -12px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: "rgba(245, 166, 35, 0.16)",
                  color: "#F5A623",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <QrCode size={20} strokeWidth={1.8} />
              </div>
              <div>
                <h2 style={{ fontSize: "1.18rem", color: "#FFFFFF" }}>Open Customer QR Menu</h2>
                <div style={{ fontSize: "0.78rem", color: "#8E8E93" }}>Your restaurant, one scan away.</div>
              </div>
            </div>

            <p style={{ color: "#C7C7CC", fontSize: "0.88rem", marginBottom: 18 }}>
              Enter a dining table QR token to experience the zero-signup guest menu, dish add-ons,
              and live order tracker.
            </p>

            <form onSubmit={handleOpenMenu} style={{ display: "grid", gap: 12 }}>
              <div>
                <label className="field-label" htmlFor="qr-token-input" style={{ color: "#C7C7CC" }}>
                  Table QR Token
                </label>
                <input
                  id="qr-token-input"
                  className="input mono"
                  placeholder="Paste table QR token..."
                  style={{
                    background: "#151515",
                    color: "#FFFFFF",
                    borderColor: "rgba(255, 255, 255, 0.16)",
                  }}
                  value={qrToken}
                  onChange={(e) => setQrToken(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-lg" disabled={!qrToken.trim()}>
                <span>Launch Table Menu</span>
                <ArrowRight size={16} />
              </button>
            </form>
          </div>
        </section>

        {/* Three Clean Charcoal Bento Cards */}
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 18,
          }}
        >
          {[
            {
              icon: <QrCode size={20} strokeWidth={1.75} />,
              title: "Less waiting. More enjoying.",
              desc: "Warm, food-first mobile QR menus with instant dietary filters, customizable add-ons, and live table tracking.",
            },
            {
              icon: <ChefHat size={20} strokeWidth={1.75} />,
              title: "A smarter way to take orders.",
              desc: "Instant WebSocket dispatch to your live order board and high-contrast Kitchen Display with bump timers.",
            },
            {
              icon: <ShieldCheck size={20} strokeWidth={1.75} />,
              title: "Built for multi-venue scale.",
              desc: "Server-side Decimal price snapshots, idempotent checkout, RBAC roles, WhatsApp outbox, and SaaS plans.",
            },
          ].map((f) => (
            <div
              key={f.title}
              style={{
                background: "#222222",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                borderRadius: 16,
                padding: 22,
                display: "grid",
                gap: 10,
                boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.05)",
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: "rgba(245, 166, 35, 0.14)",
                  color: "#F5A623",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {f.icon}
              </div>
              <h3 style={{ fontSize: "1.02rem", color: "#FFFFFF" }}>{f.title}</h3>
              <p style={{ fontSize: "0.875rem", color: "#C7C7CC", lineHeight: 1.55 }}>{f.desc}</p>
            </div>
          ))}
        </section>
      </main>

      <footer
        style={{
          borderTop: "1px solid rgba(255, 255, 255, 0.08)",
          padding: "18px 24px",
          textAlign: "center",
          fontSize: "0.8rem",
          color: "#8E8E93",
        }}
      >
        SwadScan — powered by Better Inside
      </footer>
    </div>
  );
}
