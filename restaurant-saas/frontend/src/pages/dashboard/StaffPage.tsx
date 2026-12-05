import { useCallback, useEffect, useState } from "react";
import { UserPlus, Users } from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, EmptyState, Modal, SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import type { PaginatedResponse, StaffMember, StaffRole } from "../../types";

export default function StaffPage() {
  const { activeRestaurantId, activeMembership } = useAuth();
  const { showToast } = useToast();
  const isOwner = activeMembership?.role === "OWNER";

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<StaffRole>("WAITER");
  const [password, setPassword] = useState("StaffPass123!");

  const loadStaff = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<StaffMember>>("/tenant/staff/?page_size=100");
      setStaff(res.results);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load staff.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, showToast]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/tenant/staff/", {
        method: "POST",
        body: JSON.stringify({ email, full_name: fullName, phone, role, password }),
      });
      setInviteOpen(false);
      setEmail("");
      setFullName("");
      setPhone("");
      showToast("Staff member added", "success");
      await loadStaff();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to add staff.", "error");
    }
  };

  const updateMember = async (member: StaffMember, patch: Partial<{ role: StaffRole; is_active: boolean }>) => {
    try {
      const updated = await apiRequest<StaffMember>(`/tenant/staff/${member.id}/`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setStaff((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      showToast(`Updated ${member.full_name}`, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not update member.", "error");
    }
  };

  return (
    <DashboardShell title="Staff & Roles" subtitle="Manage restaurant team members and RBAC permissions">
      <div style={{ display: "grid", gap: 18 }}>
        <div>
          <button type="button" className="btn btn-primary" onClick={() => setInviteOpen(true)}>
            <UserPlus size={16} />
            <span>Invite Staff Member</span>
          </button>
        </div>

        {loading ? (
          <SkeletonList rows={3} height={68} />
        ) : staff.length === 0 ? (
          <EmptyState
            icon={<Users size={34} />}
            title="No staff members"
            description="Invite managers, kitchen cooks, and waitstaff to collaborate."
          />
        ) : (
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="mobile-cards-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "12px 16px" }}>Name</th>
                  <th style={{ padding: "12px 16px" }}>Email</th>
                  <th style={{ padding: "12px 16px" }}>Role</th>
                  <th style={{ padding: "12px 16px" }}>Status</th>
                  <th style={{ padding: "12px 16px" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((m) => {
                  const lockedOwner = m.role === "OWNER" && !isOwner;
                  return (
                    <tr key={m.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td data-label="Name" style={{ padding: "12px 16px", fontWeight: 600 }}>{m.full_name}</td>
                      <td data-label="Email" style={{ padding: "12px 16px", color: "var(--text-secondary)" }}>{m.email}</td>
                      <td data-label="Role" style={{ padding: "12px 16px" }}>
                        <select
                          className="select"
                          style={{ width: "min(150px, 100%)" }}
                          value={m.role}
                          disabled={lockedOwner}
                          onChange={(e) => updateMember(m, { role: e.target.value as StaffRole })}
                        >
                          {isOwner && <option value="OWNER">Owner</option>}
                          <option value="MANAGER">Manager</option>
                          <option value="KITCHEN">Kitchen</option>
                          <option value="WAITER">Waiter</option>
                        </select>
                      </td>
                      <td data-label="Status" style={{ padding: "12px 16px" }}>
                        <Badge tone={m.is_active ? "success" : "danger"}>
                          {m.is_active ? "Active" : "Disabled"}
                        </Badge>
                      </td>
                      <td data-label="Actions" style={{ padding: "12px 16px" }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={lockedOwner}
                          onClick={() => updateMember(m, { is_active: !m.is_active })}
                        >
                          {m.is_active ? "Deactivate" : "Reactivate"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={inviteOpen} title="Invite Staff Member" onClose={() => setInviteOpen(false)}>
        <form onSubmit={handleInvite} style={{ display: "grid", gap: 12 }}>
          <div>
            <label className="field-label" htmlFor="st-name">Full Name</label>
            <input id="st-name" className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="st-email">Email</label>
            <input id="st-email" type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="st-phone">Phone (optional)</label>
            <input id="st-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="st-role">Role</label>
            <select id="st-role" className="select" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
              {isOwner && <option value="OWNER">Owner</option>}
              <option value="MANAGER">Manager</option>
              <option value="KITCHEN">Kitchen Staff</option>
              <option value="WAITER">Waiter</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="st-pass">Initial Password</label>
            <input id="st-pass" className="input" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" style={{ marginTop: 6 }}>Send Invite &amp; Create Access</button>
        </form>
      </Modal>
    </DashboardShell>
  );
}
