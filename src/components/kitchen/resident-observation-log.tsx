import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Clock3, MoreHorizontal, Pencil, Plus, Search } from "lucide-react";
import { useKitchen } from "@/lib/kitchen/store";
import { dishById } from "@/lib/kitchen/data";
import { observationStatusLabel, observationVersions, residentObservations, sameDayObservations, searchObservations } from "@/lib/kitchen/observations";
import type { Observation } from "@/lib/kitchen/types";
import { MEAL_LABEL } from "./agents";
import { ObservationDialog } from "./observation-dialog";
import { FollowUpPlanText, ObservationFollowUpButton } from "./observation-follow-up";
import { EmptyState } from "./empty-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const formatDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const formatTime = (timestamp: number) => new Date(timestamp).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export function ResidentObservationLog({ residentId, observationId = null }: { residentId: string; observationId?: string | null }) {
  const { state, dispatch } = useKitchen();
  const [query, setQuery] = useState("");
  const [logging, setLogging] = useState(false);
  const [editing, setEditing] = useState<Observation | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [dayExpanded, setDayExpanded] = useState(false);
  const residentEntries = useMemo(() => residentObservations(state.observations ?? [], residentId), [state.observations, residentId]);
  const allEntries = useMemo(() => residentObservations(residentEntries, residentId, observationId), [residentEntries, residentId, observationId]);
  const entries = useMemo(() => searchObservations(allEntries, query), [allEntries, query]);
  const sameDay = useMemo(() => observationId ? sameDayObservations(residentEntries, residentId, observationId) : [], [residentEntries, residentId, observationId]);
  const historyEntry = residentEntries.find((entry) => entry.id === historyId) ?? null;
  const selected = allEntries[0];

  const status = (entry: Observation) => <span className={entry.severity === "concern" && entry.status === "open" ? "inline-flex rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-destructive" : "text-xs text-muted-foreground"}>{observationStatusLabel(entry)}</span>;
  const actions = (entry: Observation) => <div className="flex flex-wrap items-center gap-2">
    {entry.severity === "concern" && entry.status === "open" && <ObservationFollowUpButton observation={entry} variant="default" />}
    {entry.severity === "note" && entry.status === "open" && <Button size="sm" variant="outline" onClick={() => dispatch({ type: "reviewObservation", id: entry.id })}><Check />Mark reviewed</Button>}
    <Button size="sm" variant="ghost" onClick={() => setEditing(entry)} aria-label={`Edit observation from ${formatDate(entry.serviceDate)}`}><Pencil />Edit</Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label={`More actions for observation from ${formatDate(entry.serviceDate)}`} title="More observation actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => setHistoryId(entry.id)}><Clock3 />Entry changes</DropdownMenuItem></DropdownMenuContent>
    </DropdownMenu>
  </div>;
  const table = (rows: Observation[]) => <div className="overflow-x-auto border-y"><table className="w-full text-left text-sm"><thead className="bg-muted/60"><tr>{["Date", "Meal", "Dish", "Reaction", "Status", "Actions"].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead><tbody className="divide-y">{rows.map((entry) => <tr key={entry.id}>
    <td className="whitespace-nowrap px-4 py-4">{formatDate(entry.serviceDate)}</td>
    <td className="px-4 py-4">{MEAL_LABEL[entry.meal]}</td>
    <td className="min-w-40 px-4 py-4 font-medium">{dishById(entry.dishId).name}</td>
    <td className="min-w-52 px-4 py-4 whitespace-pre-wrap">{entry.reaction}{entry.resolution && <span className="mt-1 block text-xs text-muted-foreground">Resolution: {entry.resolution}</span>}</td>
    <td className="px-4 py-4"><span className="block whitespace-nowrap">{status(entry)}</span><FollowUpPlanText observation={entry} className="mt-1 block" /></td>
    <td className="min-w-52 px-4 py-4">{actions(entry)}</td>
  </tr>)}</tbody></table></div>;

  return <section aria-label="Observation log">
    {observationId ? selected ? <>
      <article aria-label="Selected observation" className="py-5">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><p className="mb-1 text-sm text-muted-foreground">{formatDate(selected.serviceDate)} · {MEAL_LABEL[selected.meal]}</p><h2 className="text-xl font-semibold">{dishById(selected.dishId).name}</h2></div>
          <div className="flex flex-col items-start gap-1 sm:items-end">{status(selected)}<FollowUpPlanText observation={selected} /></div>
        </div>
        <p className="mb-5 whitespace-pre-wrap text-base leading-relaxed">{selected.reaction}</p>
        {selected.resolution && <div className="mb-5 rounded-lg bg-success-soft/45 p-4 text-sm"><p className="font-semibold text-success">Resolution{selected.assignee ? ` · ${selected.assignee}` : ""}</p><p className="mt-1 whitespace-pre-wrap">{selected.resolution}</p></div>}
        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          {actions(selected)}<p className="text-xs text-muted-foreground">Logged {formatTime(selected.notedAt)}</p>
        </div>
      </article>
      <div className="mt-5">
        <Button variant="ghost" className="mb-3 h-auto max-w-full justify-start whitespace-normal px-0 text-left" aria-expanded={dayExpanded} aria-controls="same-day-observations" onClick={() => setDayExpanded((expanded) => !expanded)}>
          {dayExpanded ? <ChevronDown className="shrink-0" /> : <ChevronRight className="shrink-0" />}Same-day logs ({sameDay.length}) · {formatDate(selected.serviceDate)}
        </Button>
        {dayExpanded && <div id="same-day-observations">{sameDay.length ? table(sameDay) : <p className="py-3 text-sm text-muted-foreground">No other observations on this day.</p>}</div>}
      </div>
    </> : <p className="border-y py-8 text-sm text-muted-foreground">Observation not found for this resident.</p> : <>
      <div className="mb-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="relative w-full sm:max-w-md">
          <Label htmlFor="observation-search" className="sr-only">Search observations</Label>
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input id="observation-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search date, meal, dish, reaction, staff or status" className="pl-9" />
        </div>
        <Button className="w-fit" onClick={() => setLogging(true)}><Plus />Log observation</Button>
      </div>
      <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">{query.trim() ? `${entries.length} of ${allEntries.length} observations` : `${allEntries.length} ${allEntries.length === 1 ? "observation" : "observations"}`}</p>
      {!allEntries.length ? <EmptyState title="No observations logged yet" description="Nothing has been recorded for this resident, so there is nothing to follow up."><Button size="sm" variant="outline" onClick={() => setLogging(true)}><Plus />Log the first observation</Button></EmptyState> : !entries.length ? <EmptyState title={`No observations match “${query.trim()}”`} description="Your search is hiding this resident's observations."><Button size="sm" variant="outline" onClick={() => setQuery("")}>Clear search</Button></EmptyState> : table(entries)}
    </>}
    {logging && <ObservationDialog residentId={residentId} onClose={() => setLogging(false)} />}
    {editing && <ObservationDialog observation={editing} onClose={() => setEditing(null)} />}
    {historyEntry && <ObservationHistory observation={historyEntry} onClose={() => setHistoryId(null)} />}
  </section>;
}

function ObservationHistory({ observation, onClose }: { observation: Observation; onClose: () => void }) {
  const versions = observationVersions(observation);
  return <Dialog open onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>Entry changes</DialogTitle>
        <DialogDescription>Logged {formatTime(observation.notedAt)} · {versions.length} saved {versions.length === 1 ? "version" : "versions"}</DialogDescription>
      </DialogHeader>
      <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
        {versions.map((version, index) => <article key={`${version.savedAt}-${index}`} className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{index === 0 ? `Current · Version ${versions.length}` : `Previous · Version ${versions.length - index}`}</h3>
            <span className="text-xs text-muted-foreground">Saved {formatTime(version.savedAt)}</span>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-xs font-medium text-muted-foreground">Service date</dt><dd>{formatDate(version.serviceDate)}</dd></div>
            <div><dt className="text-xs font-medium text-muted-foreground">Meal</dt><dd>{MEAL_LABEL[version.meal]}</dd></div>
            <div><dt className="text-xs font-medium text-muted-foreground">Dish</dt><dd>{dishById(version.dishId).name}</dd></div>
            <div><dt className="text-xs font-medium text-muted-foreground">Status</dt><dd>{observationStatusLabel(version)}</dd></div>
            {(version.assignee || version.dueDate) && <><div><dt className="text-xs font-medium text-muted-foreground">Responsible staff</dt><dd>{version.assignee || "Unassigned"}</dd></div><div><dt className="text-xs font-medium text-muted-foreground">Due date</dt><dd>{version.dueDate ? formatDate(version.dueDate) : "Not set"}</dd></div></>}
            <div className="sm:col-span-2"><dt className="text-xs font-medium text-muted-foreground">What happened</dt><dd className="mt-1 whitespace-pre-wrap">{version.reaction}</dd></div>
            {version.resolution && <div className="sm:col-span-2"><dt className="text-xs font-medium text-muted-foreground">Resolution note</dt><dd className="mt-1 whitespace-pre-wrap">{version.resolution}</dd></div>}
          </dl>
        </article>)}
      </div>
      <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
