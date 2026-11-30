import { useCallback, useEffect, useState } from "react";
import { Building2, DollarSign, LogOut, Plus, ShieldCheck, ShoppingBag } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { SwadScanLogo } from "../../components/brand/SwadScanLogo";
import { Badge, Modal, SegmentedControl, SkeletonList, StatCard, ThemeToggle } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import { formatDateTime, formatMoney } from "../../lib/format";
import type {
  AuditLogEntry,
  NotificationLogEntry,
  PaginatedResponse,
  SubscriptionPlan,
} from "../../types";

interface PlatformOverview {
  total_tenants: number;
  active_tenants: number;
  active_subscriptions: number;
  estimated_mrr: string;
  total_orders: number;
  platform_gmv: string;
  notifications_sent: number;
  notifications_failed: number;
}

interface PlatformTenantRow {
  id: string;
  name: string;
  slug: string;
  cuisine_type: string;
  currency_symbol: string;
  is_active: boolean;
  accepting_orders: boolean;
  current_plan_name: string;
  current_plan_code: string;
  subscription_status: string;
  tables_count: number;
  orders_count: number;
  staff_count: number;
  created_at: string;
}

export default function SuperAdminConsolePage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"TENANTS" | "PLANS" | "NOTIFICATIONS" | "AUDIT">("TENANTS");
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [tenants, setTenants] = useState<PlatformTenantRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("OwnerPass123!");
  const [selectedPlanId, setSelectedPlanId] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, tenRes, planRes, notifRes, audRes] = await Promise.all([
        apiRequest<PlatformOverview>("/platform/overview/", { skipTenantHeader: true }),
        apiRequest<PaginatedResponse<PlatformTenantRow>>("/platform/tenants/?page_size=100", { skipTenantHeader: true }),
        apiRequest<PaginatedResponse<SubscriptionPlan>>("/platform/plans/?page_size=50", { skipTenantHeader: true }),
        apiRequest<PaginatedResponse<NotificationLogEntry>>("/platform/notifications/?page_size=50", { skipTenantHeader: true }),
        apiRequest<PaginatedResponse<AuditLogEntry>>("/platform/audit-logs/?page_size=50", { skipTenantHeader: true }),
      ]);
      setOverview(ov);
      setTenants(tenRes.results);
      setPlans(planRes.results);
      setNotifications(notifRes.results);
      setAuditLogs(audRes.results);
      if (planRes.results.length > 0 && !selectedPlanId) {
        setSelectedPlanId(planRes.results[0].id);
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load Super Admin data.", "error");
    } finally {
      setLoading(false);
    }
  }, [selectedPlanId, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleProvisionTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/platform/tenants/", {
        method: "POST",
        skipTenantHeader: true,
        body: JSON.stringify({
          name,
          slug,
          owner_email: ownerEmail,
          owner_name: ownerName,
          owner_password: ownerPassword,
          plan_id: selectedPlanId,
        }),
      });
      setCreateOpen(false);
      setName("");
      setSlug("");
      setOwnerEmail("");
      setOwnerName("");
      showToast("Restaurant tenant provisioned", "success");
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not provision tenant.", "error");
    }
  };

  const toggleTenantActive = async (row: PlatformTenantRow) => {
    try {
      await apiRequest(`/platform/tenants/${row.id}/`, {
        method: "PATCH",
        skipTenantHeader: true,
        body: JSON.stringify({ is_active: !row.is_active }),
      });
      showToast(`${row.name} ${row.is_active ? "suspended" : "activated"}`, "info");
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to update tenant.", "error");
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-page)" }}>
      <header
        className="glass-bar"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 20,
          borderBottom: "1px solid var(--border-color)",
          padding: "12px 24px",
        }}
      >
        <div
          style={{
            maxWidth: 1360,
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <SwadScanLogo size="sm" />
            <div style={{ width: 1, height: 24, background: "var(--border-color)" }} />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <ShieldCheck size={15} style={{ color: "var(--accent)" }} />
                <h1 style={{ fontSize: "1.05rem" }}>SaaS Super Admin</h1>
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{user?.email}</div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {user && user.memberships.length > 0 && (
              <Link to="/dashboard/overview" className="btn btn-secondary btn-sm">
                Restaurant View
              </Link>
            )}
            <ThemeToggle />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                await logout();
                navigate("/login");
              }}
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1360, margin: "0 auto", padding: 24, display: "grid", gap: 22 }}>
        {overview && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14 }}>
            <StatCard
              label="Restaurants"
              value={overview.total_tenants}
              sublabel={`${overview.active_tenants} active`}
              icon={<Building2 size={20} />}
            />
            <StatCard
              label="Estimated MRR"
              value={formatMoney(overview.estimated_mrr, "$")}
              sublabel={`${overview.active_subscriptions} paying/trial`}
              icon={<DollarSign size={20} />}
            />
            <StatCard
              label="Platform GMV"
              value={formatMoney(overview.platform_gmv, "$")}
              sublabel={`${overview.total_orders} total orders`}
              icon={<ShoppingBag size={20} />}
            />
            <StatCard
              label="WhatsApp Health"
              value={`${overview.notifications_sent} sent`}
              sublabel={`${overview.notifications_failed} failed`}
              icon={<ShieldCheck size={20} />}
            />
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <SegmentedControl<"TENANTS" | "PLANS" | "NOTIFICATIONS" | "AUDIT">
            value={tab}
            onChange={setTab}
            options={[
              { id: "TENANTS", label: `Tenants (${tenants.length})` },
              { id: "PLANS", label: `Subscription Plans (${plans.length})` },
              { id: "NOTIFICATIONS", label: "Platform Notifications" },
              { id: "AUDIT", label: "Platform Audit Logs" },
            ]}
          />

          {tab === "TENANTS" && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
              <Plus size={15} />
              <span>Onboard Restaurant</span>
            </button>
          )}
        </div>

        {loading ? (
          <SkeletonList rows={4} height={70} />
        ) : tab === "TENANTS" ? (
          <div className="card" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "12px 14px" }}>Restaurant</th>
                  <th style={{ padding: "12px 14px" }}>Plan</th>
                  <th style={{ padding: "12px 14px" }}>Tables / Orders / Staff</th>
                  <th style={{ padding: "12px 14px" }}>Status</th>
                  <th style={{ padding: "12px 14px" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t) => (
                  <tr key={t.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td style={{ padding: "12px 14px" }}>
                      <div style={{ fontWeight: 700 }}>{t.name}</div>
                      <div className="mono" style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>{t.slug}</div>
                    </td>
                    <td style={{ padding: "12px 14px" }}>
                      <Badge tone="accent">{t.current_plan_name}</Badge>
                      <span style={{ fontSize: "0.75rem", marginLeft: 6, color: "var(--text-muted)" }}>
                        {t.subscription_status}
                      </span>
                    </td>
                    <td className="mono" style={{ padding: "12px 14px" }}>
                      {t.tables_count} / {t.orders_count} / {t.staff_count}
                    </td>
                    <td style={{ padding: "12px 14px" }}>
                      <Badge tone={t.is_active ? "success" : "danger"}>
                        {t.is_active ? "Active" : "Suspended"}
                      </Badge>
                    </td>
                    <td style={{ padding: "12px 14px" }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => toggleTenantActive(t)}
                      >
                        {t.is_active ? "Suspend" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === "PLANS" ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 16 }}>
            {plans.map((p) => (
              <div key={p.id} className="card" style={{ padding: 18, display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{p.name}</strong>
                  <Badge tone={p.is_active ? "success" : "danger"}>{p.code}</Badge>
                </div>
                <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 700 }}>
                  {formatMoney(p.monthly_price, "$")}/mo · {formatMoney(p.yearly_price, "$")}/yr
                </div>
                <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                  Limits: {p.max_tables} tables · {p.max_menu_items} dishes · {p.max_staff} staff
                </div>
              </div>
            ))}
          </div>
        ) : tab === "NOTIFICATIONS" ? (
          <div className="card" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "10px 14px" }}>Time</th>
                  <th style={{ padding: "10px 14px" }}>Event</th>
                  <th style={{ padding: "10px 14px" }}>Recipient</th>
                  <th style={{ padding: "10px 14px" }}>Status</th>
                  <th style={{ padding: "10px 14px" }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {notifications.map((n) => (
                  <tr key={n.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td style={{ padding: "10px 14px" }}>{formatDateTime(n.created_at)}</td>
                    <td style={{ padding: "10px 14px" }}>{n.event_type}</td>
                    <td className="mono" style={{ padding: "10px 14px" }}>{n.recipient || "—"}</td>
                    <td style={{ padding: "10px 14px" }}><Badge tone={n.status === "SENT" ? "success" : "warning"}>{n.status}</Badge></td>
                    <td style={{ padding: "10px 14px", fontSize: "0.78rem" }}>{n.provider_message_id || n.error_message || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "10px 14px" }}>Time</th>
                  <th style={{ padding: "10px 14px" }}>Tenant</th>
                  <th style={{ padding: "10px 14px" }}>Action</th>
                  <th style={{ padding: "10px 14px" }}>Actor</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((a) => (
                  <tr key={a.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td style={{ padding: "10px 14px" }}>{formatDateTime(a.created_at)}</td>
                    <td style={{ padding: "10px 14px" }}>{a.restaurant_name || "Platform"}</td>
                    <td style={{ padding: "10px 14px" }}><Badge tone="info">{a.action}</Badge></td>
                    <td style={{ padding: "10px 14px" }}>{a.actor_email_snapshot || "System"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      <Modal open={createOpen} title="Onboard Restaurant Tenant" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleProvisionTenant} style={{ display: "grid", gap: 12 }}>
          <div>
            <label className="field-label" htmlFor="p-name">Restaurant Name</label>
            <input id="p-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-slug">URL Slug</label>
            <input id="p-slug" className="input mono" required placeholder="bistro-verde" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-oname">Owner Name</label>
            <input id="p-oname" className="input" required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-oemail">Owner Email</label>
            <input id="p-oemail" type="email" className="input" required value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-opass">Owner Password</label>
            <input id="p-opass" className="input" required minLength={8} value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-plan">Subscription Plan</label>
            <select id="p-plan" className="select" value={selectedPlanId} onChange={(e) => setSelectedPlanId(e.target.value)}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (${p.monthly_price}/mo)</option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-primary">Provision Restaurant</button>
        </form>
      </Modal>
    </div>
  );
}
