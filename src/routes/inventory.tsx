import { toast } from "sonner";
import { EmptyState } from "@/components/kitchen/empty-state";
import { BoardReturn, boardReturnSearch } from "@/components/kitchen/board-return";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useKitchen, useWeeklyPurchasing } from "@/lib/kitchen/store";
import { PageHeader } from "@/components/kitchen/app-shell";
import { Tag } from "@/components/kitchen/agents";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Plus, Pencil, Trash2, Search, ShoppingCart, CalendarRange } from "lucide-react";
import { StockOrderDialog } from "@/components/kitchen/stock-order-dialog";
import { stockOrderEstimate } from "@/lib/kitchen/stock-orders";
import { InventoryOrders } from "@/components/kitchen/inventory-orders";
import { dateKey, dayAt } from "@/lib/kitchen/schedule";
import { useState } from "react";
import { IngredientEditDialog } from "@/components/kitchen/ingredient-edit-dialog";
import { IngredientPhoto } from "@/components/kitchen/ingredient-photo";
import { FOOD_CATEGORIES, ingredientCategory, matchesIngredientSearch } from "@/lib/kitchen/inventory-catalog";
import type { Ingredient } from "@/lib/kitchen/types";
import { DISHES } from "@/lib/kitchen/data";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/inventory")({
  validateSearch: (search: Record<string, unknown>): { view?: "stock" | "alerts" | "delivered" | "incoming"; fromBoard?: string } => ({ ...boardReturnSearch(search), ...(search["view"] === "stock" || search["view"] === "alerts" || search["view"] === "delivered" || search["view"] === "incoming" ? { view: search["view"] } : {}) }),
  head: () => ({
    meta: [
      { title: "Inventory · NutriSync" },
      { name: "description", content: "Seven- and fourteen-day ingredient forecasts, delivery risks and incoming kitchen orders." },
      { property: "og:title", content: "Inventory · NutriSync" },
      { property: "og:description", content: "Plan ingredient purchases ahead of service and track incoming deliveries." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: InventoryPage,
});

function InventoryPage() {
  const { state, analysis, dispatch } = useKitchen();
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<string>("All");
  const { view = "stock" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setView = (view: "stock" | "alerts" | "delivered" | "incoming") => {
    if (view === "alerts") setTab("All");
    navigate({ search: (prev) => ({ ...prev, view }) });
  };
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [ordering, setOrdering] = useState<Ingredient | null>(null);
  const [deleting, setDeleting] = useState<Ingredient | null>(null);
  const [query, setQuery] = useState("");
  const purchasingWeeks = useWeeklyPurchasing().filter((w) => !w.invalidated && (w.proposals.length > 0 || w.state === "ready-to-confirm"));
  const forecast = analysis.forecast;
  const horizon = state.purchaseHorizonDays ?? 7;
  const incoming = (state.orders ?? []).filter((order) => order.status === "incoming");
  const today = dateKey(dayAt(0));
  const dateLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const rows = state.ingredients.filter((i) => matchesIngredientSearch(i, query)).sort((a, b) => {
    const r = (i: typeof a) => (forecast?.demand[i.id] ?? 0) / Math.max(0.01, i.stock + i.onOrder);
    return r(b) - r(a);
  });

  const alertRows = rows.filter((i) => Boolean(forecast?.firstShortDate[i.id]) || (stockOrderEstimate(state, i.id, forecast?.demand[i.id] ?? 0)?.qty ?? 0) > 0);
  const viewRows = view === "alerts" ? alertRows : rows;
  const displayedRowCount = tab === "All" ? viewRows.length : viewRows.filter((i) => ingredientCategory(i) === tab).length;

  return (
    <>
      <BoardReturn />
      <PageHeader title="Inventory"><div className="flex flex-wrap gap-2"><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="Search ingredients" placeholder="Search ingredients or vendors" value={query} onChange={(e) => setQuery(e.target.value)} className="w-64 pl-9" /></div><Button onClick={() => setAdding(true)}><Plus />Add New</Button></div></PageHeader>

      <div role="tablist" aria-label="Inventory views" className="inventory-view-tabs mb-6 flex flex-wrap gap-2 border-b pb-3">
        {([{ id: "stock", label: "Food stock" }, { id: "alerts", label: "Stock alert" }, { id: "delivered", label: "Delivered orders" }, { id: "incoming", label: "Incoming orders" }] as const).map((item) => <Button key={item.id} role="tab" aria-selected={view === item.id} variant={view === item.id ? "default" : "ghost"} onClick={() => setView(item.id)}>{item.label}{item.id === "alerts" && <span className="-ml-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs text-destructive">{alertRows.length}</span>}</Button>)}
      </div>
      {view === "delivered" || view === "incoming" ? <InventoryOrders key={view} mode={view} /> : <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b pb-5">
        <div>
          <div className="mb-2 text-sm font-semibold">Consumption forecast</div>
          <div className="flex flex-wrap gap-3" role="tablist" aria-label="Forecast period">
            {([7, 14] as const).map((days) => {
              const selected = horizon === days;
              const range = `${dateLabel(today)} – ${dateLabel(dateKey(dayAt(days - 1)))}`;
              return <Button key={days} role="tab" aria-selected={selected} aria-label={`${days} days: ${range}`} variant={selected ? "default" : "outline"} onClick={() => dispatch({ type: "setHorizon", days })} className={cn("h-auto min-w-52 items-start justify-start gap-3 rounded-lg px-4 py-3 text-left", !selected && "border-primary/25 bg-card hover:border-primary/50")}>
                <CalendarRange className="mt-0.5 h-5 w-5" aria-hidden="true" />
                <span className="flex flex-col gap-0.5"><span className="text-base font-semibold">{days} days</span><span className={cn("text-sm font-medium", selected ? "text-primary-foreground/90" : "text-muted-foreground")}>{range}</span></span>
              </Button>;
            })}
          </div>
        </div>
        <label className="text-sm font-medium">Supplier lead time
          <div className="mt-2 flex items-center gap-2"><Input aria-label="Supplier lead time" type="number" min={1} max={14} value={state.leadTimeDays ?? 2} onChange={(e) => dispatch({ type: "setLeadTime", days: Number(e.target.value) })} className="w-20 bg-background" /><span className="text-muted-foreground">days</span></div>
        </label>
      </div>

      {(forecast?.unresolved ?? 0) > 0 && <div className="mb-5 border-l-4 border-warning bg-warning-soft p-4 text-sm">{forecast?.unresolved} resident-meal conflicts have no safe alternative on file in this period. Forecast is provisional until staff resolve them.</div>}

      {purchasingWeeks.length > 0 && <section aria-label="Purchasing by service week" className="mb-6 border-y py-4">
        <h2 className="mb-3 text-lg font-semibold">Purchasing by service week</h2>
        <div className="divide-y">{purchasingWeeks.map((w) => <div key={w.weekId} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="text-sm"><div className="font-semibold">{dateLabel(w.startDate)} – {dateLabel(w.endDate)}</div><div className="text-muted-foreground">{w.proposals.length} orders to approve · ${w.total.toFixed(2)}{w.state === "ready-to-confirm" && " · Ready to confirm"}</div></div>
          <Button asChild variant="outline"><Link to="/approvals" search={{ kind: "purchase", fromInventory: view, week: w.startDate }}>Review orders</Link></Button>
        </div>)}</div>
      </section>}

      <div role="tablist" aria-label="Ingredient sections" className="ingredient-section-tabs sticky top-0 z-10 -mx-1 mb-6 flex flex-wrap gap-2 bg-background/95 px-1 py-3 backdrop-blur">
        {["All", ...FOOD_CATEGORIES].map((c) => { const sourceRows = view === "alerts" ? alertRows : rows; const n = c === "All" ? sourceRows.length : sourceRows.filter((i) => ingredientCategory(i) === c).length; if (c !== "All" && !n) return null; return <Button key={c} role="tab" aria-selected={tab === c} onClick={() => setTab(c)} variant={tab === c ? "default" : "outline"}>{c} <span className="ml-1">{n}</span></Button>; })}
      </div>
      <p aria-live="polite" className="-mt-3 mb-5 text-sm text-muted-foreground">Showing all {displayedRowCount} ingredient{displayedRowCount === 1 ? "" : "s"} in this view.</p>
      {FOOD_CATEGORIES.filter((c) => tab === "All" || c === tab).map((category) => { const categoryRows = (view === "alerts" ? alertRows : rows).filter((i) => ingredientCategory(i) === category); if (!categoryRows.length) return null; return <section key={category} aria-label={category} className="mb-8"><h2 className="mb-3 font-display text-xl font-semibold">{category} <span className="ml-2 text-sm font-normal text-muted-foreground">{categoryRows.length}</span></h2><div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr><th className="px-4 py-3">Ingredient</th><th className="px-4 py-3">In stock</th><th className="px-4 py-3">On order</th><th className="px-4 py-3">{horizon}-day consumption</th><th className="w-44 px-4 py-3">First shortage</th><th className="px-4 py-3">Vendor</th><th className="relative px-4 py-3"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody className="divide-y">
            {categoryRows.map((i) => {
              const need = forecast?.demand[i.id] ?? 0;
              const shortageDate = forecast?.firstShortDate[i.id];
              const deliveries = incoming.filter((order) => order.lines.some((line) => line.ingredientId === i.id));
              return (
                <tr key={i.id}>
                  <td className="px-4 py-3 font-medium"><div className="flex items-center gap-3"><IngredientPhoto ingredient={i} /><span>{i.name}</span></div></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span>{i.stock}</span>
                      <span className="text-xs text-muted-foreground">{i.unit}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">{i.onOrder ? <><Tag tone="ok">+{Math.round(i.onOrder * 100) / 100} {i.unit}</Tag><div className="mt-1 text-xs text-muted-foreground">{deliveries.length ? deliveries.map((order) => `Due ${dateLabel(order.deliveryDate)}`).join(" · ") : "Delivery date unconfirmed"}</div></> : <span className="text-xs text-muted-foreground">Not ordered</span>}</td>
                  <td className="px-4 py-3">{need ? `${need} ${i.unit}` : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-4 py-3">
                    {shortageDate ? <div className={cn("text-xs font-semibold", shortageDate <= dateKey(dayAt(state.leadTimeDays ?? 2)) ? "text-destructive" : "text-warning")}><div>{shortageDate === today ? "Today" : dateLabel(shortageDate)}</div><div className="mt-1 font-normal">{shortageDate <= dateKey(dayAt(state.leadTimeDays ?? 2)) ? "Inside lead time" : "Order ahead"}</div></div> : <Tag tone="ok">Covered</Tag>}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{i.vendor}</td><td className="px-3 py-3"><div className="flex gap-1">{view === "alerts" && <Button size="sm" variant="outline" onClick={() => setOrdering(i)}><ShoppingCart />Order</Button>}<Button size="icon" variant="ghost" aria-label={`Edit ${i.name}`} title={`Edit ${i.name}`} onClick={() => setEditing(i)}><Pencil /></Button><Button size="icon" variant="ghost" className="text-destructive" aria-label={`Delete ${i.name}`} title={`Delete ${i.name}`} onClick={() => setDeleting(i)}><Trash2 /></Button></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div></section>; })}
      {view === "alerts" && !alertRows.length && rows.length > 0 && <EmptyState tone="clear" title="No stock alerts" description="Current stock and incoming orders cover every planned meal in this forecast period." />}
      {!rows.length && (query.trim()
        ? <EmptyState title={`No ingredients match “${query.trim()}”`} description="Your search is hiding the ingredient list."><Button size="sm" variant="outline" onClick={() => setQuery("")}>Clear search</Button></EmptyState>
        : <EmptyState title="No ingredients yet" description="Add ingredients so stock can be compared with planned meals." />)}
      <p className="mt-3 text-xs text-muted-foreground">Estimate from the sample rotating menu, including dietary alternatives. Today's consumption is included. Incoming stock counts only from its expected delivery date; available stock changes when a delivery is received.</p>
      </>}
      {ordering && <StockOrderDialog ingredient={ordering} demand={forecast?.demand[ordering.id] ?? 0} shortageDate={forecast?.firstShortDate[ordering.id]} onClose={() => setOrdering(null)} />}
      {(adding || editing) && <IngredientEditDialog {...(editing ? { ingredient: editing } : {})} onClose={() => { setAdding(false); setEditing(null); }} />}
      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}><AlertDialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg"><AlertDialogHeader><AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle><AlertDialogDescription>This removes this inventory item and its order lines. This cannot be undone.{deleting && DISHES.some((d) => d.ingredients.some((i) => i.id === deleting.id)) && " Meals still require this ingredient; it will be flagged as missing until you add it again or change the menu."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction asChild><Button variant="destructive" onClick={() => { if (!deleting) return; dispatch({ type: "deleteIngredient", id: deleting.id }); toast.success(`${deleting.name} deleted`); setDeleting(null); }}>Confirm delete</Button></AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </>
  );
}
