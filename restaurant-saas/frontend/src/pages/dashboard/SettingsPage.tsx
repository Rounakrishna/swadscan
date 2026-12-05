import { useCallback, useEffect, useState } from "react";
import { Save, Shield } from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { RestaurantBrandingSection } from "../../components/settings/RestaurantBrandingSection";
import { SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import type { RestaurantSettings } from "../../types";

export default function SettingsPage() {
  const { activeRestaurantId, activeMembership, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const canEdit = activeMembership?.role === "OWNER" || activeMembership?.role === "MANAGER";

  const [form, setForm] = useState<RestaurantSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const data = await apiRequest<RestaurantSettings>("/tenant/settings/");
      setForm(data);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load settings.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, showToast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const updated = await apiRequest<RestaurantSettings>("/tenant/settings/", {
        method: "PATCH",
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          cuisine_type: form.cuisine_type,
          primary_color: form.primary_color,
          currency: form.currency,
          currency_symbol: form.currency_symbol,
          tax_rate_percent: form.tax_rate_percent,
          service_charge_percent: form.service_charge_percent,
          phone: form.phone,
          email: form.email,
          address: form.address,
          whatsapp_enabled: form.whatsapp_enabled,
          whatsapp_notify_phone: form.whatsapp_notify_phone,
          accepting_orders: form.accepting_orders,
        }),
      });
      setForm(updated);
      await refreshProfile();
      showToast("Restaurant settings saved", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not save settings.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    try {
      await apiRequest("/auth/change-password/", {
        method: "POST",
        skipTenantHeader: true,
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      });
      setOldPassword("");
      setNewPassword("");
      showToast("Password updated successfully", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to update password.", "error");
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <DashboardShell title="Restaurant Settings" subtitle="Configure branding, taxes, ordering state, and WhatsApp alert recipients">
      {loading || !form ? (
        <SkeletonList rows={3} height={100} />
      ) : (
        <div style={{ display: "grid", gap: 24, maxWidth: 860 }}>
          <RestaurantBrandingSection
            settings={form}
            canEdit={canEdit}
            onUpdated={(next) => {
              setForm(next);
              refreshProfile().catch(() => {});
            }}
          />

          <form onSubmit={handleSaveSettings} className="card" style={{ padding: 22, display: "grid", gap: 14 }}>
            <h2 style={{ fontSize: "1.1rem" }}>Venue &amp; Ordering Configuration</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
              <div>
                <label className="field-label" htmlFor="set-name">Restaurant Name</label>
                <input id="set-name" className="input" disabled={!canEdit} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="field-label" htmlFor="set-cuisine">Cuisine Type</label>
                <input id="set-cuisine" className="input" disabled={!canEdit} value={form.cuisine_type} onChange={(e) => setForm({ ...form, cuisine_type: e.target.value })} />
              </div>
              <div>
                <label className="field-label" htmlFor="set-currency">Currency Code</label>
                <input id="set-currency" className="input" disabled={!canEdit} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} />
              </div>
              <div>
                <label className="field-label" htmlFor="set-sym">Currency Symbol</label>
                <input id="set-sym" className="input" disabled={!canEdit} value={form.currency_symbol} onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })} />
              </div>
              <div>
                <label className="field-label" htmlFor="set-tax">Tax Rate (%)</label>
                <input id="set-tax" type="number" step="0.01" min="0" max="100" className="input mono" disabled={!canEdit} value={form.tax_rate_percent} onChange={(e) => setForm({ ...form, tax_rate_percent: e.target.value })} />
              </div>
              <div>
                <label className="field-label" htmlFor="set-svc">Service Charge (%)</label>
                <input id="set-svc" type="number" step="0.01" min="0" max="100" className="input mono" disabled={!canEdit} value={form.service_charge_percent} onChange={(e) => setForm({ ...form, service_charge_percent: e.target.value })} />
              </div>
              <div>
                <label className="field-label" htmlFor="set-wa">WhatsApp Alert Phone (E.164)</label>
                <input id="set-wa" className="input mono" disabled={!canEdit} placeholder="+15551234567" value={form.whatsapp_notify_phone} onChange={(e) => setForm({ ...form, whatsapp_notify_phone: e.target.value })} />
              </div>
              <div>
                <label className="field-label" htmlFor="set-color">Brand Color</label>
                <input id="set-color" type="color" className="input" style={{ height: 40, padding: 4 }} disabled={!canEdit} value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} />
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="set-desc">Description</label>
              <textarea id="set-desc" className="textarea" rows={2} disabled={!canEdit} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>

            <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input type="checkbox" disabled={!canEdit} checked={form.accepting_orders} onChange={(e) => setForm({ ...form, accepting_orders: e.target.checked })} />
                <span>Accepting Customer QR Orders</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input type="checkbox" disabled={!canEdit} checked={form.whatsapp_enabled} onChange={(e) => setForm({ ...form, whatsapp_enabled: e.target.checked })} />
                <span>Enable WhatsApp Order Alerts</span>
              </label>
            </div>

            {canEdit && (
              <div>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  <Save size={16} />
                  <span>{saving ? "Saving..." : "Save Restaurant Settings"}</span>
                </button>
              </div>
            )}
          </form>

          <form onSubmit={handleChangePassword} className="card" style={{ padding: 22, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Shield size={18} style={{ color: "var(--accent)" }} />
              <h2 style={{ fontSize: "1.1rem" }}>Account Security — Change Password</h2>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
              <div>
                <label className="field-label" htmlFor="old-pw">Current Password</label>
                <input id="old-pw" type="password" required className="input" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
              </div>
              <div>
                <label className="field-label" htmlFor="new-pw">New Password</label>
                <input id="new-pw" type="password" required minLength={8} className="input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-secondary" disabled={pwSaving}>
                {pwSaving ? "Updating..." : "Update Password"}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
