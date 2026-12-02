import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import { AuthProvider } from "../contexts/AuthContext";
import { CartProvider } from "../contexts/CartContext";
import { ThemeProvider } from "../contexts/ThemeContext";
import { ToastProvider } from "../contexts/ToastContext";
import LandingPage from "../pages/LandingPage";
import LoginPage from "../pages/auth/LoginPage";
import SuperAdminConsolePage from "../pages/admin/SuperAdminConsolePage";
import CustomerMenuPage from "../pages/customer/CustomerMenuPage";

function renderWithProviders(ui: React.ReactElement, initialEntries = ["/"]) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

describe("DinePulse Frontend Core Flows", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders landing page with QR launcher", () => {
    renderWithProviders(<LandingPage />);
    expect(screen.getByText(/Your table is now digital/i)).toBeInTheDocument();
    expect(screen.getByText(/Scan\. Order\. Enjoy\./i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Paste table QR token/i)).toBeInTheDocument();
  });

  it("handles login form submission and invalid credentials error banner", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/auth/login/")) {
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: { message: "Invalid email or password." } }),
        } as Response;
      }
      return {
        ok: false,
        status: 401,
        json: async () => ({ error: { message: "Refresh token missing." } }),
      } as Response;
    });

    renderWithProviders(<LoginPage />, ["/login"]);

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "owner@saffron.demo" },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "wrongpass" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Sign In$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Invalid email or password/i);
    });
  });

  it("loads public QR menu, customizes item addons, places order with Idempotency-Key, and tracks status", async () => {
    const mockMenu = {
      restaurant: {
        id: "r1",
        name: "Saffron & Ember",
        slug: "saffron-ember",
        description: "Wood-fired kitchen",
        cuisine_type: "Mediterranean",
        logo_url: "",
        cover_image_url: "",
        primary_color: "#ea580c",
        currency: "USD",
        currency_symbol: "$",
        tax_rate_percent: "10.00",
        service_charge_percent: "0.00",
        accepting_orders: true,
      },
      table: {
        id: "t1",
        table_number: "T-04",
        section: "Patio",
        capacity: 4,
      },
      categories: [
        {
          id: "c1",
          name: "Woodfired Mains",
          description: "",
          sort_order: 1,
          items: [
            {
              id: "i1",
              restaurant: "r1",
              category: "c1",
              category_name: "Woodfired Mains",
              name: "Truffle Flatbread",
              description: "Roasted mushrooms and mozzarella",
              price: "16.00",
              image_url: "",
              dietary_type: "VEG",
              is_gluten_free: false,
              is_spicy: false,
              prep_time_minutes: 14,
              is_available: true,
              sort_order: 1,
              addon_groups: [
                {
                  id: "g1",
                  restaurant: "r1",
                  menu_item: "i1",
                  name: "Crust",
                  selection_type: "SINGLE",
                  is_required: true,
                  min_select: 1,
                  max_select: 1,
                  sort_order: 1,
                  options: [
                    { id: "o1", restaurant: "r1", group: "g1", name: "Classic", price_delta: "0.00", is_available: true, sort_order: 1 },
                    { id: "o2", restaurant: "r1", group: "g1", name: "Sourdough", price_delta: "2.50", is_available: true, sort_order: 2 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const placedOrder = {
      id: "ord-1",
      restaurant: "r1",
      restaurant_name: "Saffron & Ember",
      table: "t1",
      table_number: "T-04",
      table_section: "Patio",
      order_number: "ORD-1009",
      public_token: "pub-tok-1009",
      status: "PENDING",
      customer_name: "Sam",
      customer_phone: "",
      special_instructions: "",
      currency_snapshot: "USD",
      currency_symbol: "$",
      tax_rate_snapshot: "10.00",
      service_charge_rate_snapshot: "0.00",
      subtotal_amount: "18.50",
      tax_amount: "1.85",
      service_charge_amount: "0.00",
      total_amount: "20.35",
      confirmed_at: null,
      preparing_at: null,
      ready_at: null,
      served_at: null,
      cancelled_at: null,
      cancellation_reason: "",
      items: [
        {
          id: "oi-1",
          menu_item: "i1",
          item_name_snapshot: "Truffle Flatbread",
          unit_price_snapshot: "16.00",
          addons_unit_total: "2.50",
          quantity: 1,
          line_total: "18.50",
          notes: "",
          addons: [
            {
              id: "oia-1",
              addon_option: "o2",
              group_name_snapshot: "Crust",
              addon_name_snapshot: "Sourdough",
              price_delta_snapshot: "2.50",
            },
          ],
        },
      ],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/auth/refresh/")) {
        return { ok: false, status: 401, json: async () => ({}) } as Response;
      }
      if (url.endsWith("/public/menu/test-qr-token/")) {
        return { ok: true, status: 200, json: async () => mockMenu } as Response;
      }
      if (url.endsWith("/public/menu/test-qr-token/orders/")) {
        return {
          ok: true,
          status: 201,
          json: async () => ({ idempotent_replay: false, order: placedOrder }),
        } as Response;
      }
      if (url.includes("/public/orders/pub-tok-1009/")) {
        return { ok: true, status: 200, json: async () => placedOrder } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    renderWithProviders(
      <Routes>
        <Route path="/m/:qrToken" element={<CustomerMenuPage />} />
      </Routes>,
      ["/m/test-qr-token"]
    );

    await waitFor(() => {
      expect(screen.getByText("Truffle Flatbread")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Customize & Add/i }));
    fireEvent.click(screen.getByLabelText(/Sourdough/i));
    fireEvent.click(screen.getByRole("button", { name: /^Add to Cart$/i }));

    await waitFor(() => {
      expect(screen.getByText(/1 item in Cart/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /View Cart/i }));
    fireEvent.click(screen.getByRole("button", { name: /Place Dine-In Order/i }));

    await waitFor(() => {
      expect(screen.getByText("ORD-1009")).toBeInTheDocument();
      expect(screen.getByText(/Live Order Tracker/i)).toBeInTheDocument();
    });

    // Verify Idempotency-Key header was sent on order submission
    const orderCall = fetchMock.mock.calls.find(([u]) =>
      String(u).endsWith("/public/menu/test-qr-token/orders/")
    );
    expect(orderCall).toBeDefined();
    const headers = orderCall?.[1]?.headers as Headers;
    expect(headers.get("Idempotency-Key")).toBeTruthy();
  });

  it("shows 7-day trial plan and confirms before deleting restaurant in Super Admin", async () => {
    let deleteCalled = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/auth/refresh/")) {
        return { ok: false, status: 401, json: async () => ({}) } as Response;
      }
      if (url.includes("/platform/overview/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            total_tenants: 1,
            active_tenants: 1,
            active_subscriptions: 1,
            estimated_mrr: "0.00",
            total_orders: 2,
            platform_gmv: "40.00",
            notifications_sent: 0,
            notifications_failed: 0,
          }),
        } as Response;
      }
      if (url.includes("/platform/tenants/t-1/") && method === "DELETE") {
        deleteCalled = true;
        return { ok: true, status: 204 } as Response;
      }
      if (url.includes("/platform/tenants/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            count: deleteCalled ? 0 : 1,
            next: null,
            previous: null,
            results: deleteCalled
              ? []
              : [
                  {
                    id: "t-1",
                    name: "Trial Bistro",
                    slug: "trial-bistro",
                    cuisine_type: "Italian",
                    currency_symbol: "$",
                    is_active: true,
                    accepting_orders: true,
                    current_plan_name: "7-Day Trial",
                    current_plan_code: "trial",
                    subscription_status: "EXPIRED",
                    billing_cycle: "TRIAL",
                    current_period_end: "2026-11-30T12:00:00Z",
                    trial_ends_at: "2026-11-30T12:00:00Z",
                    tables_count: 4,
                    orders_count: 2,
                    staff_count: 3,
                    created_at: "2026-11-23T12:00:00Z",
                  },
                ],
          }),
        } as Response;
      }
      if (url.includes("/platform/plans/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            count: 1,
            next: null,
            previous: null,
            results: [
              {
                id: "plan-trial",
                code: "trial",
                name: "7-Day Trial",
                description: "Free 7-day onboarding trial",
                monthly_price: "0.00",
                yearly_price: "0.00",
                trial_days: 7,
                max_tables: 10,
                max_menu_items: 50,
                max_staff: 6,
                whatsapp_notifications_enabled: true,
                kds_enabled: true,
                analytics_enabled: true,
                is_active: true,
                sort_order: 0,
              },
            ],
          }),
        } as Response;
      }
      if (url.includes("/platform/notifications/") || url.includes("/platform/audit-logs/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ count: 0, next: null, previous: null, results: [] }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    renderWithProviders(<SuperAdminConsolePage />);

    await waitFor(() => {
      expect(screen.getByText("Trial Bistro")).toBeInTheDocument();
      expect(screen.getByText("EXPIRED")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Delete Trial Bistro/i }));

    await waitFor(() => {
      expect(screen.getByText(/Delete Restaurant Permanently\?/i)).toBeInTheDocument();
      expect(screen.getByText(/4 dining tables & all QR codes\/tokens/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Yes, Delete Permanently/i }));

    await waitFor(() => {
      expect(deleteCalled).toBe(true);
    });
  });
});
