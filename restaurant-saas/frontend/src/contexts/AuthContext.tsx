import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  apiRequest,
  getStoredRestaurantId,
  refreshAccessToken,
  setAccessToken,
  setActiveRestaurantId,
} from "../lib/api";
import type { UserMembership, UserProfile } from "../types";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  activeRestaurantId: string | null;
  activeMembership: UserMembership | null;
  login: (email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  switchRestaurant: (restaurantId: string) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function pickDefaultRestaurant(user: UserProfile | null): string | null {
  if (!user || !user.memberships.length) return null;
  const stored = getStoredRestaurantId();
  if (stored && user.memberships.some((m) => m.restaurant_id === stored)) {
    return stored;
  }
  const def = user.memberships.find((m) => m.is_default) || user.memberships[0];
  return def.restaurant_id;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeRestaurantId, setSelectedId] = useState<string | null>(null);

  const syncUser = useCallback((profile: UserProfile | null) => {
    setUser(profile);
    const chosen = pickDefaultRestaurant(profile);
    setSelectedId(chosen);
    setActiveRestaurantId(chosen);
  }, []);

  const refreshProfile = useCallback(async () => {
    const profile = await apiRequest<UserProfile>("/auth/me/", { skipTenantHeader: true });
    syncUser(profile);
  }, [syncUser]);

  useEffect(() => {
    let active = true;
    (async () => {
      const token = await refreshAccessToken();
      if (!active) return;
      if (token) {
        try {
          const profile = await apiRequest<UserProfile>("/auth/me/", { skipTenantHeader: true });
          if (active) syncUser(profile);
        } catch {
          setAccessToken(null);
          if (active) syncUser(null);
        }
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [syncUser]);

  const login = async (email: string, password: string) => {
    const data = await apiRequest<{ access: string; user: UserProfile }>("/auth/login/", {
      method: "POST",
      skipAuth: true,
      skipTenantHeader: true,
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(data.access);
    syncUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      await apiRequest("/auth/logout/", {
        method: "POST",
        skipAuth: true,
        skipTenantHeader: true,
      });
    } finally {
      setAccessToken(null);
      setActiveRestaurantId(null);
      setSelectedId(null);
      setUser(null);
    }
  };

  const switchRestaurant = (restaurantId: string) => {
    setSelectedId(restaurantId);
    setActiveRestaurantId(restaurantId);
  };

  const activeMembership =
    user?.memberships.find((m) => m.restaurant_id === activeRestaurantId) || null;

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        activeRestaurantId,
        activeMembership,
        login,
        logout,
        refreshProfile,
        switchRestaurant,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
