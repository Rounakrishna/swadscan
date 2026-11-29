export function formatMoney(amount: string | number, symbol = "$"): string {
  const numeric = typeof amount === "number" ? amount : parseFloat(amount || "0");
  if (Number.isNaN(numeric)) return `${symbol}0.00`;
  return `${symbol}${numeric.toFixed(2)}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getElapsedMinutes(iso: string): number {
  const created = new Date(iso).getTime();
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.floor((Date.now() - created) / 60000));
}

export function formatElapsed(iso: string): string {
  const mins = getElapsedMinutes(iso);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hrs}h ${rem}m`;
}
