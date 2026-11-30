export function SwadScanIcon({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <rect width="128" height="128" rx="30" fill="#151515" />
      <rect
        x="2"
        y="2"
        width="124"
        height="124"
        rx="28"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="2"
      />
      <path d="M26 46V35C26 30.03 30.03 26 35 26H46" stroke="#F5A623" strokeWidth="8.5" strokeLinecap="round" />
      <path d="M82 26H93C97.97 26 102 30.03 102 35V46" stroke="#F5A623" strokeWidth="8.5" strokeLinecap="round" />
      <path d="M26 82V93C26 97.97 30.03 102 35 102H46" stroke="#F5A623" strokeWidth="8.5" strokeLinecap="round" />
      <path d="M102 82V93C102 97.97 97.97 102 93 102H82" stroke="#F5A623" strokeWidth="8.5" strokeLinecap="round" />
      <path d="M58 44C56.2 38.5 60.8 35.2 59 29.5" stroke="#FFFFFF" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M70 43.5C68.2 38.5 72.2 35.5 70.5 30.5" stroke="#FFFFFF" strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="64" cy="52" r="4" fill="#FFFFFF" />
      <path d="M38 80C38 64.5 49.6 54 64 54C78.4 54 90 64.5 90 80" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
      <rect x="33" y="79" width="62" height="8" rx="4" fill="#F5A623" />
    </svg>
  );
}

export function SwadScanLogo({
  size = "md",
  tone = "auto",
  showTagline = false,
}: {
  size?: "sm" | "md" | "lg";
  tone?: "auto" | "dark" | "light";
  showTagline?: boolean;
}) {
  const iconPx = size === "sm" ? 30 : size === "lg" ? 42 : 36;
  const wordSize = size === "sm" ? "1.02rem" : size === "lg" ? "1.45rem" : "1.18rem";
  const swadColor =
    tone === "dark" ? "#FFFFFF" : tone === "light" ? "#151515" : "var(--text-primary)";

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: size === "lg" ? 12 : 10 }}>
      <SwadScanIcon size={iconPx} />
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: wordSize,
            letterSpacing: "-0.03em",
          }}
        >
          <span style={{ color: swadColor }}>Swad</span>
          <span style={{ color: "#F5A623" }}>Scan</span>
        </span>
        {showTagline && (
          <span
            style={{
              fontSize: "0.72rem",
              fontWeight: 600,
              color: tone === "dark" ? "#C7C7CC" : "var(--text-muted)",
              marginTop: 2,
              letterSpacing: "0.01em",
            }}
          >
            Scan. Order. Enjoy.
          </span>
        )}
      </div>
    </div>
  );
}
