import { useEffect, useId, useRef, useState } from "react";
import { Image as ImageIcon, RotateCcw, Save, Trash2, Upload } from "lucide-react";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest, resolveMediaUrl } from "../../lib/api";
import type { RestaurantSettings } from "../../types";
import { Badge } from "../ui/Primitives";

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const ALLOWED_EXT_RE = /\.(png|jpe?g|webp)$/i;
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_BANNER_BYTES = 5 * 1024 * 1024;

interface Props {
  settings: RestaurantSettings;
  canEdit: boolean;
  onUpdated: (next: RestaurantSettings) => void;
}

function validateBrandingFile(file: File, kind: "logo" | "banner"): string | null {
  const label = kind === "logo" ? "Logo" : "Banner";
  const maxBytes = kind === "logo" ? MAX_LOGO_BYTES : MAX_BANNER_BYTES;
  const maxMb = maxBytes / (1024 * 1024);

  const hasValidType = file.type ? ALLOWED_TYPES.has(file.type.toLowerCase()) : false;
  const hasValidExt = ALLOWED_EXT_RE.test(file.name || "");
  if (!hasValidType && !hasValidExt) {
    return `${label} must be a PNG, JPG, JPEG, or WebP image.`;
  }
  if (file.type && !hasValidType) {
    return `${label} must be a PNG, JPG, JPEG, or WebP image.`;
  }
  if (!file.type && !hasValidExt) {
    return `${label} filename must end in .png, .jpg, .jpeg, or .webp.`;
  }
  if (file.size <= 0) {
    return `${label} file cannot be empty.`;
  }
  if (file.size > maxBytes) {
    return `${label} file size must be ${maxMb} MB or smaller.`;
  }
  return null;
}

export function RestaurantBrandingSection({ settings, canEdit, onUpdated }: Props) {
  const { showToast } = useToast();
  const logoInputId = useId();
  const bannerInputId = useId();
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string>("");
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string>("");
  const [logoError, setLogoError] = useState<string>("");
  const [bannerError, setBannerError] = useState<string>("");
  const [logoBroken, setLogoBroken] = useState(false);
  const [bannerBroken, setBannerBroken] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removingKind, setRemovingKind] = useState<"logo" | "banner" | null>(null);

  useEffect(() => {
    setLogoBroken(false);
  }, [settings.logo_url, logoPreviewUrl]);

  useEffect(() => {
    setBannerBroken(false);
  }, [settings.cover_image_url, bannerPreviewUrl]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl.startsWith("blob:")) URL.revokeObjectURL(logoPreviewUrl);
    };
  }, [logoPreviewUrl]);

  useEffect(() => {
    return () => {
      if (bannerPreviewUrl.startsWith("blob:")) URL.revokeObjectURL(bannerPreviewUrl);
    };
  }, [bannerPreviewUrl]);

  const savedLogoSrc = resolveMediaUrl(settings.logo_url);
  const savedBannerSrc = resolveMediaUrl(settings.cover_image_url);
  const displayedLogoSrc = logoPreviewUrl || savedLogoSrc;
  const displayedBannerSrc = bannerPreviewUrl || savedBannerSrc;

  const handleSelectFile = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: "logo" | "banner"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validationErr = validateBrandingFile(file, kind);
    if (validationErr) {
      if (kind === "logo") {
        setLogoError(validationErr);
      } else {
        setBannerError(validationErr);
      }
      showToast(validationErr, "error");
      e.target.value = "";
      return;
    }

    const nextPreview = URL.createObjectURL(file);
    if (kind === "logo") {
      setLogoError("");
      setLogoFile(file);
      setLogoPreviewUrl((prev) => {
        if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
        return nextPreview;
      });
    } else {
      setBannerError("");
      setBannerFile(file);
      setBannerPreviewUrl((prev) => {
        if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
        return nextPreview;
      });
    }
  };

  const clearPending = (kind: "logo" | "banner") => {
    if (kind === "logo") {
      setLogoFile(null);
      setLogoError("");
      setLogoPreviewUrl((prev) => {
        if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
        return "";
      });
      if (logoInputRef.current) logoInputRef.current.value = "";
    } else {
      setBannerFile(null);
      setBannerError("");
      setBannerPreviewUrl((prev) => {
        if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
        return "";
      });
      if (bannerInputRef.current) bannerInputRef.current.value = "";
    }
  };

  const handleSaveBranding = async () => {
    if (!logoFile && !bannerFile) return;
    setUploading(true);
    setLogoError("");
    setBannerError("");
    try {
      const payload = new FormData();
      if (logoFile) payload.append("logo", logoFile);
      if (bannerFile) payload.append("banner", bannerFile);

      const updated = await apiRequest<RestaurantSettings>("/tenant/branding/", {
        method: "POST",
        body: payload,
      });
      onUpdated(updated);
      clearPending("logo");
      clearPending("banner");
      showToast("Restaurant branding saved", "success");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Could not upload branding images.";
      if (logoFile && !bannerFile) setLogoError(msg);
      if (bannerFile && !logoFile) setBannerError(msg);
      showToast(msg, "error");
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveSaved = async (kind: "logo" | "banner") => {
    setRemovingKind(kind);
    try {
      const updated = await apiRequest<RestaurantSettings>(`/tenant/branding/?kind=${kind}`, {
        method: "DELETE",
      });
      onUpdated(updated);
      clearPending(kind);
      showToast(kind === "logo" ? "Restaurant logo removed" : "Restaurant banner removed", "info");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not remove branding image.", "error");
    } finally {
      setRemovingKind(null);
    }
  };

  const hasPendingChanges = Boolean(logoFile || bannerFile);

  return (
    <section className="card" style={{ padding: 22, display: "grid", gap: 18 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: "var(--accent-soft)",
              color: "var(--accent)",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            <ImageIcon size={18} />
          </div>
          <div>
            <h2 style={{ fontSize: "1.1rem" }}>Restaurant Branding</h2>
            <p style={{ fontSize: "0.84rem", color: "var(--text-secondary)", marginTop: 2 }}>
              Customize the logo and cover banner displayed on your customer-facing QR menu.
            </p>
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!hasPendingChanges || uploading || removingKind !== null}
            onClick={handleSaveBranding}
          >
            <Save size={15} />
            <span>{uploading ? "Uploading..." : "Save Branding"}</span>
          </button>
        )}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))",
          gap: 16,
        }}
      >
        {/* Restaurant Logo Uploader */}
        <div
          style={{
            border: "1px solid var(--border-color)",
            borderRadius: "var(--radius-md)",
            padding: 16,
            background: "var(--bg-subtle)",
            display: "grid",
            gap: 12,
            alignContent: "space-between",
          }}
        >
          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>1. Restaurant Logo</span>
              <Badge tone={logoFile ? "accent" : savedLogoSrc ? "success" : "neutral"}>
                {logoFile ? "Preview Ready" : savedLogoSrc ? "Saved" : "Optional"}
              </Badge>
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
              Shown cleanly alongside your restaurant title without cropping. PNG, JPG, JPEG, WebP up to 2 MB.
            </p>

            <div
              style={{
                height: 152,
                width: "100%",
                borderRadius: 12,
                border: "1px dashed var(--border-strong)",
                background: "var(--bg-surface)",
                display: "grid",
                placeItems: "center",
                padding: 16,
                overflow: "hidden",
              }}
            >
              {displayedLogoSrc && !logoBroken ? (
                <img
                  src={displayedLogoSrc}
                  alt="Restaurant logo preview"
                  onError={() => setLogoBroken(true)}
                  style={{
                    maxWidth: "100%",
                    maxHeight: 116,
                    width: "auto",
                    height: "auto",
                    objectFit: "contain",
                    display: "block",
                    borderRadius: 8,
                  }}
                />
              ) : (
                <div style={{ textAlign: "center", color: "var(--text-muted)", display: "grid", gap: 6, justifyItems: "center" }}>
                  <ImageIcon size={26} />
                  <span style={{ fontSize: "0.8rem" }}>No logo uploaded yet</span>
                </div>
              )}
            </div>

            {logoFile && (
              <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                Selected: <strong className="mono">{logoFile.name}</strong> ·{" "}
                {(logoFile.size / 1024).toFixed(0)} KB — click <strong>Save Branding</strong> to apply.
              </div>
            )}

            {logoError && (
              <div role="alert" style={{ fontSize: "0.8rem", color: "var(--danger)", fontWeight: 600 }}>
                {logoError}
              </div>
            )}
          </div>

          {canEdit && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input
                ref={logoInputRef}
                id={logoInputId}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={(e) => handleSelectFile(e, "logo")}
                style={{
                  position: "absolute",
                  width: 1,
                  height: 1,
                  opacity: 0,
                  overflow: "hidden",
                  pointerEvents: "none",
                }}
                aria-label="Upload restaurant logo"
              />
              <label
                htmlFor={logoInputId}
                className="btn btn-secondary btn-sm"
                style={{ cursor: "pointer" }}
              >
                <Upload size={14} />
                <span>{savedLogoSrc || logoFile ? "Replace Logo" : "Upload Logo"}</span>
              </label>
              {logoFile && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => clearPending("logo")}
                >
                  <RotateCcw size={13} />
                  <span>Discard</span>
                </button>
              )}
              {savedLogoSrc && !logoFile && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: "var(--danger)" }}
                  disabled={removingKind !== null}
                  onClick={() => handleRemoveSaved("logo")}
                >
                  <Trash2 size={13} />
                  <span>{removingKind === "logo" ? "Removing..." : "Remove"}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Restaurant Banner Uploader */}
        <div
          style={{
            border: "1px solid var(--border-color)",
            borderRadius: "var(--radius-md)",
            padding: 16,
            background: "var(--bg-subtle)",
            display: "grid",
            gap: 12,
            alignContent: "space-between",
          }}
        >
          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>2. Restaurant Banner</span>
              <Badge tone={bannerFile ? "accent" : savedBannerSrc ? "success" : "neutral"}>
                {bannerFile ? "Preview Ready" : savedBannerSrc ? "Saved" : "Default Dark"}
              </Badge>
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
              Covers the QR menu header card behind a readable dark gradient. Recommended 16:9 wide ratio · PNG, JPG, JPEG, WebP up to 5 MB.
            </p>

            <div
              style={{
                width: "100%",
                aspectRatio: "16 / 9",
                maxHeight: 170,
                borderRadius: 12,
                border: "1px dashed var(--border-strong)",
                background: "linear-gradient(135deg, #151515 0%, #222222 100%)",
                position: "relative",
                overflow: "hidden",
                display: "grid",
                placeItems: "center",
              }}
            >
              {displayedBannerSrc && !bannerBroken ? (
                <>
                  <img
                    src={displayedBannerSrc}
                    alt="Restaurant banner preview"
                    onError={() => setBannerBroken(true)}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background:
                        "linear-gradient(180deg, rgba(15,15,16,0.35) 0%, rgba(15,15,16,0.78) 100%)",
                      display: "flex",
                      alignItems: "flex-end",
                      padding: "10px 14px",
                    }}
                  >
                    <span style={{ color: "#FFFFFF", fontWeight: 700, fontSize: "0.86rem" }}>
                      {settings.name}
                    </span>
                  </div>
                </>
              ) : (
                <div style={{ textAlign: "center", color: "#A1A1AA", display: "grid", gap: 6, justifyItems: "center", padding: 12 }}>
                  <ImageIcon size={24} />
                  <span style={{ fontSize: "0.78rem" }}>Recommended 16:9 wide cover image</span>
                </div>
              )}
            </div>

            {bannerFile && (
              <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                Selected: <strong className="mono">{bannerFile.name}</strong> ·{" "}
                {(bannerFile.size / 1024).toFixed(0)} KB — click <strong>Save Branding</strong> to apply.
              </div>
            )}

            {bannerError && (
              <div role="alert" style={{ fontSize: "0.8rem", color: "var(--danger)", fontWeight: 600 }}>
                {bannerError}
              </div>
            )}
          </div>

          {canEdit && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input
                ref={bannerInputRef}
                id={bannerInputId}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={(e) => handleSelectFile(e, "banner")}
                style={{
                  position: "absolute",
                  width: 1,
                  height: 1,
                  opacity: 0,
                  overflow: "hidden",
                  pointerEvents: "none",
                }}
                aria-label="Upload restaurant banner"
              />
              <label
                htmlFor={bannerInputId}
                className="btn btn-secondary btn-sm"
                style={{ cursor: "pointer" }}
              >
                <Upload size={14} />
                <span>{savedBannerSrc || bannerFile ? "Replace Banner" : "Upload Banner"}</span>
              </label>
              {bannerFile && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => clearPending("banner")}
                >
                  <RotateCcw size={13} />
                  <span>Discard</span>
                </button>
              )}
              {savedBannerSrc && !bannerFile && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: "var(--danger)" }}
                  disabled={removingKind !== null}
                  onClick={() => handleRemoveSaved("banner")}
                >
                  <Trash2 size={13} />
                  <span>{removingKind === "banner" ? "Removing..." : "Remove"}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
