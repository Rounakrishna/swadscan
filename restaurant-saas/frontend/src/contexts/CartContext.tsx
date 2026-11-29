import { createContext, useContext, useEffect, useState } from "react";
import type { AddonOption, MenuItem } from "../types";

export interface CartLine {
  lineKey: string;
  menuItem: MenuItem;
  selectedOptions: AddonOption[];
  quantity: number;
  notes: string;
}

interface CartContextValue {
  lines: CartLine[];
  totalItems: number;
  estimatedSubtotal: number;
  setQrScope: (qrToken: string) => void;
  addLine: (menuItem: MenuItem, selectedOptions: AddonOption[], quantity: number, notes: string) => void;
  updateQuantity: (lineKey: string, quantity: number) => void;
  removeLine: (lineKey: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

function computeLineKey(itemId: string, options: AddonOption[], notes: string): string {
  const optIds = options
    .map((o) => o.id)
    .sort()
    .join(",");
  return `${itemId}::${optIds}::${notes.trim()}`;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [qrScope, setQrScopeState] = useState<string>("");
  const [lines, setLines] = useState<CartLine[]>([]);

  const setQrScope = (qrToken: string) => {
    setQrScopeState(qrToken);
  };

  useEffect(() => {
    if (!qrScope) return;
    try {
      const raw = localStorage.getItem(`dinepulse_cart_${qrScope}`);
      setLines(raw ? (JSON.parse(raw) as CartLine[]) : []);
    } catch {
      setLines([]);
    }
  }, [qrScope]);

  useEffect(() => {
    if (!qrScope) return;
    localStorage.setItem(`dinepulse_cart_${qrScope}`, JSON.stringify(lines));
  }, [qrScope, lines]);

  const addLine = (
    menuItem: MenuItem,
    selectedOptions: AddonOption[],
    quantity: number,
    notes: string
  ) => {
    const lineKey = computeLineKey(menuItem.id, selectedOptions, notes);
    setLines((prev) => {
      const existing = prev.find((l) => l.lineKey === lineKey);
      if (existing) {
        return prev.map((l) =>
          l.lineKey === lineKey ? { ...l, quantity: l.quantity + quantity } : l
        );
      }
      return [...prev, { lineKey, menuItem, selectedOptions, quantity, notes }];
    });
  };

  const updateQuantity = (lineKey: string, quantity: number) => {
    if (quantity <= 0) {
      setLines((prev) => prev.filter((l) => l.lineKey !== lineKey));
      return;
    }
    setLines((prev) =>
      prev.map((l) => (l.lineKey === lineKey ? { ...l, quantity } : l))
    );
  };

  const removeLine = (lineKey: string) => {
    setLines((prev) => prev.filter((l) => l.lineKey !== lineKey));
  };

  const clearCart = () => {
    setLines([]);
    if (qrScope) {
      localStorage.removeItem(`dinepulse_cart_${qrScope}`);
    }
  };

  const totalItems = lines.reduce((sum, l) => sum + l.quantity, 0);
  const estimatedSubtotal = lines.reduce((sum, l) => {
    const base = parseFloat(l.menuItem.price || "0");
    const addons = l.selectedOptions.reduce((a, o) => a + parseFloat(o.price_delta || "0"), 0);
    return sum + (base + addons) * l.quantity;
  }, 0);

  return (
    <CartContext.Provider
      value={{
        lines,
        totalItems,
        estimatedSubtotal,
        setQrScope,
        addLine,
        updateQuantity,
        removeLine,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
