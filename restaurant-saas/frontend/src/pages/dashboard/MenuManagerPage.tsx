import { useCallback, useEffect, useState } from "react";
import { Edit3, Plus, SlidersHorizontal, Trash2, UtensilsCrossed } from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, EmptyState, Modal, SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import { formatMoney } from "../../lib/format";
import type { Category, DietaryType, MenuItem, PaginatedResponse } from "../../types";

export default function MenuManagerPage() {
  const { activeRestaurantId, activeMembership } = useAuth();
  const { showToast } = useToast();
  const role = activeMembership?.role;
  const symbol = activeMembership?.currency_symbol || "$";

  const canManage = role === "OWNER" || role === "MANAGER";
  const canToggleStock = canManage || role === "KITCHEN";

  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCat, setSelectedCat] = useState<string>("ALL");

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");

  // Item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemCategoryId, setItemCategoryId] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemPrice, setItemPrice] = useState("10.00");
  const [itemDiet, setItemDiet] = useState<DietaryType>("VEG");
  const [itemGF, setItemGF] = useState(false);
  const [itemSpicy, setItemSpicy] = useState(false);
  const [itemPrepMins, setItemPrepMins] = useState(15);
  const [itemImageUrl, setItemImageUrl] = useState("");

  // Addon editor modal
  const [addonItem, setAddonItem] = useState<MenuItem | null>(null);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupType, setNewGroupType] = useState<"SINGLE" | "MULTI">("SINGLE");
  const [newGroupRequired, setNewGroupRequired] = useState(false);
  const [newGroupMax, setNewGroupMax] = useState(1);
  const [optionInputs, setOptionInputs] = useState<Record<string, { name: string; price: string }>>({});

  const loadMenu = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const [catRes, itemRes] = await Promise.all([
        apiRequest<PaginatedResponse<Category>>("/menu/categories/?page_size=100"),
        apiRequest<PaginatedResponse<MenuItem>>("/menu/items/?page_size=100"),
      ]);
      setCategories(catRes.results);
      setItems(itemRes.results);
      setAddonItem((prev) => (prev ? itemRes.results.find((i) => i.id === prev.id) || null : null));
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load menu.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, showToast]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const openNewCategory = () => {
    setEditingCat(null);
    setCatName("");
    setCatDesc("");
    setCatModalOpen(true);
  };

  const openEditCategory = (c: Category) => {
    setEditingCat(c);
    setCatName(c.name);
    setCatDesc(c.description);
    setCatModalOpen(true);
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingCat) {
        await apiRequest(`/menu/categories/${editingCat.id}/`, {
          method: "PATCH",
          body: JSON.stringify({ name: catName, description: catDesc }),
        });
        showToast("Category updated", "success");
      } else {
        await apiRequest("/menu/categories/", {
          method: "POST",
          body: JSON.stringify({ name: catName, description: catDesc }),
        });
        showToast("Category created", "success");
      }
      setCatModalOpen(false);
      await loadMenu();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to save category.", "error");
    }
  };

  const deleteCategory = async (cat: Category) => {
    try {
      await apiRequest(`/menu/categories/${cat.id}/`, { method: "DELETE" });
      showToast(`Deleted ${cat.name}`, "info");
      await loadMenu();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not delete category.", "error");
    }
  };

  const openNewItem = () => {
    setEditingItem(null);
    setItemCategoryId(categories[0]?.id || "");
    setItemName("");
    setItemDesc("");
    setItemPrice("12.00");
    setItemDiet("VEG");
    setItemGF(false);
    setItemSpicy(false);
    setItemPrepMins(15);
    setItemImageUrl("");
    setItemModalOpen(true);
  };

  const openEditItem = (item: MenuItem) => {
    setEditingItem(item);
    setItemCategoryId(item.category);
    setItemName(item.name);
    setItemDesc(item.description);
    setItemPrice(item.price);
    setItemDiet(item.dietary_type);
    setItemGF(item.is_gluten_free);
    setItemSpicy(item.is_spicy);
    setItemPrepMins(item.prep_time_minutes);
    setItemImageUrl(item.image_url || "");
    setItemModalOpen(true);
  };

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const body = {
        category: itemCategoryId,
        name: itemName,
        description: itemDesc,
        price: itemPrice,
        image_url: itemImageUrl.trim(),
        dietary_type: itemDiet,
        is_gluten_free: itemGF,
        is_spicy: itemSpicy,
        prep_time_minutes: itemPrepMins,
      };
      if (editingItem) {
        await apiRequest(`/menu/items/${editingItem.id}/`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        showToast("Menu item updated", "success");
      } else {
        await apiRequest("/menu/items/", {
          method: "POST",
          body: JSON.stringify(body),
        });
        showToast("Menu item created", "success");
      }
      setItemModalOpen(false);
      await loadMenu();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to save item.", "error");
    }
  };

  const toggleAvailability = async (item: MenuItem) => {
    try {
      const updated = await apiRequest<MenuItem>(`/menu/items/${item.id}/toggle-availability/`, {
        method: "POST",
      });
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      showToast(`${updated.name} marked ${updated.is_available ? "Available" : "Sold Out"}`, "info");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to toggle availability.", "error");
    }
  };

  const deleteItem = async (item: MenuItem) => {
    try {
      await apiRequest(`/menu/items/${item.id}/`, { method: "DELETE" });
      showToast(`Deleted ${item.name}`, "info");
      await loadMenu();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not delete item.", "error");
    }
  };

  const createAddonGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addonItem || !newGroupName.trim()) return;
    try {
      await apiRequest("/menu/addon-groups/", {
        method: "POST",
        body: JSON.stringify({
          menu_item: addonItem.id,
          name: newGroupName.trim(),
          selection_type: newGroupType,
          is_required: newGroupRequired,
          min_select: newGroupRequired ? 1 : 0,
          max_select: newGroupType === "SINGLE" ? 1 : Math.max(1, newGroupMax),
        }),
      });
      setNewGroupName("");
      showToast("Addon group added", "success");
      await loadMenu();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to add group.", "error");
    }
  };

  const createAddonOption = async (groupId: string) => {
    const draft = optionInputs[groupId];
    if (!draft?.name?.trim()) return;
    try {
      await apiRequest("/menu/addon-options/", {
        method: "POST",
        body: JSON.stringify({
          group: groupId,
          name: draft.name.trim(),
          price_delta: draft.price || "0.00",
        }),
      });
      setOptionInputs((prev) => ({ ...prev, [groupId]: { name: "", price: "0.00" } }));
      showToast("Addon option added", "success");
      await loadMenu();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to add option.", "error");
    }
  };

  const visibleItems = items.filter((i) => selectedCat === "ALL" || i.category === selectedCat);

  return (
    <DashboardShell title="Menu & Addons" subtitle="Manage dish categories, pricing, dietary tags, and modifiers">
      <div style={{ display: "grid", gap: 20 }}>
        {canManage && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-secondary" onClick={openNewCategory}>
              <Plus size={16} />
              <span>Add Category</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={openNewItem}
              disabled={categories.length === 0}
            >
              <Plus size={16} />
              <span>Add Dish</span>
            </button>
          </div>
        )}

        {/* Categories strip */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn btn-sm ${selectedCat === "ALL" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setSelectedCat("ALL")}
          >
            All Dishes ({items.length})
          </button>
          {categories.map((cat) => (
            <div key={cat.id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <button
                type="button"
                className={`btn btn-sm ${selectedCat === cat.id ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setSelectedCat(cat.id)}
              >
                {cat.name} ({cat.items_count})
              </button>
              {canManage && (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => openEditCategory(cat)}
                    aria-label={`Edit ${cat.name}`}
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => deleteCategory(cat)}
                    aria-label={`Delete ${cat.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>

        {loading ? (
          <SkeletonList rows={4} height={90} />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed size={34} />}
            title="No menu dishes yet"
            description="Create a category and add dishes with optional add-on customization groups."
          />
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 270px), 1fr))", gap: 14 }}>
            {visibleItems.map((item) => (
              <div key={item.id} className="card" style={{ padding: 16, display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "1rem" }}>{item.name}</div>
                    <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      {item.category_name} · {item.prep_time_minutes} min
                    </div>
                  </div>
                  <span className="mono" style={{ fontWeight: 700, color: "var(--accent)" }}>
                    {formatMoney(item.price, symbol)}
                  </span>
                </div>

                {item.description && (
                  <p style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                    {item.description}
                  </p>
                )}

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <Badge tone={item.is_available ? "success" : "danger"}>
                    {item.is_available ? "Available" : "Sold Out"}
                  </Badge>
                  <Badge tone="neutral">{item.dietary_type}</Badge>
                  <Badge tone="info">{item.addon_groups.length} addon group(s)</Badge>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                  {canToggleStock && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleAvailability(item)}
                    >
                      {item.is_available ? "Mark Sold Out" : "Mark Available"}
                    </button>
                  )}
                  {canManage && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setAddonItem(item)}
                      >
                        <SlidersHorizontal size={13} />
                        <span>Addons</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => openEditItem(item)}
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: "var(--danger)" }}
                        onClick={() => deleteItem(item)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        title={editingCat ? "Edit Category" : "New Category"}
        onClose={() => setCatModalOpen(false)}
      >
        <form onSubmit={saveCategory} style={{ display: "grid", gap: 14 }}>
          <div>
            <label className="field-label" htmlFor="cat-name">Category Name</label>
            <input id="cat-name" className="input" required value={catName} onChange={(e) => setCatName(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="cat-desc">Description</label>
            <textarea id="cat-desc" className="textarea" rows={2} value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary">Save Category</button>
        </form>
      </Modal>

      {/* Item Modal */}
      <Modal
        open={itemModalOpen}
        title={editingItem ? "Edit Dish" : "New Dish"}
        onClose={() => setItemModalOpen(false)}
      >
        <form onSubmit={saveItem} style={{ display: "grid", gap: 12 }}>
          <div>
            <label className="field-label" htmlFor="item-cat">Category</label>
            <select id="item-cat" className="select" value={itemCategoryId} onChange={(e) => setItemCategoryId(e.target.value)} required>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="item-name">Dish Name</label>
            <input id="item-name" className="input" required value={itemName} onChange={(e) => setItemName(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="item-desc">Description</label>
            <textarea id="item-desc" className="textarea" rows={2} value={itemDesc} onChange={(e) => setItemDesc(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="item-image">Dish Photo URL (optional)</label>
            <input
              id="item-image"
              type="url"
              className="input"
              placeholder="https://images.unsplash.com/..."
              value={itemImageUrl}
              onChange={(e) => setItemImageUrl(e.target.value)}
            />
          </div>
          <div className="responsive-2col">
            <div>
              <label className="field-label" htmlFor="item-price">Price ({symbol})</label>
              <input id="item-price" type="number" step="0.01" min="0" className="input mono" required value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} />
            </div>
            <div>
              <label className="field-label" htmlFor="item-prep">Prep Time (mins)</label>
              <input id="item-prep" type="number" min="1" className="input mono" required value={itemPrepMins} onChange={(e) => setItemPrepMins(Number(e.target.value))} />
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="item-diet">Dietary Tag</label>
            <select id="item-diet" className="select" value={itemDiet} onChange={(e) => setItemDiet(e.target.value as DietaryType)}>
              <option value="VEG">Vegetarian</option>
              <option value="NON_VEG">Non-Vegetarian</option>
              <option value="VEGAN">Vegan</option>
            </select>
          </div>
          <div style={{ display: "flex", gap: 16 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={itemGF} onChange={(e) => setItemGF(e.target.checked)} />
              <span>Gluten-Free</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={itemSpicy} onChange={(e) => setItemSpicy(e.target.checked)} />
              <span>Spicy</span>
            </label>
          </div>
          <button type="submit" className="btn btn-primary" style={{ marginTop: 6 }}>Save Dish</button>
        </form>
      </Modal>

      {/* Addons Modal */}
      <Modal
        open={Boolean(addonItem)}
        title={addonItem ? `Addons for ${addonItem.name}` : ""}
        onClose={() => setAddonItem(null)}
        maxWidth={640}
      >
        {addonItem && (
          <div style={{ display: "grid", gap: 18 }}>
            <form onSubmit={createAddonGroup} style={{ display: "grid", gap: 10, padding: 14, background: "var(--bg-subtle)", borderRadius: 10 }}>
              <strong>Add Customization Group</strong>
              <div className="responsive-group-row">
                <input
                  className="input"
                  placeholder="Group name (e.g. Size, Toppings)"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  required
                />
                <select
                  className="select"
                  value={newGroupType}
                  onChange={(e) => setNewGroupType(e.target.value as "SINGLE" | "MULTI")}
                >
                  <option value="SINGLE">Single</option>
                  <option value="MULTI">Multi</option>
                </select>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.875rem" }}>
                  <input type="checkbox" checked={newGroupRequired} onChange={(e) => setNewGroupRequired(e.target.checked)} />
                  <span>Required</span>
                </label>
                {newGroupType === "MULTI" && (
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.875rem" }}>
                    <span>Max select:</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      className="input"
                      style={{ width: 70 }}
                      value={newGroupMax}
                      onChange={(e) => setNewGroupMax(Number(e.target.value))}
                    />
                  </label>
                )}
                <button type="submit" className="btn btn-primary btn-sm">Add Group</button>
              </div>
            </form>

            {addonItem.addon_groups.map((grp) => {
              const draft = optionInputs[grp.id] || { name: "", price: "0.00" };
              return (
                <div key={grp.id} className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <strong>{grp.name}</strong>
                      <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                        {grp.selection_type} · {grp.is_required ? "Required" : "Optional"} · min {grp.min_select} / max {grp.max_select}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "grid", gap: 6 }}>
                    {grp.options.map((opt) => (
                      <div key={opt.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.88rem", padding: "6px 10px", background: "var(--bg-subtle)", borderRadius: 6 }}>
                        <span>{opt.name}</span>
                        <span className="mono">+{formatMoney(opt.price_delta, symbol)}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input
                      className="input"
                      style={{ flex: "1 1 150px", minWidth: 0 }}
                      placeholder="Option name"
                      value={draft.name}
                      onChange={(e) =>
                        setOptionInputs((prev) => ({ ...prev, [grp.id]: { ...draft, name: e.target.value } }))
                      }
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="input mono"
                      style={{ flex: "0 1 100px", width: 100 }}
                      value={draft.price}
                      onChange={(e) =>
                        setOptionInputs((prev) => ({ ...prev, [grp.id]: { ...draft, price: e.target.value } }))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => createAddonOption(grp.id)}
                    >
                      Add
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
