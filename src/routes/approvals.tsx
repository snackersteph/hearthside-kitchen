import { EmptyState } from "@/components/kitchen/empty-state";
import { ConfirmDialog } from "@/components/kitchen/safeguards";
import { BoardReturn, boardReturnSearch } from "@/components/kitchen/board-return";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Search, ChevronDown, Pencil, X, Eye, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { useKitchen, useWeeklyPurchasing, residentName } from "@/lib/kitchen/store";
import { DISHES, dishById } from "@/lib/kitchen/data";
import { conflictReasons, lineCost } from "@/lib/kitchen/engine";
import { MEALS, type Decision, type Meal, type Proposal, type PurchaseProposal, type SubstitutionProposal } from "@/lib/kitchen/types";
import { historicalPurchase, vendorDestination } from "@/lib/kitchen/order-display";
import { VendorLink } from "@/components/kitchen/vendor-link";
import { findVendor } from "@/lib/kitchen/vendor-directory";
import { PageHeader } from "@/components/kitchen/app-shell";
import { AGENTS, AgentAvatar, MEAL_LABEL, Tag } from "@/components/kitchen/agents";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { bulkApprovalActions } from "@/lib/kitchen/bulk-approvals";
import { approvalHistory, type HistoryRange } from "@/lib/kitchen/approval-history";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { canApproveMeal, dateKey, scheduledState } from "@/lib/kitchen/schedule";
import { addDays, weekStartFor } from "@/lib/kitchen/weekly-schedule";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { alternativeOverview, residentApprovalCount } from "@/components/kitchen/approval-rules";
import { RememberApprovalDialog } from "@/components/kitchen/remember-approval-dialog";
import { WeeklyPurchasingPanel } from "@/components/kitchen/weekly-purchasing";
import { rollingServiceWeeks, weekRange } from "@/lib/kitchen/weekly-operations";

const PAGE_SIZE = 50;

type RelativeWeek = "current" | "next" | "two";
/** A rolling week, or the Monday (YYYY-MM-DD) of a specific service week linked from elsewhere. */
type WeekFilter = RelativeWeek | (string & {});
const WEEK_FILTERS: { value: RelativeWeek; label: string }[] = [
  { value: "current", label: "Current Week" },
  { value: "next", label: "Next Week" },
  { value: "two", label: "In Two Weeks" },
];
/**
 * Monday of the selected service week, from the same rolling weeks the workstreams use, or of a
 * dated week. Unrecognized values select no week (the router passes unvalidated params through).
 */
function weekFilterStart(week: unknown, reference = new Date()): string | undefined {
  if (typeof week !== "string") return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(week)) return weekStartFor(week);
  const weeks = rollingServiceWeeks(reference);
  return week === "current" ? weeks.service : week === "next" ? weeks.purchasing : week === "two" ? weeks.planning : undefined;
}
/** The service date a request belongs to: serve date for meals, service week or first need for orders. */
function proposalWeekDate(p: Proposal): string | undefined {
  if (p.kind === "substitution") return p.serviceDate;
  return p.serviceWeekId ? p.serviceWeekId.slice(5) : p.neededDate ?? p.deliveryDate;
}

export const Route = createFileRoute("/approvals")({
  validateSearch: (search: Record<string, unknown>): { kind?: "purchase" | "substitution"; date?: string; meal?: Meal; week?: WeekFilter; fromMenu?: boolean; fromInventory?: "stock" | "alerts" | "delivered" | "incoming"; fromBoard?: string; fromDashboard?: string } => {
    const kind = search["kind"];
    const date = typeof search["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search["date"]) ? search["date"] : undefined;
    const meal = MEALS.find((m) => m === search["meal"]);
    const inv = search["fromInventory"];
    const fromInventory = inv === "stock" || inv === "alerts" || inv === "delivered" || inv === "incoming" ? inv : undefined;
    const rawWeek = search["week"];
    const week = WEEK_FILTERS.find((w) => w.value === rawWeek)?.value
      ?? (typeof rawWeek === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawWeek) ? weekFilterStart(rawWeek) : undefined);
    // Agent Dashboard week the staff member came from, so they can return to it once reviews are done.
    const rawDashboard = search["fromDashboard"];
    const fromDashboard = typeof rawDashboard === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDashboard) ? weekStartFor(rawDashboard) : undefined;
    return { ...boardReturnSearch(search), ...(kind === "purchase" || kind === "substitution" ? { kind } : {}), ...(date ? { date } : {}), ...(meal ? { meal } : {}), ...(week ? { week } : {}), ...(search["fromMenu"] === true || search["fromMenu"] === "true" ? { fromMenu: true } : {}), ...(fromInventory ? { fromInventory } : {}), ...(fromDashboard ? { fromDashboard } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Approval Center · NutriSync" },
      { name: "description", content: "Review, modify and approve menu swaps and purchase requests from your kitchen agents." },
      { property: "og:title", content: "Approval Center · NutriSync" },
      { property: "og:description", content: "Review, modify and approve agent proposals." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ApprovalsPage,
});

function ApprovalsPage() {
  const { state, dispatch, reference } = useKitchen();
  const { kind, date, meal, week, fromMenu, fromInventory, fromDashboard } = Route.useSearch();
  const [origin] = useState(() => fromMenu && date && meal ? { date, meal } : null);
  // Kept from arrival so changing filters on this page doesn't lose the way back.
  const [dashboardWeek] = useState(() => fromDashboard);
  const navigate = Route.useNavigate();
  const today = dateKey(new Date());
  const weekStart = weekFilterStart(week);
  const inWeek = (key: string | undefined) => !weekStart || (!!key && weekStartFor(key) === weekStart);
  const overview = useMemo(() => alternativeOverview(state, new Date(), date ? [date] : undefined), [state, date, today]);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const ingredientNames = (ids: string[]) => ids.map((id) => state.ingredients.find((i) => i.id === id)?.name ?? id).join(" ");
  const matches = (p: Proposal) => {
    if (!inWeek(proposalWeekDate(p))) return false;
    if (!q) return true;
    const text = p.kind === "substitution"
      ? [dishById(p.dishId)?.name, dishById(p.fromDishId)?.name, p.meal, p.serviceDate, ...p.residentIds.map((id) => residentName(state, id)), ...Object.values(p.reasons).flat()].join(" ")
      : [p.vendor, p.deliveryDate, ingredientNames(p.lines.map((l) => l.ingredientId))].join(" ");
    return text.toLowerCase().includes(q);
  };
  const reviews = kind === "purchase" ? [] : overview.flatMap((day) => day.pending).filter((p) => (!meal || p.meal === meal) && matches(p)).sort((a, b) => (a.serviceDate ?? "").localeCompare(b.serviceDate ?? "") || MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal));
  // Week-specific drafts from approved weekly menus, shown with their stock breakdown.
  const weekly = useWeeklyPurchasing().filter((w) => !w.invalidated && (w.state === "needs-review" || w.state === "ready-to-confirm"));
  const weeklyShown = kind === "substitution" || date ? [] : weekStart ? weekly.filter((w) => w.startDate === weekStart) : weekly.filter((w) => inWeek(w.startDate));
  const weeklyCount = weeklyShown.reduce((n, w) => n + w.proposals.filter(matches).length, 0);
  const defaultTab = kind === "purchase" ? "orders" : "pending";
  const [tab, setTab] = useState(defaultTab);
  useEffect(() => { setTab(defaultTab); }, [defaultTab]);
  useEffect(() => {
    const id = window.location.hash.replace(/^#proposal-/, "");
    if (!id || id === window.location.hash) return;
    if (reviews.some((p) => p.id === id)) setTab("pending");
    const t = window.setTimeout(() => {
      const el = document.getElementById(`proposal-${id}`);
      if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("ring-2", "ring-primary"); window.setTimeout(() => el.classList.remove("ring-2", "ring-primary"), 2500); }
    }, 100);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [approvalRequest, setApprovalRequest] = useState<SubstitutionProposal | null>(null);
  const [range, setRange] = useState<HistoryRange>(7);
  const [viewingDecision, setViewingDecision] = useState<Decision | null>(null);
  const [historyKind, setHistoryKind] = useState<"all" | "substitution" | "purchase">("all");
  const [limits, setLimits] = useState<Record<string, number>>({});
  useEffect(() => setLimits({}), [query, kind, date, meal, week, range, historyKind]);
  const limit = (key: string) => limits[key] ?? PAGE_SIZE;
  const more = (key: string, total: number) => total > limit(key) ? <div className="flex justify-center pt-2"><Button variant="link" onClick={() => setLimits((l) => ({ ...l, [key]: limit(key) + PAGE_SIZE }))}>Load {Math.min(PAGE_SIZE, total - limit(key))} more ({limit(key)} of {total} shown)</Button></div> : null;
  const history = approvalHistory(state.history, range, reference, kind ?? historyKind, query);
  /** Whole-meal decisions ("Approved lunch menu for …") name no dish; append the planned main dish. */
  const historyText = (h: (typeof history)[number]) => {
    if (h.kind !== "substitution" || h.alternativeScope) return h.summary;
    const found = h.summary.match(/(?:Approved|Rejected) (breakfast|lunch|dinner) menu for (\d{4}-\d{2}-\d{2})/);
    if (!found) return h.summary;
    const offset = Math.round((new Date(`${found[2]}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000);
    return `${h.summary} · ${dishById(scheduledState(state, offset).plan[found[1] as Meal]).name}`;
  };
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dishChoices, setDishChoices] = useState<Record<string, string>>({});
  const [bulkOpen, setBulkOpen] = useState(false);
  const [rememberBulk, setRememberBulk] = useState(false);
  useEffect(() => { setSelectedIds(new Set()); setBulkOpen(false); }, [tab, query, kind, date, meal, week]);
  const currentRequests: Proposal[] = tab === "pending" ? reviews : tab === "orders" ? weeklyShown.flatMap((w) => w.proposals.filter(matches)) : [];
  const chosenDish = (p: Proposal): Proposal => p.kind === "substitution" && dishChoices[p.id] ? { ...p, dishId: dishChoices[p.id] ?? p.dishId } : p;
  const eligible = currentRequests.map(chosenDish).filter((p) => bulkApprovalActions(state, [p]).length > 0);
  const selectedRequests = eligible.filter((p) => selectedIds.has(p.id));
  const selectedMeals = selectedRequests.filter((p): p is SubstitutionProposal => p.kind === "substitution");
  const selectedResidents = residentApprovalCount(selectedMeals);
  const selectedOrders = selectedRequests.length - selectedMeals.length;
  const toggleRequest = (id: string, checked: boolean) => setSelectedIds((previous) => {
    const next = new Set(previous); if (checked) next.add(id); else next.delete(id); return next;
  });
  const selectionProps = (p: Proposal) => ({
    checked: selectedIds.has(p.id),
    selectionDisabled: !eligible.some((request) => request.id === p.id),
    onSelect: (checked: boolean) => toggleRequest(p.id, checked),
    onDishSelection: (dishId: string) => setDishChoices((previous) => ({ ...previous, [p.id]: dishId })),
  });
  const bulkToolbar = eligible.length > 0 ? <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3">
    <label className="flex items-center gap-2 text-sm font-medium">
      <Checkbox aria-label="Select all matching requests" checked={selectedRequests.length === eligible.length ? true : selectedRequests.length ? "indeterminate" : false} onCheckedChange={(checked) => setSelectedIds(checked === true ? new Set(eligible.map((p) => p.id)) : new Set())} />
      Select all matching requests ({eligible.length})
    </label>
    <span className="text-sm text-muted-foreground" aria-live="polite">{selectedRequests.length} selected{selectedResidents > 0 ? ` · ${selectedResidents} resident meal${selectedResidents === 1 ? "" : "s"}` : ""}</span>
    <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
      {selectedRequests.length > 0 && <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>Clear selection</Button>}
      <ApproveButton disabled={!selectedRequests.length} onClick={() => { setRememberBulk(false); setBulkOpen(true); }}>Approve selected ({selectedRequests.length})</ApproveButton>
    </div>
  </div> : null;
  const approveBulk = () => {
    const actions = bulkApprovalActions(state, selectedRequests, rememberBulk);
    if (!actions.length) { toast.error("These requests are no longer available to approve"); setBulkOpen(false); return; }
    actions.forEach(dispatch);
    setSelectedIds(new Set()); setBulkOpen(false);
    toast.success(`Approved ${actions.length} request${actions.length === 1 ? "" : "s"}`);
  };
  return (
    <>
      {origin && <Button asChild variant="ghost" size="sm" className="mb-5"><Link to="/menu/$date" params={{ date: origin.date }} search={{ meal: origin.meal, focus: true }}><ArrowLeft />Back to {MEAL_LABEL[origin.meal].toLowerCase()} menu</Link></Button>}
      {!origin && fromInventory && <Button asChild variant="ghost" size="sm" className="mb-5"><Link to="/inventory" search={{ view: fromInventory }}><ArrowLeft />Back to inventory</Link></Button>}
      <BoardReturn />
      <PageHeader title={kind === "purchase" ? "Purchase Orders" : "Approval Center"} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          {kind !== "purchase" && <TabsTrigger value="pending">Meals to approve ({residentApprovalCount(reviews)})</TabsTrigger>}
          {kind !== "substitution" && <TabsTrigger value="orders">Orders to approve ({weeklyCount})</TabsTrigger>}
          <TabsTrigger value="history">Approval history ({history.length})</TabsTrigger>
        </TabsList>
      <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Approval filters">
        {tab === "history" && <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="History range">
            {(["all", 7, 14, 30] as const).map((d) => <Button key={d} size="sm" variant={range === d ? "default" : "outline"} aria-pressed={range === d} onClick={() => setRange(d)}>{d === 7 ? "Past week" : d === 14 ? "Past 2 weeks" : d === 30 ? "Past month" : "All time"}</Button>)}
          </div>
          {!kind && <div className="flex gap-1 rounded-lg border bg-muted p-1" role="group" aria-label="History type">
            {([["all", "All"], ["substitution", "Meals"], ["purchase", "Orders"]] as const).map(([k, l]) => <Button key={k} size="sm" variant={historyKind === k ? "default" : "ghost"} onClick={() => setHistoryKind(k)}>{l}</Button>)}
          </div>}
        </>}
        {tab !== "history" && <Button size="sm" variant={!weekStart ? "default" : "outline"} aria-pressed={!weekStart} onClick={() => navigate({ search: (prev) => { const { week: _week, ...rest } = prev; return rest; } })}>All weeks</Button>}
        {tab !== "history" && WEEK_FILTERS.map((w) => {
          const start = weekFilterStart(w.value);
          if (!start) return null;
          const active = weekStart === start;
          return <Button key={w.value} size="sm" variant={active ? "default" : "outline"} aria-pressed={active} title={weekRange(start, addDays(start, 6))} onClick={() => navigate({ search: (prev) => ({ ...prev, week: w.value }) })}>{w.label}</Button>;
        })}
        {tab !== "history" && weekStart && <span className="text-sm text-muted-foreground">{weekRange(weekStart, addDays(weekStart, 6))}</span>}
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search residents, dishes, vendors…" aria-label="Search approvals" className="pl-9" />
        </div>
      </div>
      {tab !== "history" && date && <div className="mt-4 flex items-center gap-3 text-sm font-semibold">{date}{meal && ` · ${MEAL_LABEL[meal]}`}<Button size="sm" variant="ghost" onClick={() => navigate({ search: { ...(kind ? { kind } : {}), ...(week ? { week } : {}) } })}>All dates</Button></div>}
        <TabsContent value="pending" className="mt-6 space-y-3">
          {bulkToolbar}
          {reviews.length === 0 ? (dashboardWeek
            ? <div className="rounded-xl border border-dashed bg-card p-10 text-center"><Button asChild><Link to="/dashboard" search={{ week: dashboardWeek }}><ArrowLeft />Return to Agent Dashboard</Link></Button></div>
            : (q || date
              ? <EmptyState title="No meals to approve match this view" description="Your search or date filter is hiding other requests.">{q && <Button size="sm" variant="outline" onClick={() => setQuery("")}>Clear search</Button>}</EmptyState>
              : <EmptyState tone="clear" title="No meals need approval" description="Resident alternatives appear here when a planned meal conflicts with someone's food requirements."><Button asChild size="sm" variant="outline"><Link to="/menu">Open calendar</Link></Button></EmptyState>)) : <>
            <p className="text-sm text-muted-foreground">Most urgent first</p>
            {reviews.slice(0, limit("pending")).map((p) => <ProposalCard key={p.id} p={p} onApprove={setApprovalRequest} {...selectionProps(p)} />)}
            {more("pending", reviews.length)}
          </>}
        </TabsContent>
        <TabsContent value="orders" className="mt-6 space-y-3">
          {bulkToolbar}
          {weeklyShown.map((w) => <WeeklyPurchasingPanel key={w.weekId} plan={w}>
            {w.proposals.filter(matches).map((p) => <ProposalCard key={p.id} p={p} onApprove={setApprovalRequest} {...selectionProps(p)} />)}
            {w.rejected.map((p) => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"><span>Rejected: {p.vendor} · {p.lines.length} item{p.lines.length === 1 ? "" : "s"} · ${p.total.toFixed(2)}</span><Button variant="outline" size="sm" onClick={() => { const decision = state.history.find((h) => h.kind === "purchase" && h.proposalId === p.id && h.status === "rejected"); if (decision) setViewingDecision({ ...decision, purchaseDetails: decision.purchaseDetails ?? p }); }}><Eye />View</Button></div>)}
            {w.state === "ready-to-confirm" && <ConfirmWeeklyPurchasing weekId={w.weekId} title={`service week ${weekRange(w.startDate, w.endDate)}`} rejected={w.rejected.length} />}
          </WeeklyPurchasingPanel>)}
          {q && weeklyCount === 0 ? <EmptyState title="No orders match your search" description="Clear your search to see the purchase requests for this view."><Button size="sm" variant="outline" onClick={() => setQuery("")}>Clear search</Button></EmptyState> : !weeklyShown.length && <EmptyState tone="clear" title="No orders need approval" description="Purchase requests are drafted once a service week's menu is approved. Approved orders continue in Inventory."><Button asChild size="sm" variant="outline"><Link to="/inventory" search={{ view: "incoming" }}>View incoming orders</Link></Button></EmptyState>}
        </TabsContent>
        <TabsContent value="history" className="mt-6 space-y-3">
          {history.length === 0 ? (q
            ? <EmptyState title="No decisions match your search" description="Your search is hiding recorded approvals and rejections."><Button size="sm" variant="outline" onClick={() => setQuery("")}>Clear search</Button></EmptyState>
            : range === "all"
              ? <EmptyState title="No decisions recorded yet" description="Approved and rejected meals and orders are kept here once staff decide on them." />
              : <EmptyState title="No decisions in this period" description="Periods use the time a request was approved or rejected, not its service week."><Button size="sm" variant="outline" onClick={() => setRange("all")}>Show all time</Button></EmptyState>) : (
            <ul className="divide-y rounded-xl border bg-card shadow-soft">
              {history.slice(0, limit("history")).map((h) => (
                <li key={h.proposalId + h.at} className="flex flex-wrap items-center gap-3 px-5 py-4 text-sm">
                  <Tag tone={h.status === "approved" ? "ok" : "danger"}>{h.status}</Tag>
                  {h.modified && <Tag tone="warn">modified</Tag>}
                  <span className="min-w-0 flex-1 basis-48">{h.kind === "purchase" ? <Button variant="link" className="h-auto max-w-full justify-start whitespace-normal p-0 text-left" onClick={() => setViewingDecision(h)}>{historyText(h)}</Button> : historyText(h)}{h.serviceWeekId && <span className="mt-1 block text-xs text-muted-foreground">Service week · {weekRange(h.serviceWeekId.slice(5), addDays(h.serviceWeekId.slice(5), 6))}</span>}</span>
                  {h.kind === "purchase" && <Button variant="outline" size="sm" onClick={() => setViewingDecision(h)}><Eye />View</Button>}
                  <span className="text-xs text-muted-foreground">{h.status === "approved" ? "Approved" : "Rejected"} {new Date(h.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                </li>
              ))}
            </ul>
          )}
          {more("history", history.length)}
        </TabsContent>
      </Tabs>
      {approvalRequest && <RememberApprovalDialog p={approvalRequest} onApproved={() => setTab("pending")} onClose={() => setApprovalRequest(null)} />}
      {viewingDecision && <PurchaseDetailsDialog p={historicalPurchase(state, viewingDecision)} decision={viewingDecision} onClose={() => setViewingDecision(null)} />}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Approve {selectedRequests.length} selected requests?</DialogTitle><DialogDescription>{selectedResidents > 0 ? `${selectedResidents} resident meal decisions. ` : ""}{selectedOrders > 0 ? `${selectedOrders} purchase orders will become incoming orders; stock is unchanged until delivery is confirmed.` : "The selected alternatives will be approved for their listed serve dates."}</DialogDescription></DialogHeader>
          {selectedMeals.length > 0 && <label className="flex items-start gap-3 text-sm"><Checkbox aria-label="Save selected meal choices for future matching meals" checked={rememberBulk} onCheckedChange={(checked) => setRememberBulk(checked === true)} /><span>Save these choices for future matching meals<span className="mt-1 block text-xs text-muted-foreground">Only while each resident’s dietary requirements stay unchanged and the alternative remains safe.</span></span></label>}
          <DialogFooter><Button variant="outline" onClick={() => setBulkOpen(false)}>Cancel</Button><ApproveButton disabled={!selectedRequests.length} onClick={approveBulk}>Approve {selectedRequests.length} requests</ApproveButton></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}


/** One consistent approve button everywhere: always the same vivid green, even when blocked. */
function ApproveButton({ disabled, reason, onClick, children }: { disabled?: boolean; reason?: string | undefined; onClick: () => void; children?: ReactNode }) {
  return (
    <Button size="sm" disabled={disabled} title={reason} onClick={onClick}
      className="bg-success text-success-foreground hover:bg-success/90 disabled:bg-success disabled:text-success-foreground disabled:opacity-100">
      <Check />{children ?? "Approve"}
    </Button>
  );
}

function ProposalCard({ p, onApprove, checked, selectionDisabled, onSelect, onDishSelection }: { p: Proposal; onApprove: (p: SubstitutionProposal) => void; checked?: boolean; selectionDisabled?: boolean; onSelect?: (checked: boolean) => void; onDishSelection?: (dishId: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [rejectionRequest, setRejectionRequest] = useState<SubstitutionProposal | null>(null);
  const [selectedDish, setSelectedDish] = useState(p.kind === "substitution" ? p.dishId : "");
  const selected: Proposal = p.kind === "substitution" ? { ...p, dishId: selectedDish } : p;
  const agent = AGENTS[p.agent];
  if (p.kind === "substitution" && p.approved && !expanded) return <article id={`proposal-${p.id}`} className={cn("flex flex-wrap items-center justify-between gap-3 rounded-lg border border-l-4 bg-card p-4", agent.border)}>
    <div><Tag tone="ok">Approved</Tag><div className="mt-2 font-semibold">{p.serviceDate} · {MEAL_LABEL[p.meal]} · {dishById(p.dishId).name}</div><div className="mt-1 text-sm text-muted-foreground">{p.residentIds.length} residents</div></div>
    <Button variant="outline" size="sm" onClick={() => setExpanded(true)}><ChevronDown />View</Button>
  </article>;
  return (
    <article id={`proposal-${p.id}`} className={cn("scroll-mt-24 transition-shadow", "rounded-lg border border-l-4 bg-card p-4 shadow-soft", agent.border)}>
      <div className="flex flex-wrap items-start gap-4">
        {onSelect && <Checkbox className="mt-2" checked={checked ?? false} disabled={selectionDisabled ?? false} aria-label={`Select request ${p.kind === "substitution" ? `${p.serviceDate} ${p.meal} ${dishById(p.dishId).name}` : p.vendor}`} onCheckedChange={(value) => onSelect(value === true)} />}
        <AgentAvatar agent={p.agent} />
        <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="text-xs font-semibold text-muted-foreground">{agent.name} · {p.kind === "substitution" ? `${MEAL_LABEL[p.meal]} substitution` : "Purchase request"}</div>
            <div className="flex flex-wrap gap-2">{p.kind === "purchase" && <Button variant="outline" size="sm" onClick={() => setViewing(true)}><Eye />View</Button>}<Actions p={selected} onApprove={onApprove} onModify={() => setEditing(true)} /></div>
          </div>
          {selected.kind === "substitution" ? <SubBody p={selected} onDishChange={(id) => { setSelectedDish(id); onDishSelection?.(id); }} onApprove={onApprove} onReject={setRejectionRequest} /> : <PurchaseBody p={selected} />}
        </div>
      </div>
      {editing && (p.kind === "substitution" ? <RejectSubDialog p={p} onApprove={onApprove} onClose={() => setEditing(false)} /> : <PurchaseEditor p={p} onClose={() => setEditing(false)} />)}
      {viewing && p.kind === "purchase" && <PurchaseDetailsDialog p={p} onClose={() => setViewing(false)} />}
      {rejectionRequest && <RejectSubDialog p={rejectionRequest} onApprove={onApprove} onClose={() => setRejectionRequest(null)} />}
    </article>
  );
}

function SubBody({ p, onDishChange, onApprove, onReject }: { p: SubstitutionProposal; onDishChange: (id: string) => void; onApprove: (p: SubstitutionProposal) => void; onReject: (p: SubstitutionProposal) => void }) {
  const { state } = useKitchen();
  const residents = state.residents.filter((resident) => p.residentIds.includes(resident.id));
  const locked = Boolean(p.approved && (!p.serviceDate || p.serviceDate <= dateKey(new Date())));
  return (
    <>
      <div className="mt-2 text-xl font-semibold tracking-tight">Serve date: {p.serviceDate}</div>
      <p className="mt-1 text-sm text-muted-foreground">
        Replaces the main menu dish <span className="font-medium text-foreground">{dishById(p.fromDishId).name}</span> for these residents
      </p>
      <div className="mt-2 flex flex-wrap gap-2">{p.approved ? <Tag tone="ok">Approved</Tag> : <Tag tone={p.serviceDate && canApproveMeal(p.serviceDate) ? "warn" : "danger"}>Approval due {p.approvalDueDate}</Tag>}</div>
      <Select value={p.dishId} onValueChange={onDishChange} disabled={locked}>
        <SelectTrigger aria-label={`Alternative dish for ${p.residentIds.map((id) => residentName(state, id)).join(", ")}`} className="mt-2 h-auto min-h-10 w-full max-w-lg whitespace-normal text-left text-base font-semibold [&>span]:line-clamp-none [&>span]:break-words"><SelectValue /></SelectTrigger>
        <SelectContent>{DISHES.filter((dish) => dish.meal === p.meal).map((dish) => <SelectItem key={dish.id} value={dish.id} disabled={residents.some((resident) => conflictReasons(resident, dish).length > 0)}>{dish.name}</SelectItem>)}</SelectContent>
      </Select>
      <div className="mt-1 text-xs text-muted-foreground">{p.residentIds.length} resident{p.residentIds.length > 1 ? "s" : ""}</div>
      <ul className="mt-4 grid gap-2 xl:grid-cols-2">
        {p.residentIds.map((id) => (
          <li key={id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 py-2" aria-label={`Decision for ${residentName(state, id)}`}>
            <Link to="/residents/$residentId" params={{ residentId: id }} search={{ approval: p.id }} className="min-w-0 flex-1 basis-40 text-sm transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="font-medium underline-offset-2 hover:underline">{residentName(state, id)}</span>
              <span className="text-muted-foreground"> — {p.reasons[id]?.join(", ")}</span>
            </Link>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={locked} aria-label={`Reject for ${residentName(state, id)}`} onClick={() => onReject({ ...p, residentIds: [id] })}><X />Reject</Button>
              <ApproveButton disabled={locked} onClick={() => onApprove({ ...p, residentIds: [id] })}>Approve</ApproveButton>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function ConfirmWeeklyPurchasing({ weekId, title, rejected }: { weekId: string; title: string; rejected: number }) {
  const { dispatch } = useKitchen();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 p-3 text-sm">
      <span>{rejected ? "Every request is decided, but rejected items leave a shortfall." : "Nothing left to order for this week."} Approving purchasing does not mark anything delivered.</span>
      <ApproveButton onClick={() => { dispatch({ type: "approveWeeklyPurchasing", id: weekId }); toast.success(`Approved purchasing for ${title}`); }}>Approve weekly purchasing</ApproveButton>
    </div>
  );
}

function PurchaseBody({ p }: { p: PurchaseProposal }) {
  const { state } = useKitchen();
  const week = p.serviceWeekId ? p.serviceWeekId.slice(5) : null;
  return (
    <>
      <h3 className="mt-1 text-xl font-semibold">Order from <VendorLink name={p.vendor} order={p.id} /> · ${p.total.toFixed(2)}</h3>
      {week && <div className="mt-1 text-sm text-muted-foreground">For service week {weekRange(week, addDays(week, 6))}</div>}
      <div className="mt-2 flex flex-wrap gap-2 text-xs">{p.neededDate && <Tag tone="warn">First needed {p.neededDate}</Tag>}{p.orderByDate && <Tag>Order by {p.orderByDate}</Tag>}{p.deliveryDate && <Tag>Expected delivery {p.deliveryDate}</Tag>}</div>
      {p.neededDate && p.deliveryDate && p.neededDate < p.deliveryDate && <div className="mt-3 text-sm font-medium text-destructive">Delivery is too late for the first shortage. Arrange available-stock alternatives or an emergency transfer.</div>}
      {p.flags && p.flags.length > 0 && <ul className="mt-3 space-y-0.5 text-xs text-warning">{p.flags.map((f) => <li key={f}>{f}</li>)}</ul>}
      <table className="mt-4 w-full max-w-lg text-sm">
        <tbody className="divide-y">
          {p.lines.map((l) => { const i = state.ingredients.find((x) => x.id === l.ingredientId); return (
            <tr key={l.ingredientId}><td className="py-2">{i?.name ?? l.ingredientId}</td><td className="py-2 text-muted-foreground">short {l.shortage} {i?.unit}</td><td className="py-2 text-right font-semibold">{l.qty} {i?.unit}</td><td className="py-2 text-right text-muted-foreground">{i ? `$${lineCost(state, l.ingredientId, l.qty).toFixed(2)}` : "—"}</td></tr>
          ); })}
        </tbody>
      </table>
    </>
  );
}

function summarize(state: ReturnType<typeof useKitchen>["state"], p: Proposal, verb: string) {
  return p.kind === "substitution"
    ? `${verb} ${p.serviceDate ?? ""} ${MEAL_LABEL[p.meal]} swap to ${dishById(p.dishId).name} for ${p.residentIds.map((id) => residentName(state, id).split(" ")[0]).join(", ")}`
    : `${verb} ${p.vendor} order ($${p.total.toFixed(2)})`;
}

export function PurchaseDetailsDialog({ p, decision, onClose }: { p?: PurchaseProposal | undefined; decision?: Decision; onClose: () => void }) {
  const { state } = useKitchen();
  const contact = p ? findVendor(state, p.vendor) : undefined;
  const destination = contact?.website ? { url: contact.website } : p ? vendorDestination(p.vendor) : null;
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
    <DialogHeader><DialogTitle>Order details</DialogTitle><DialogDescription>{decision ? `${decision.status === "approved" ? "Approved" : "Rejected"} ${new Date(decision.at).toLocaleString()}` : "Awaiting approval"}</DialogDescription></DialogHeader>
    {p ? <PurchaseBody p={p} /> : <div className="space-y-3 text-sm"><p className="font-semibold">{decision?.summary}</p>{decision?.serviceWeekId && <p>Service week · {weekRange(decision.serviceWeekId.slice(5), addDays(decision.serviceWeekId.slice(5), 6))}</p>}<p className="text-muted-foreground">Item quantities and delivery details were not saved with this older decision.</p></div>}
    {decision?.note && <p className="text-sm">{decision.note}</p>}
    <DialogFooter>{contact && p ? <Button asChild variant="outline"><Link to="/vendors/$vendorId" params={{ vendorId: contact.id }} search={{ order: p.id, source: "approvals" as const }}><ExternalLink />Contact vendor</Link></Button> : destination && <Button asChild variant="outline"><a href={destination.url} target="_blank" rel="noopener noreferrer"><ExternalLink />Contact vendor</a></Button>}<Button variant="ghost" size="sm" onClick={onClose}><ArrowLeft />Back to {decision ? "approval history" : "orders"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function Actions({ p, onModify, onApprove }: { p: Proposal; onModify: () => void; onApprove: (p: SubstitutionProposal) => void }) {
  const { state, dispatch } = useKitchen();
  const late = p.kind === "substitution" && (!p.serviceDate || !canApproveMeal(p.serviceDate));
  const [confirmReject, setConfirmReject] = useState(false);
  const approve = () => {
    const summary = summarize(state, p, "Approved");
    if (p.kind === "substitution") { onApprove(p); return; }
    else dispatch({ type: "approvePurchase", proposalId: p.id, lines: p.lines, modified: false, summary, vendor: p.vendor, ...(p.deliveryDate ? { deliveryDate: p.deliveryDate } : {}), serviceWeekId: p.serviceWeekId });
    toast.success(summary);
  };
  const reject = () => {
    const summary = summarize(state, p, "Rejected");
    dispatch({ type: "reject", proposalId: p.id, kind: p.kind, summary, ...(p.kind === "substitution" ? { serviceDate: p.serviceDate } : { serviceWeekId: p.serviceWeekId, purchaseDetails: p }) });
    toast(summary);
  };
  return (
    <div className="flex gap-2">
      {p.kind === "substitution"
        ? <Button variant="outline" size="sm" disabled={late} onClick={onModify}><X /> Reject all</Button>
        : <><Button variant="outline" size="sm" onClick={() => setConfirmReject(true)}><X /> Reject</Button><Button variant="outline" size="sm" onClick={onModify}><Pencil /> Modify</Button></>}
      <ApproveButton disabled={late} reason={late ? "Past the approval deadline" : undefined} onClick={approve}>{p.kind === "substitution" ? "Approve all" : "Approve"}</ApproveButton>
      {p.kind === "purchase" && <ConfirmDialog open={confirmReject} onOpenChange={setConfirmReject} destructive title={`Reject the ${p.vendor} order?`} description="Nothing will be ordered from this request, so its ingredients stay short for that week. The decision is saved in approval history and cannot be undone." confirmLabel="Reject order" onConfirm={reject} />}
    </div>
  );
}

function RejectSubDialog({ p, onClose, onApprove }: { p: SubstitutionProposal; onClose: () => void; onApprove: (p: SubstitutionProposal) => void }) {
  const { state, dispatch } = useKitchen();
  const chosen = state.residents.filter((r) => p.residentIds.includes(r.id));
  const options = DISHES.filter((d) => d.meal === p.meal && d.id !== p.fromDishId && d.id !== p.dishId);
  const [dishId, setDishId] = useState<string | null>(null);
  const late = !p.serviceDate || !canApproveMeal(p.serviceDate);
  const choose = () => {
    if (!dishId) return;
    onApprove({ ...p, dishId }); onClose();
  };
  const rejectOnly = () => {
    const summary = summarize(state, p, "Rejected");
    dispatch({ type: "rejectSub", proposalId: p.id, meal: p.meal, fromDishId: p.fromDishId, dishId: p.dishId, residentIds: p.residentIds, summary, serviceDate: p.serviceDate });
    toast(summary); onClose();
  };
  return <Dialog open onOpenChange={(o) => !o && onClose()}>
    <DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto">
      <DialogHeader><DialogTitle className="font-display text-2xl">Reject {dishById(p.dishId).name}?</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">Choose another alternative for {chosen.map((r) => r.name).join(", ")}:</p>
      <div className="space-y-2">{options.map((d) => {
        const bad = chosen.filter((r) => conflictReasons(r, d).length).length;
        return <Button variant="outline" key={d.id} type="button" disabled={bad > 0} onClick={() => setDishId(d.id)} className={cn("flex h-auto w-full items-center justify-between whitespace-normal rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-50", dishId === d.id ? "border-primary bg-secondary" : "hover:border-primary")}>
          <span className="font-medium">{d.name}</span>{bad ? <Tag tone="danger">unsafe for {bad}</Tag> : <Tag tone="ok">safe</Tag>}
        </Button>;
      })}</div>
      <DialogFooter>
        <Button variant="outline" disabled={late} onClick={rejectOnly}>Reject without replacement</Button>
        <ApproveButton disabled={!dishId || late} reason={late ? "Past the approval deadline" : !dishId ? "Select a dish above" : undefined} onClick={choose}>Reject & use selected</ApproveButton>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

function PurchaseEditor({ p, onClose }: { p: PurchaseProposal; onClose: () => void }) {
  const { state, dispatch } = useKitchen();
  const [lines, setLines] = useState(p.lines);
  const [deliveryDate, setDeliveryDate] = useState(p.deliveryDate ?? "");
  const total = lines.reduce((s, l) => s + lineCost(state, l.ingredientId, l.qty), 0);
  const save = () => {
    const kept = lines.filter((l) => l.qty > 0);
    const summary = `Approved (modified) ${p.vendor} order ($${total.toFixed(2)})`;
    dispatch({ type: "approvePurchase", proposalId: p.id, lines: kept, modified: true, summary, vendor: p.vendor, deliveryDate, serviceWeekId: p.serviceWeekId });
    toast.success(summary); onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle className="font-display text-2xl">Modify {p.vendor} order</DialogTitle></DialogHeader>
        <label className="text-sm font-medium">Expected delivery<Input aria-label="Expected delivery" className="mt-2" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} /></label>
        <div className="space-y-3">
          {lines.map((l, idx) => { const i = state.ingredients.find((x) => x.id === l.ingredientId); if (!i) return null; return (
            <div key={l.ingredientId} className="flex items-center gap-3 text-sm">
              <span className="flex-1">{i.name}<span className="block text-xs text-muted-foreground">short {l.shortage} {i.unit}</span></span>
              <Input type="number" min={0} step="any" value={l.qty} className="w-24" onChange={(e) => setLines(lines.map((x, j) => (j === idx ? { ...x, qty: Math.max(0, Number(e.target.value)) } : x)))} />
              <span className="w-14 text-xs text-muted-foreground">{i.unit}</span>
            </div>
          ); })}
        </div>
        <div className="text-right font-semibold">Total ${total.toFixed(2)}</div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <ApproveButton disabled={!deliveryDate || !lines.some((line) => line.qty > 0)} reason={!deliveryDate ? "Set an expected delivery date" : undefined} onClick={save}>Approve order</ApproveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
