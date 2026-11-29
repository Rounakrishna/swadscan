import { useEffect, useRef, useState } from "react";
import { getAccessToken, WS_BASE_URL } from "../lib/api";
import type { Order } from "../types";

export type SocketStatus = "connecting" | "live" | "reconnecting" | "offline";

interface UseOrderSocketOptions {
  path: string | null;
  requireAuth?: boolean;
  onOrderEvent: (event: string, order: Order) => void;
}

export function useOrderSocket({
  path,
  requireAuth = true,
  onOrderEvent,
}: UseOrderSocketOptions) {
  const [status, setStatus] = useState<SocketStatus>(path ? "connecting" : "offline");
  const callbackRef = useRef(onOrderEvent);
  callbackRef.current = onOrderEvent;

  useEffect(() => {
    if (!path || typeof WebSocket === "undefined") {
      setStatus("offline");
      return;
    }

    const token = getAccessToken();
    if (requireAuth && !token) {
      setStatus("offline");
      return;
    }

    let ws: WebSocket | null = null;
    let closedByUser = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closedByUser) return;
      const sep = path.includes("?") ? "&" : "?";
      const currentToken = getAccessToken();
      const url =
        requireAuth && currentToken
          ? `${WS_BASE_URL}${path}${sep}token=${encodeURIComponent(currentToken)}`
          : `${WS_BASE_URL}${path}`;

      setStatus(attempt === 0 ? "connecting" : "reconnecting");
      try {
        ws = new WebSocket(url);
      } catch {
        setStatus("offline");
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        setStatus("live");
      };

      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          if (
            (data.event === "order.created" || data.event === "order.updated") &&
            data.order
          ) {
            callbackRef.current(data.event, data.order as Order);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        if (closedByUser) return;
        attempt += 1;
        setStatus("reconnecting");
        const delay = Math.min(10000, 1000 * 2 ** Math.min(attempt, 4));
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [path, requireAuth]);

  return { status };
}
