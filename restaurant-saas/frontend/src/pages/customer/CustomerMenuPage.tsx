import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Flame,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { SwadScanIcon } from "../../components/brand/SwadScanLogo";
import {
  Badge,
  Modal,
  OrderStatusBadge,
  SegmentedControl,
  SkeletonList,
  ThemeToggle,
} from "../../components/ui/Primitives";
import { useCart } from "../../contexts/CartContext";
import { useToast } from "../../contexts/ToastContext";
import { useOrderSocket } from "../../hooks/useOrderSocket";
import { ApiError, apiRequest, generateIdempotencyKey, resolveMediaUrl } from "../../lib/api";
import { formatDateTime, formatMoney } from "../../lib/format";
import type { AddonGroup, AddonOption, MenuItem, Order, OrderStatus, PublicMenuResponse } from "../../types";

const TRACKER_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: "PENDING", label: "Placed" },
  { status: "CONFIRMED", label: "Confirmed" },
  { status: "PREPARING", label: "Cooking" },
  { status: "READY", label: "Ready" },
  { status: "SERVED", label: "Served" },
];

export default function CustomerMenuPage() {
  const { qrToken = "" } = useParams<{ qrToken: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeOrderToken = searchParams.get("order") || "";

  const { lines, totalItems, estimatedSubtotal, setQrScope, addLine, updateQuantity, removeLine, clearCart } =
    useCart();
  const { showToast } = useToast();

  const [menuData, setMenuData] = useState<PublicMenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [dietFilter, setDietFilter] = useState<"ALL" | "VEG" | "VEGAN" | "GF" | "SPICY">("ALL");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");

  const [activeDish, setActiveDish] = useState<MenuItem | null>(null);
  const [selectedOptionIds, setSelectedOptionIds] = useState<Record<string, string[]>>({});
  const [dishQty, setDishQty] = useState(1);
  const [dishNotes, setDishNotes] = useState("");

  const [cartOpen, setCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderInstructions, setOrderInstructions] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey());
  const [placingOrder, setPlacingOrder] = useState(false);

  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [coverError, setCoverError] = useState(false);

  useEffect(() => {
    setLogoError(false);
    setCoverError(false);
  }, [menuData?.restaurant.logo_url, menuData?.restaurant.cover_image_url]);

  useEffect(() => {
    if (qrToken) setQrScope(qrToken);
  }, [qrToken, setQrScope]);

  const fetchMenu = useCallback(async () => {
    if (!qrToken) return;
    setLoading(true);
    setLoadError("");
    try {
      const data = await apiRequest<PublicMenuResponse>(`/public/menu/${encodeURIComponent(qrToken)}/`, {
        skipAuth: true,
        skipTenantHeader: true,
      });
      setMenuData(data);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Failed to load menu.");
    } finally {
      setLoading(false);
    }
  }, [qrToken]);

  useEffect(() => {
    fetchMenu();
  }, [fetchMenu]);

  const fetchTrackedOrder = useCallback(async (token: string) => {
    if (!token) return;
    setTrackingLoading(true);
    try {
      const data = await apiRequest<Order>(`/public/orders/${encodeURIComponent(token)}/`, {
        skipAuth: true,
        skipTenantHeader: true,
      });
      setTrackedOrder(data);
    } catch {
      // Keep previous state on transient network error
    } finally {
      setTrackingLoading(false);
    }
  }, []);

  useOrderSocket({
    path: activeOrderToken ? `/public/orders/${encodeURIComponent(activeOrderToken)}/` : null,
    requireAuth: false,
    onOrderEvent: (_event, incoming) => {
      setTrackedOrder(incoming);
    },
  });

  useEffect(() => {
    if (!activeOrderToken) {
      setTrackedOrder(null);
      return;
    }
    fetchTrackedOrder(activeOrderToken);
    const timer = setInterval(() => fetchTrackedOrder(activeOrderToken), 15000);
    return () => clearInterval(timer);
  }, [activeOrderToken, fetchTrackedOrder]);

  const openDishModal = (dish: MenuItem) => {
    const initial: Record<string, string[]> = {};
    dish.addon_groups.forEach((grp) => {
      if (grp.is_required && grp.selection_type === "SINGLE" && grp.options.length > 0) {
        initial[grp.id] = [grp.options[0].id];
      } else {
        initial[grp.id] = [];
      }
    });
    setSelectedOptionIds(initial);
    setDishQty(1);
    setDishNotes("");
    setActiveDish(dish);
  };

  const toggleAddonOption = (group: AddonGroup, option: AddonOption) => {
    setSelectedOptionIds((prev) => {
      const current = prev[group.id] || [];
      if (group.selection_type === "SINGLE") {
        if (current.includes(option.id) && !group.is_required) {
          return { ...prev, [group.id]: [] };
        }
        return { ...prev, [group.id]: [option.id] };
      }
      if (current.includes(option.id)) {
        return { ...prev, [group.id]: current.filter((id) => id !== option.id) };
      }
      if (current.length >= group.max_select) {
        showToast(`Maximum ${group.max_select} option(s) allowed for ${group.name}.`, "info");
        return prev;
      }
      return { ...prev, [group.id]: [...current, option.id] };
    });
  };

  const dishModalValidationError = useMemo(() => {
    if (!activeDish) return "";
    for (const grp of activeDish.addon_groups) {
      const chosen = (selectedOptionIds[grp.id] || []).length;
      if (grp.is_required && chosen < Math.max(1, grp.min_select)) {
        return `Please choose ${grp.name}`;
      }
      if (chosen < grp.min_select) {
        return `Select at least ${grp.min_select} for ${grp.name}`;
      }
    }
    return "";
  }, [activeDish, selectedOptionIds]);

  const handleConfirmAddDish = () => {
    if (!activeDish || dishModalValidationError) return;
    const allChosen: AddonOption[] = [];
    activeDish.addon_groups.forEach((grp) => {
      const ids = selectedOptionIds[grp.id] || [];
      grp.options.forEach((opt) => {
        if (ids.includes(opt.id)) allChosen.push(opt);
      });
    });
    addLine(activeDish, allChosen, dishQty, dishNotes);
    showToast(`Added ${dishQty}x ${activeDish.name} to cart`, "success");
    setActiveDish(null);
  };

  const symbol = menuData?.restaurant.currency_symbol || "$";
  const taxRate = parseFloat(menuData?.restaurant.tax_rate_percent || "0");
  const serviceRate = parseFloat(menuData?.restaurant.service_charge_percent || "0");
  const estTax = (estimatedSubtotal * taxRate) / 100;
  const estService = (estimatedSubtotal * serviceRate) / 100;
  const estTotal = estimatedSubtotal + estTax + estService;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lines.length || !qrToken) return;
    setPlacingOrder(true);
    try {
      const payload = {
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        special_instructions: orderInstructions.trim(),
        items: lines.map((l) => ({
          menu_item_id: l.menuItem.id,
          quantity: l.quantity,
          addon_option_ids: l.selectedOptions.map((o) => o.id),
          notes: l.notes,
        })),
      };
      const res = await apiRequest<{ idempotent_replay: boolean; order: Order }>(
        `/public/menu/${encodeURIComponent(qrToken)}/orders/`,
        {
          method: "POST",
          skipAuth: true,
          skipTenantHeader: true,
          headers: { "Idempotency-Key": idempotencyKey },
          body: JSON.stringify(payload),
        }
      );
      clearCart();
      setCartOpen(false);
      setIdempotencyKey(generateIdempotencyKey());
      setTrackedOrder(res.order);
      setSearchParams({ order: res.order.public_token });
      showToast(`Order ${res.order.order_number} placed!`, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not place order.", "error");
    } finally {
      setPlacingOrder(false);
    }
  };

  const filteredCategories = useMemo(() => {
    if (!menuData) return [];
    const q = search.trim().toLowerCase();
    return menuData.categories
      .filter((c) => selectedCategoryId === "ALL" || c.id === selectedCategoryId)
      .map((c) => ({
        ...c,
        items: c.items.filter((item) => {
          if (dietFilter === "VEG" && item.dietary_type !== "VEG" && item.dietary_type !== "VEGAN") {
            return false;
          }
          if (dietFilter === "VEGAN" && item.dietary_type !== "VEGAN") return false;
          if (dietFilter === "GF" && !item.is_gluten_free) return false;
          if (dietFilter === "SPICY" && !item.is_spicy) return false;
          if (q && !`${item.name} ${item.description}`.toLowerCase().includes(q)) return false;
          return true;
        }),
      }))
      .filter((c) => c.items.length > 0);
  }, [menuData, selectedCategoryId, dietFilter, search]);

  if (loading) {
    return (
      <div style={{ maxWidth: 860, margin: "0 auto", padding: 20 }}>
        <SkeletonList rows={5} height={100} />
      </div>
    );
  }

  if (loadError || !menuData) {
    return (
      <div style={{ maxWidth: 500, margin: "64px auto", padding: 20 }}>
        <div className="card" style={{ padding: 28, textAlign: "center", display: "grid", gap: 12 }}>
          <AlertCircle size={36} style={{ color: "var(--danger)", margin: "0 auto" }} />
          <h2>Menu Unavailable</h2>
          <p style={{ color: "var(--text-secondary)" }}>
            {loadError || "This table QR code could not be verified."}
          </p>
        </div>
      </div>
    );
  }

  // iOS Live Order Tracker Screen
  if (activeOrderToken && trackedOrder) {
    const activeIdx = TRACKER_STEPS.findIndex((s) => s.status === trackedOrder.status);
    return (
      <div style={{ minHeight: "100vh", paddingBottom: 48, background: "var(--bg-page)" }}>
        <header
          className="glass-bar"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 40,
            borderBottom: "1px solid var(--border-color)",
            padding: "12px 18px",
          }}
        >
          <div style={{ maxWidth: 740, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <SwadScanIcon size={30} />
              <div>
                <div style={{ fontWeight: 700, fontFamily: "var(--font-display)", fontSize: "0.96rem" }}>
                  {menuData.restaurant.name}
                </div>
                <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                  Table {menuData.table.table_number} · Live Order Tracker
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <ThemeToggle />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSearchParams({})}
              >
                View Menu
              </button>
            </div>
          </div>
        </header>

        <main style={{ maxWidth: 740, margin: "22px auto", padding: "0 16px", display: "grid", gap: 16 }}>
          <div className="card animate-in" style={{ padding: 22 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontSize: "0.76rem", fontWeight: 600, color: "var(--text-muted)" }}>
                  ORDER REFERENCE
                </div>
                <h1 className="mono num" style={{ fontSize: "1.75rem", marginTop: 2 }}>
                  {trackedOrder.order_number}
                </h1>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="pulse-dot" />
                <OrderStatusBadge status={trackedOrder.status} />
              </div>
            </div>

            {trackedOrder.status === "CANCELLED" ? (
              <div
                style={{
                  marginTop: 18,
                  padding: 14,
                  borderRadius: "var(--radius-sm)",
                  background: "var(--danger-soft)",
                  color: "var(--danger)",
                }}
              >
                <strong>Order Cancelled</strong>
                {trackedOrder.cancellation_reason && <p>{trackedOrder.cancellation_reason}</p>}
              </div>
            ) : (
              <div className="order-tracker-steps" style={{ marginTop: 22 }}>
                {TRACKER_STEPS.map((step, idx) => {
                  const done = activeIdx >= idx;
                  const isCurrent = activeIdx === idx;
                  return (
                    <div key={step.status} style={{ textAlign: "center" }}>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 999,
                          background: done
                            ? trackedOrder.status === "READY" || trackedOrder.status === "SERVED"
                              ? "var(--success)"
                              : "var(--accent)"
                            : "var(--bg-subtle)",
                          marginBottom: 8,
                          transition: "background 0.25s ease",
                        }}
                      />
                      <span
                        style={{
                          fontSize: "0.74rem",
                          fontWeight: isCurrent ? 700 : done ? 600 : 500,
                          color: done ? "var(--text-primary)" : "var(--text-muted)",
                        }}
                      >
                        {step.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card" style={{ padding: 22 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h2 style={{ fontSize: "1.05rem" }}>Order Summary</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => fetchTrackedOrder(activeOrderToken)}
                disabled={trackingLoading}
              >
                {trackingLoading ? "Refreshing..." : "Refresh"}
              </button>
            </div>
            <div style={{ display: "grid", gap: 12 }}>
              {trackedOrder.items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    paddingBottom: 10,
                    borderBottom: "1px solid var(--border-color)",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {item.quantity}x {item.item_name_snapshot}
                    </div>
                    {item.addons.length > 0 && (
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                        {item.addons
                          .map((a) => `${a.addon_name_snapshot} (+${formatMoney(a.price_delta_snapshot, symbol)})`)
                          .join(", ")}
                      </div>
                    )}
                    {item.notes && (
                      <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                        Note: {item.notes}
                      </div>
                    )}
                  </div>
                  <div className="mono num" style={{ fontWeight: 600 }}>
                    {formatMoney(item.line_total, symbol)}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14, display: "grid", gap: 6, fontSize: "0.9rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                <span>Subtotal</span>
                <span className="mono num">{formatMoney(trackedOrder.subtotal_amount, symbol)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                <span>Tax ({trackedOrder.tax_rate_snapshot}%)</span>
                <span className="mono num">{formatMoney(trackedOrder.tax_amount, symbol)}</span>
              </div>
              {parseFloat(trackedOrder.service_charge_amount) > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                  <span>Service Charge</span>
                  <span className="mono num">{formatMoney(trackedOrder.service_charge_amount, symbol)}</span>
                </div>
              )}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontWeight: 700,
                  fontSize: "1.08rem",
                  paddingTop: 10,
                  borderTop: "1px solid var(--border-color)",
                }}
              >
                <span>Total</span>
                <span className="mono num">{formatMoney(trackedOrder.total_amount, symbol)}</span>
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>
                Placed {formatDateTime(trackedOrder.created_at)}
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", paddingBottom: 108, background: "var(--bg-page)" }}>
      {/* iOS Sticky Top Bar */}
      <header
        className="glass-bar"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 45,
          borderBottom: "1px solid var(--border-color)",
          padding: "10px 16px",
        }}
      >
        <div
          style={{
            maxWidth: 960,
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <SwadScanIcon size={30} />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontFamily: "var(--font-display)",
                  fontSize: "0.98rem",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {menuData.restaurant.name}
              </div>
              <div style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                Table {menuData.table.table_number} · {menuData.table.section}
              </div>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      {/* Warm Editorial Venue Banner */}
      <section className="menu-banner-wrap" style={{ maxWidth: 960, margin: "18px auto 0", padding: "0 16px" }}>
        {(() => {
          const coverSrc = !coverError ? resolveMediaUrl(menuData.restaurant.cover_image_url) : "";
          const logoSrc = !logoError ? resolveMediaUrl(menuData.restaurant.logo_url) : "";
          const statusLabel = menuData.restaurant.accepting_orders
            ? "Accepting Orders"
            : ["EXPIRED", "PAST_DUE", "CANCELLED"].includes(menuData.restaurant.subscription_status || "")
            ? "Ordering Paused · Plan Ended"
            : "Paused";

          return (
            <div
              className={`animate-in menu-hero-banner${coverSrc ? " has-cover" : ""}`}
              style={{
                position: "relative",
                overflow: "hidden",
                background: "linear-gradient(135deg, #151515 0%, #222222 100%)",
                color: "#FFFFFF",
                borderRadius: 20,
                padding: "24px 22px",
                border: "1px solid rgba(255,255,255,0.1)",
                boxShadow: "var(--shadow-md)",
                display: "grid",
                gap: 14,
                minHeight: coverSrc ? 186 : undefined,
                alignContent: "space-between",
              }}
            >
              {coverSrc && (
                <>
                  <img
                    src={coverSrc}
                    alt=""
                    aria-hidden="true"
                    onError={() => setCoverError(true)}
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      objectPosition: "center",
                      zIndex: 0,
                      pointerEvents: "none",
                    }}
                  />
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      background:
                        "linear-gradient(180deg, rgba(15, 15, 16, 0.56) 0%, rgba(15, 15, 16, 0.72) 48%, rgba(15, 15, 16, 0.90) 100%)",
                      zIndex: 1,
                      pointerEvents: "none",
                    }}
                  />
                </>
              )}

              <div
                style={{
                  position: "relative",
                  zIndex: 2,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "4px 11px",
                    borderRadius: "var(--radius-full)",
                    background: "rgba(245, 166, 35, 0.2)",
                    color: "#F5A623",
                    border: "1px solid rgba(245, 166, 35, 0.36)",
                    backdropFilter: "blur(6px)",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                  }}
                >
                  Table {menuData.table.table_number} · Scan. Order. Enjoy.
                </span>
                <Badge tone={menuData.restaurant.accepting_orders ? "success" : "danger"}>
                  {statusLabel}
                </Badge>
              </div>

              <div
                style={{
                  position: "relative",
                  zIndex: 2,
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  flexWrap: "wrap",
                }}
              >
                {logoSrc && (
                  <div
                    className="menu-hero-logo"
                    style={{
                      width: "clamp(54px, 12vw, 72px)",
                      height: "clamp(54px, 12vw, 72px)",
                      borderRadius: 15,
                      background: "rgba(255, 255, 255, 0.94)",
                      border: "1px solid rgba(255, 255, 255, 0.25)",
                      padding: 6,
                      display: "grid",
                      placeItems: "center",
                      boxShadow: "0 6px 18px rgba(0, 0, 0, 0.28)",
                      flexShrink: 0,
                      overflow: "hidden",
                    }}
                  >
                    <img
                      src={logoSrc}
                      alt={`${menuData.restaurant.name} logo`}
                      onError={() => setLogoError(true)}
                      style={{
                        maxWidth: "100%",
                        maxHeight: "100%",
                        width: "auto",
                        height: "auto",
                        objectFit: "contain",
                        display: "block",
                        borderRadius: 9,
                      }}
                    />
                  </div>
                )}

                <div style={{ minWidth: 0, flex: "1 1 200px", display: "grid", gap: 6 }}>
                  <h1
                    style={{
                      fontSize: "clamp(1.4rem, 3.4vw, 2.05rem)",
                      color: "#FFFFFF",
                      lineHeight: 1.15,
                      textShadow: coverSrc ? "0 1px 10px rgba(0,0,0,0.45)" : undefined,
                    }}
                  >
                    {menuData.restaurant.name}
                  </h1>
                  {menuData.restaurant.description && (
                    <p
                      style={{
                        color: coverSrc ? "rgba(244, 244, 245, 0.92)" : "#C7C7CC",
                        fontSize: "0.9rem",
                        maxWidth: 620,
                        lineHeight: 1.45,
                      }}
                    >
                      {menuData.restaurant.description}
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Frosted Sticky Search, Dietary Segmented Control & Category Rail */}
      <div
        className="glass-bar"
        style={{
          position: "sticky",
          top: 56,
          zIndex: 40,
          borderBottom: "1px solid var(--border-color)",
          padding: "12px 16px",
          marginTop: 14,
        }}
      >
        <div style={{ maxWidth: 960, margin: "0 auto", display: "grid", gap: 10 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ position: "relative", flex: "1 1 220px" }}>
              <Search
                size={15}
                style={{
                  position: "absolute",
                  left: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--text-muted)",
                }}
              />
              <input
                className="input"
                style={{ paddingLeft: 36, borderRadius: 12 }}
                placeholder="Search dishes..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <SegmentedControl
              value={dietFilter}
              onChange={setDietFilter}
              options={[
                { id: "ALL", label: "All" },
                { id: "VEG", label: "Veg" },
                { id: "VEGAN", label: "Vegan" },
                { id: "GF", label: "GF" },
                { id: "SPICY", label: "Spicy" },
              ]}
            />
          </div>

          <div className="scroll-rail">
            <button
              type="button"
              onClick={() => setSelectedCategoryId("ALL")}
              className={`btn btn-sm ${selectedCategoryId === "ALL" ? "btn-primary" : "btn-secondary"}`}
              style={{ borderRadius: "var(--radius-full)" }}
            >
              All Categories
            </button>
            {menuData.categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`btn btn-sm ${selectedCategoryId === cat.id ? "btn-primary" : "btn-secondary"}`}
                style={{ borderRadius: "var(--radius-full)" }}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Menu Grid */}
      <main style={{ maxWidth: 960, margin: "22px auto", padding: "0 16px", display: "grid", gap: 28 }}>
        {filteredCategories.length === 0 ? (
          <div className="card" style={{ padding: 40, textAlign: "center" }}>
            <Utensils size={28} style={{ color: "var(--text-muted)", marginBottom: 8 }} />
            <h3>No dishes match your filters</h3>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>
              Try clearing your search or dietary filters.
            </p>
          </div>
        ) : (
          filteredCategories.map((cat) => (
            <section key={cat.id} style={{ display: "grid", gap: 14 }}>
              <div>
                <h2 style={{ fontSize: "1.28rem" }}>{cat.name}</h2>
                {cat.description && (
                  <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", marginTop: 2 }}>
                    {cat.description}
                  </p>
                )}
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))",
                  gap: 14,
                }}
              >
                {cat.items.map((item) => (
                  <div
                    key={item.id}
                    className="card card-interactive"
                    style={{
                      overflow: "hidden",
                      display: "flex",
                      flexDirection: "column",
                      opacity: item.is_available ? 1 : 0.65,
                    }}
                  >
                    {item.image_url && (
                      <div style={{ height: 148, width: "100%", overflow: "hidden", background: "var(--bg-subtle)" }}>
                        <img
                          src={resolveMediaUrl(item.image_url)}
                          alt={item.name}
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      </div>
                    )}

                    <div
                      style={{
                        padding: 16,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 12,
                        flex: 1,
                      }}
                    >
                      <div style={{ display: "grid", gap: 8 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                          <h3 style={{ fontSize: "1.04rem", lineHeight: 1.3 }}>{item.name}</h3>
                          <span
                            className="mono num"
                            style={{
                              fontWeight: 700,
                              color: "var(--text-primary)",
                              background: "var(--bg-subtle)",
                              padding: "3px 8px",
                              borderRadius: 8,
                              fontSize: "0.88rem",
                            }}
                          >
                            {formatMoney(item.price, symbol)}
                          </span>
                        </div>

                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          <Badge tone={item.dietary_type === "NON_VEG" ? "danger" : "success"}>
                            {item.dietary_type === "NON_VEG"
                              ? "Non-Veg"
                              : item.dietary_type === "VEGAN"
                              ? "Vegan"
                              : "Veg"}
                          </Badge>
                          {item.is_spicy && (
                            <Badge tone="warning">
                              <Flame size={11} /> Spicy
                            </Badge>
                          )}
                          {item.is_gluten_free && (
                            <Badge tone="info">
                              <Sparkles size={11} /> GF
                            </Badge>
                          )}
                          <Badge tone="neutral">
                            <Clock size={11} /> {item.prep_time_minutes}m
                          </Badge>
                        </div>

                        {item.description && (
                          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: 1.48 }}>
                            {item.description}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        className={`btn btn-sm ${item.is_available ? "btn-primary" : "btn-secondary"}`}
                        style={{ minHeight: 40, borderRadius: 11 }}
                        disabled={!item.is_available || !menuData.restaurant.accepting_orders}
                        onClick={() => openDishModal(item)}
                      >
                        {!item.is_available
                          ? "Sold Out"
                          : item.addon_groups.length > 0
                          ? "Customize & Add"
                          : "Add to Cart"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </main>

      {/* Floating iOS Cart Pill */}
      {totalItems > 0 && (
        <div
          style={{
            position: "fixed",
            bottom: 18,
            left: "50%",
            transform: "translateX(-50%)",
            width: "min(640px, calc(100vw - 28px))",
            zIndex: 60,
          }}
        >
          <button
            type="button"
            className="btn btn-primary btn-lg menu-cart-btn"
            onClick={() => setCartOpen(true)}
            style={{
              width: "100%",
              justifyContent: "space-between",
              boxShadow: "0 20px 44px -8px rgba(21, 21, 21, 0.35)",
              padding: "14px 20px",
              borderRadius: 16,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <ShoppingBag size={19} />
              <span>
                {totalItems} {totalItems === 1 ? "item" : "items"} in Cart
              </span>
            </span>
            <span className="mono num">{formatMoney(estimatedSubtotal, symbol)} · View Cart</span>
          </button>
        </div>
      )}

      {/* iOS Bottom Sheet Dish Customizer */}
      <Modal
        open={Boolean(activeDish)}
        title={activeDish ? `Customize ${activeDish.name}` : ""}
        onClose={() => setActiveDish(null)}
      >
        {activeDish && (
          <div style={{ display: "grid", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                {activeDish.description}
              </p>
              <span className="mono num" style={{ fontWeight: 700, fontSize: "1rem" }}>
                {formatMoney(activeDish.price, symbol)}
              </span>
            </div>

            {activeDish.addon_groups.map((grp) => {
              const selected = selectedOptionIds[grp.id] || [];
              return (
                <div
                  key={grp.id}
                  style={{
                    border: "1px solid var(--border-color)",
                    borderRadius: 12,
                    padding: 12,
                    display: "grid",
                    gap: 8,
                    background: "var(--bg-subtle)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{grp.name}</strong>
                    <Badge tone={grp.is_required ? "accent" : "neutral"}>
                      {grp.is_required
                        ? `Required · ${grp.selection_type === "SINGLE" ? "Pick 1" : `${grp.min_select}-${grp.max_select}`}`
                        : `Optional · up to ${grp.max_select}`}
                    </Badge>
                  </div>

                  {grp.options.map((opt) => {
                    const checked = selected.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          minHeight: 46,
                          padding: "8px 12px",
                          borderRadius: 10,
                          background: checked ? "var(--accent-soft)" : "var(--bg-surface)",
                          border: checked ? "1px solid var(--accent)" : "1px solid var(--border-color)",
                          cursor: "pointer",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: checked ? 600 : 500 }}>
                          <input
                            type={grp.selection_type === "SINGLE" ? "radio" : "checkbox"}
                            name={`grp-${grp.id}`}
                            checked={checked}
                            onChange={() => toggleAddonOption(grp, opt)}
                          />
                          <span>{opt.name}</span>
                        </span>
                        <span className="mono num" style={{ fontSize: "0.85rem", fontWeight: 600 }}>
                          +{formatMoney(opt.price_delta, symbol)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              );
            })}

            <div>
              <label className="field-label" htmlFor="dish-notes">
                Item Notes (optional)
              </label>
              <input
                id="dish-notes"
                className="input"
                placeholder="No onions, extra sauce..."
                value={dishNotes}
                onChange={(e) => setDishNotes(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: 38, height: 38, padding: 0 }}
                  onClick={() => setDishQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                >
                  <Minus size={14} />
                </button>
                <span className="mono num" style={{ fontWeight: 700, minWidth: 26, textAlign: "center" }}>
                  {dishQty}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: 38, height: 38, padding: 0 }}
                  onClick={() => setDishQty((q) => Math.min(99, q + 1))}
                  aria-label="Increase quantity"
                >
                  <Plus size={14} />
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={Boolean(dishModalValidationError)}
                onClick={handleConfirmAddDish}
                style={{ flex: 1 }}
              >
                {dishModalValidationError || "Add to Cart"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* iOS Slide-Over Cart Drawer */}
      {cartOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Your Cart"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(15, 15, 16, 0.58)",
            backdropFilter: "blur(10px)",
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <div
            className="animate-in"
            style={{
              width: "min(440px, 100vw)",
              height: "100%",
              background: "var(--bg-surface)",
              padding: 22,
              display: "flex",
              flexDirection: "column",
              gap: 16,
              overflowY: "auto",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ fontSize: "1.2rem" }}>Table {menuData.table.table_number} Order</h2>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                  Sent straight to {menuData.restaurant.name} kitchen
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
                style={{ borderRadius: "var(--radius-full)", width: 32, height: 32, padding: 0 }}
              >
                <X size={18} />
              </button>
            </div>

            {lines.length === 0 ? (
              <p style={{ color: "var(--text-secondary)" }}>Your cart is empty.</p>
            ) : (
              <form onSubmit={handlePlaceOrder} style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1 }}>
                <div style={{ display: "grid", gap: 10 }}>
                  {lines.map((line) => (
                    <div
                      key={line.lineKey}
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: "var(--bg-subtle)",
                        border: "1px solid var(--border-color)",
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div>
                          <div style={{ fontWeight: 600 }}>{line.menuItem.name}</div>
                          {line.selectedOptions.length > 0 && (
                            <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                              {line.selectedOptions.map((o) => o.name).join(", ")}
                            </div>
                          )}
                          {line.notes && (
                            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                              Note: {line.notes}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => removeLine(line.lineKey)}
                          aria-label={`Remove ${line.menuItem.name}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ width: 32, height: 32, padding: 0 }}
                            onClick={() => updateQuantity(line.lineKey, line.quantity - 1)}
                          >
                            <Minus size={12} />
                          </button>
                          <span className="mono num" style={{ minWidth: 22, textAlign: "center", fontWeight: 600 }}>
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ width: 32, height: 32, padding: 0 }}
                            onClick={() => updateQuantity(line.lineKey, line.quantity + 1)}
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                        <span className="mono num" style={{ fontWeight: 700 }}>
                          {formatMoney(
                            (parseFloat(line.menuItem.price) +
                              line.selectedOptions.reduce((s, o) => s + parseFloat(o.price_delta), 0)) *
                              line.quantity,
                            symbol
                          )}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: "grid", gap: 10 }}>
                  <div>
                    <label className="field-label" htmlFor="guest-name">
                      Your Name (optional)
                    </label>
                    <input
                      id="guest-name"
                      className="input"
                      placeholder="Alex"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="guest-phone">
                      Phone for order updates (optional)
                    </label>
                    <input
                      id="guest-phone"
                      className="input"
                      placeholder="+15551234567"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="order-notes">
                      Kitchen Notes (optional)
                    </label>
                    <textarea
                      id="order-notes"
                      className="textarea"
                      rows={2}
                      placeholder="Allergies, cutlery requests..."
                      value={orderInstructions}
                      onChange={(e) => setOrderInstructions(e.target.value)}
                    />
                  </div>
                </div>

                <div
                  style={{
                    marginTop: "auto",
                    borderTop: "1px solid var(--border-color)",
                    paddingTop: 14,
                    display: "grid",
                    gap: 6,
                    fontSize: "0.9rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                    <span>Estimated Subtotal</span>
                    <span className="mono num">{formatMoney(estimatedSubtotal, symbol)}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                    <span>Estimated Tax ({taxRate}%)</span>
                    <span className="mono num">{formatMoney(estTax, symbol)}</span>
                  </div>
                  {serviceRate > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                      <span>Service Charge ({serviceRate}%)</span>
                      <span className="mono num">{formatMoney(estService, symbol)}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "1.08rem", paddingTop: 6 }}>
                    <span>Estimated Total</span>
                    <span className="mono num">{formatMoney(estTotal, symbol)}</span>
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary btn-lg"
                    disabled={placingOrder || !menuData.restaurant.accepting_orders}
                    style={{ marginTop: 8 }}
                  >
                    <CheckCircle2 size={18} />
                    <span>{placingOrder ? "Placing Order..." : "Place Dine-In Order"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
