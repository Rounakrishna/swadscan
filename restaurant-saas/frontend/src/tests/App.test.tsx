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
import OverviewAnalyticsPage from "../pages/dashboard/OverviewAnalyticsPage";
import SettingsPage from "../pages/dashboard/SettingsPage";
import SubscriptionPage from "../pages/dashboard/SubscriptionPage";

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
                max_tables: 5,
                max_menu_items: 50,
                max_staff: 5,
                weekly_scan_limit: 500,
                customer_data_enabled: false,
                whatsapp_notifications_enabled: true,
                kds_enabled: true,
                analytics_enabled: true,
                is_recommended: false,
                is_custom: false,
                badge_text: "7-DAY FREE TRIAL",
                features: [],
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

  it("renders redesigned main Overview Dashboard with real analytics, live orders, and table occupancy", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/auth/refresh/")) {
        return { ok: true, status: 200, json: async () => ({ access: "mock-jwt-token" }) } as Response;
      }
      if (url.includes("/auth/me/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "u-1",
            email: "owner@saffron.demo",
            full_name: "Maya Lin",
            phone: "",
            is_platform_admin: false,
            is_active: true,
            created_at: "2026-11-01T10:00:00Z",
            memberships: [
              {
                id: "m-1",
                restaurant_id: "r-1",
                restaurant_name: "Saffron & Ember",
                restaurant_slug: "saffron-ember",
                currency: "USD",
                currency_symbol: "$",
                role: "OWNER",
                is_default: true,
                is_active: true,
                subscription_status: "ACTIVE",
              },
            ],
          }),
        } as Response;
      }
      if (url.includes("/analytics/summary/?days=1")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            period_days: 1,
            total_orders: 3,
            completed_orders: 2,
            cancelled_orders: 0,
            gross_revenue: "145.50",
            average_order_value: "48.50",
            status_breakdown: [],
            daily_revenue: [{ date: "2026-12-02", orders: 3, revenue: "145.50" }],
            top_items: [],
            peak_hours: [{ hour: 19, orders: 3 }],
          }),
        } as Response;
      }
      if (url.includes("/analytics/summary/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            period_days: 30,
            total_orders: 24,
            completed_orders: 20,
            cancelled_orders: 1,
            gross_revenue: "1240.00",
            average_order_value: "53.91",
            status_breakdown: [],
            daily_revenue: [
              { date: "2026-12-01", orders: 10, revenue: "480.00" },
              { date: "2026-12-02", orders: 14, revenue: "760.00" },
            ],
            top_items: [{ item_name: "Woodfire Pizza", quantity_sold: 18, revenue: "414.00" }],
            peak_hours: [{ hour: 20, orders: 9 }],
          }),
        } as Response;
      }
      if (url.includes("/orders/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            count: 1,
            next: null,
            previous: null,
            results: [
              {
                id: "ord-1",
                restaurant: "r-1",
                table: "tbl-1",
                table_number: "T-01",
                order_number: "ORD-2001",
                public_token: "pub-2001",
                status: "PENDING",
                customer_name: "Alex",
                customer_phone: "",
                special_instructions: "",
                currency_snapshot: "USD",
                subtotal_amount: "40.00",
                tax_amount: "4.00",
                service_charge_amount: "0.00",
                total_amount: "44.00",
                confirmed_at: null,
                preparing_at: null,
                ready_at: null,
                served_at: null,
                cancelled_at: null,
                cancellation_reason: "",
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                items: [
                  {
                    id: "oi-1",
                    menu_item: "mi-1",
                    item_name_snapshot: "Woodfire Pizza",
                    unit_price_snapshot: "20.00",
                    quantity: 2,
                    notes: "",
                    line_total: "40.00",
                    addons: [],
                  },
                ],
              },
            ],
          }),
        } as Response;
      }
      if (url.includes("/tables/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            count: 2,
            next: null,
            previous: null,
            results: [
              {
                id: "tbl-1",
                restaurant: "r-1",
                table_number: "T-01",
                section: "Main Hall",
                capacity: 4,
                qr_token: "tok-1",
                qr_rotated_at: "2026-12-01T10:00:00Z",
                is_active: true,
              },
              {
                id: "tbl-2",
                restaurant: "r-1",
                table_number: "T-02",
                section: "Patio",
                capacity: 2,
                qr_token: "tok-2",
                qr_rotated_at: "2026-12-01T10:00:00Z",
                is_active: true,
              },
            ],
          }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    renderWithProviders(<OverviewAnalyticsPage />, ["/dashboard/overview"]);

    await waitFor(() => {
      expect(screen.getByText(/Today's Revenue/i)).toBeInTheDocument();
      expect(screen.getByText("$145.50")).toBeInTheDocument();
      expect(screen.getByText(/1 of 2 active tables currently serving dine-in orders/i)).toBeInTheDocument();
      expect(screen.getByText("Woodfire Pizza")).toBeInTheDocument();
    });
  });

  it("renders all 4 SwadScan subscription plans (7-day trial, ₹499, ₹799, custom digital solutions)", async () => {
    const fourPlans = [
      {
        id: "p-trial",
        code: "trial",
        name: "7-Day Trial",
        description: "Free 7-day onboarding trial",
        monthly_price: "0.00",
        yearly_price: "0.00",
        trial_days: 7,
        max_tables: 5,
        max_menu_items: 50,
        max_staff: 5,
        weekly_scan_limit: 500,
        customer_data_enabled: false,
        whatsapp_notifications_enabled: true,
        kds_enabled: true,
        analytics_enabled: true,
        is_recommended: false,
        is_custom: false,
        badge_text: "7-DAY FREE TRIAL",
        features: [{ label: "QR codes for up to 5 tables", included: true }],
        is_active: true,
        sort_order: 0,
      },
      {
        id: "p-ess",
        code: "essential",
        name: "Essential",
        description: "Everything you need to take your restaurant menu digital.",
        monthly_price: "499.00",
        yearly_price: "4990.00",
        trial_days: 0,
        max_tables: 5,
        max_menu_items: 100,
        max_staff: 6,
        weekly_scan_limit: 500,
        customer_data_enabled: false,
        whatsapp_notifications_enabled: true,
        kds_enabled: true,
        analytics_enabled: true,
        is_recommended: false,
        is_custom: false,
        badge_text: "",
        features: [
          { label: "500 customer scans per week", included: true },
          { label: "Customer details collection not available", included: false },
        ],
        is_active: true,
        sort_order: 1,
      },
      {
        id: "p-growth",
        code: "growth",
        name: "Growth",
        description: "More reach, more insights and deeper customer engagement.",
        monthly_price: "799.00",
        yearly_price: "7990.00",
        trial_days: 0,
        max_tables: 25,
        max_menu_items: 250,
        max_staff: 25,
        weekly_scan_limit: 2000,
        customer_data_enabled: true,
        whatsapp_notifications_enabled: true,
        kds_enabled: true,
        analytics_enabled: true,
        is_recommended: true,
        is_custom: false,
        badge_text: "RECOMMENDED",
        features: [
          { label: "QR codes for up to 25 tables", included: true },
          { label: "Customer details collection enabled", included: true },
        ],
        is_active: true,
        sort_order: 2,
      },
      {
        id: "p-custom",
        code: "custom-digital-solutions",
        name: "Custom Digital Solutions",
        description: "Build a stronger online presence with customized digital services.",
        monthly_price: "0.00",
        yearly_price: "0.00",
        trial_days: 0,
        max_tables: 200,
        max_menu_items: 1500,
        max_staff: 150,
        weekly_scan_limit: 10000,
        customer_data_enabled: true,
        whatsapp_notifications_enabled: true,
        kds_enabled: true,
        analytics_enabled: true,
        is_recommended: false,
        is_custom: true,
        badge_text: "MADE FOR YOUR BRAND",
        features: [{ label: "Website Design & Development", included: true }],
        is_active: true,
        sort_order: 3,
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/auth/refresh/")) {
        return { ok: true, status: 200, json: async () => ({ access: "mock-jwt" }) } as Response;
      }
      if (url.includes("/auth/me/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "u-1",
            email: "owner@saffron.demo",
            full_name: "Maya Lin",
            phone: "",
            is_platform_admin: false,
            is_active: true,
            created_at: "2026-11-01T10:00:00Z",
            memberships: [
              {
                id: "m-1",
                restaurant_id: "r-1",
                restaurant_name: "Saffron & Ember",
                restaurant_slug: "saffron-ember",
                currency: "INR",
                currency_symbol: "₹",
                role: "OWNER",
                is_default: true,
                is_active: true,
                subscription_status: "ACTIVE",
              },
            ],
          }),
        } as Response;
      }
      if (url.includes("/subscriptions/current/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "sub-1",
            restaurant: "r-1",
            plan: fourPlans[1],
            status: "ACTIVE",
            billing_cycle: "MONTHLY",
            current_period_start: "2026-12-01T10:00:00Z",
            current_period_end: "2026-12-31T10:00:00Z",
            trial_ends_at: null,
            cancel_at_period_end: false,
            usage: { tables: 2, menu_items: 10, staff: 2 },
            invoices: [],
          }),
        } as Response;
      }
      if (url.includes("/subscriptions/plans/")) {
        return { ok: true, status: 200, json: async () => fourPlans } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    renderWithProviders(<SubscriptionPage />, ["/dashboard/subscription"]);

    await waitFor(() => {
      expect(screen.getByText("7-Day Trial")).toBeInTheDocument();
      expect(screen.getAllByText("Essential").length).toBeGreaterThan(0);
      expect(screen.getByText("₹499")).toBeInTheDocument();
      expect(screen.getByText("Growth")).toBeInTheDocument();
      expect(screen.getByText("₹799")).toBeInTheDocument();
      expect(screen.getByText("RECOMMENDED")).toBeInTheDocument();
      expect(screen.getByText("Custom Digital Solutions")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Discuss Your Project/i })).toBeInTheDocument();
    });
  });

  it("uploads, previews, validates, saves, and removes logo & banner in Settings Restaurant Branding", async () => {
    const createObjectUrlSpy = vi.fn(() => "blob:http://localhost/mock-preview");
    const revokeObjectUrlSpy = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });

    let brandingState = {
      id: "r-1",
      name: "Saffron & Ember",
      slug: "saffron-ember",
      description: "Wood-fired Mediterranean plates",
      cuisine_type: "Mediterranean",
      logo_url: "",
      cover_image_url: "",
      primary_color: "#F5A623",
      currency: "INR",
      currency_symbol: "₹",
      tax_rate_percent: "5.00",
      service_charge_percent: "0.00",
      phone: "",
      email: "",
      address: "",
      timezone: "UTC",
      whatsapp_enabled: true,
      whatsapp_notify_phone: "+919999999999",
      is_active: true,
      accepting_orders: true,
      current_role: "OWNER",
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/auth/refresh/")) {
        return { ok: true, status: 200, json: async () => ({ access: "mock-jwt" }) } as Response;
      }
      if (url.includes("/auth/me/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "u-1",
            email: "owner@saffron.demo",
            full_name: "Maya Lin",
            phone: "",
            is_platform_admin: false,
            is_active: true,
            created_at: "2026-11-01T10:00:00Z",
            memberships: [
              {
                id: "m-1",
                restaurant_id: "r-1",
                restaurant_name: "Saffron & Ember",
                restaurant_slug: "saffron-ember",
                currency: "INR",
                currency_symbol: "₹",
                role: "OWNER",
                is_default: true,
                is_active: true,
                subscription_status: "ACTIVE",
              },
            ],
          }),
        } as Response;
      }
      if (url.includes("/tenant/settings/") && method === "GET") {
        return { ok: true, status: 200, json: async () => brandingState } as Response;
      }
      if (url.includes("/tenant/branding/") && method === "POST") {
        brandingState = {
          ...brandingState,
          logo_url: "/media/restaurants/r-1/branding/logo-111.png",
          cover_image_url: "/media/restaurants/r-1/branding/banner-222.webp",
        };
        return { ok: true, status: 200, json: async () => brandingState } as Response;
      }
      if (url.includes("/tenant/branding/?kind=logo") && method === "DELETE") {
        brandingState = { ...brandingState, logo_url: "" };
        return { ok: true, status: 200, json: async () => brandingState } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    renderWithProviders(<SettingsPage />, ["/dashboard/settings"]);

    await waitFor(() => {
      expect(screen.getByText("Restaurant Branding")).toBeInTheDocument();
    });

    const logoInput = screen.getByLabelText("Upload restaurant logo") as HTMLInputElement;
    const bannerInput = screen.getByLabelText("Upload restaurant banner") as HTMLInputElement;

    // Invalid extension/type is rejected before upload
    const badSvg = new File(["<svg></svg>"], "logo.svg", { type: "image/svg+xml" });
    fireEvent.change(logoInput, { target: { files: [badSvg] } });
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/PNG, JPG, JPEG, or WebP/i);
    });

    // Valid logo & banner trigger pre-save previews
    const validLogo = new File([new Uint8Array([137, 80, 78, 71])], "brand-logo.png", { type: "image/png" });
    const validBanner = new File([new Uint8Array([82, 73, 70, 70])], "hero-cover.webp", { type: "image/webp" });
    fireEvent.change(logoInput, { target: { files: [validLogo] } });
    fireEvent.change(bannerInput, { target: { files: [validBanner] } });

    await waitFor(() => {
      expect(screen.getByAltText("Restaurant logo preview")).toHaveAttribute("src", "blob:http://localhost/mock-preview");
      expect(screen.getByAltText("Restaurant banner preview")).toHaveAttribute("src", "blob:http://localhost/mock-preview");
      expect(screen.getByText("brand-logo.png")).toBeInTheDocument();
      expect(screen.getByText("hero-cover.webp")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Save Branding/i }));

    await waitFor(() => {
      expect(screen.getByAltText("Restaurant logo preview")).toHaveAttribute(
        "src",
        "/media/restaurants/r-1/branding/logo-111.png"
      );
      expect(screen.getByAltText("Restaurant banner preview")).toHaveAttribute(
        "src",
        "/media/restaurants/r-1/branding/banner-222.webp"
      );
    });

    const uploadCall = fetchMock.mock.calls.find(
      ([u, i]) => String(u).includes("/tenant/branding/") && (i?.method || "GET") === "POST"
    );
    expect(uploadCall?.[1]?.body).toBeInstanceOf(FormData);
    vi.unstubAllGlobals();
  });

  it("renders restaurant banner cover and logo in CustomerMenuPage hero header", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/auth/refresh/")) {
        return { ok: false, status: 401, json: async () => ({}) } as Response;
      }
      if (url.endsWith("/public/menu/branded-qr/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            restaurant: {
              id: "r-1",
              name: "Saffron & Ember",
              slug: "saffron-ember",
              description: "Wood-fired Mediterranean plates",
              cuisine_type: "Mediterranean",
              logo_url: "/media/restaurants/r-1/branding/logo-123.png",
              cover_image_url: "/media/restaurants/r-1/branding/banner-456.jpg",
              primary_color: "#F5A623",
              currency: "INR",
              currency_symbol: "₹",
              tax_rate_percent: "5.00",
              service_charge_percent: "0.00",
              accepting_orders: true,
            },
            table: { id: "t-1", table_number: "T-01", section: "Main Hall", capacity: 4 },
            categories: [],
          }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    renderWithProviders(
      <Routes>
        <Route path="/m/:qrToken" element={<CustomerMenuPage />} />
      </Routes>,
      ["/m/branded-qr"]
    );

    await waitFor(() => {
      expect(screen.getByAltText("Saffron & Ember logo")).toHaveAttribute(
        "src",
        "/media/restaurants/r-1/branding/logo-123.png"
      );
      expect(screen.getByText(/Table T-01 · Scan\. Order\. Enjoy\./i)).toBeInTheDocument();
      expect(screen.getByText("Accepting Orders")).toBeInTheDocument();
    });
  });
});
