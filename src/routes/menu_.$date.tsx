import { BoardReturn, boardReturnSearch } from "@/components/kitchen/board-return";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, CirclePlus } from "lucide-react";
import { differenceInCalendarDays, isValid, parseISO , addMonths } from "date-fns";
import { PageHeader } from "@/components/kitchen/app-shell";
import { MealSection, PlannedMeal } from "@/components/kitchen/menu-meals";
import { MEAL_LABEL, Tag } from "@/components/kitchen/agents";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dateKey, dayAt } from "@/lib/kitchen/schedule";
import { isMenuCleared } from "@/lib/kitchen/menu-reset";
import { useKitchen } from "@/lib/kitchen/store";
import { MEALS } from "@/lib/kitchen/types";
import { alternativeOverview, residentApprovalCount } from "@/components/kitchen/approval-rules";

import { isDateKey, weekStartFor } from "@/lib/kitchen/weekly-schedule";

export const Route = createFileRoute("/menu_/$date")({
  head: ({ params }) => ({ meta: [
    { title: `${params.date} Daily Menu · NutriSync` },
    { name: "description", content: `Breakfast, lunch, dinner and resident alternatives for ${params.date}.` },
    { property: "og:title", content: `${params.date} Daily Menu · NutriSync` },
    { property: "og:description", content: `Review meals and resident alternatives for ${params.date}.` },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  validateSearch: (search: Record<string, unknown>): { meal?: "breakfast" | "lunch" | "dinner"; focus?: boolean; fromBoard?: string; serviceWeek?: string } => ({
    ...boardReturnSearch(search),
    ...(typeof search["serviceWeek"] === "string" && isDateKey(search["serviceWeek"]) ? { serviceWeek: weekStartFor(search["serviceWeek"]) } : {}),
    ...(search["meal"] === "breakfast" || search["meal"] === "lunch" || search["meal"] === "dinner" ? { meal: search["meal"] } : {}),
    ...(search["focus"] === true || search["focus"] === "true" ? { focus: true } : {}),
  }),
  component: DatedMenuPage,
});

function DatedMenuPage() {
  const { date } = Route.useParams();
  const { state } = useKitchen();
  const search = Route.useSearch();
  const { meal: focusMeal, focus, serviceWeek, fromBoard } = search;
  const [reference, setReference] = useState<Date | null>(null);
  useEffect(() => {
    setReference(new Date());
    const timer = window.setInterval(() => setReference(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!reference || !focus || !focusMeal) return;
    const t = window.setTimeout(() => document.getElementById(`meal-focus-${focusMeal}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    return () => window.clearTimeout(t);
  }, [reference, focus, focusMeal]);
  if (!reference) return null;
  const selected = parseISO(date);
  if (!isValid(selected) || dateKey(selected) !== date) return <>
    <BoardReturn />
    {serviceWeek && <Button asChild variant="ghost" size="sm" className="mb-5"><Link to="/service-menu" search={{ week: serviceWeek, ...(fromBoard ? { fromBoard } : {}) }}><ArrowLeft />Back to weekly menu</Link></Button>}
    <PageHeader eyebrow="Daily Menu" title="Date unavailable" />
    <Button asChild variant="ghost" size="sm"><Link to="/menu"><ArrowLeft />Back to dates</Link></Button>
  </>;
  const offset = differenceInCalendarDays(selected, reference);
  const minOffset = differenceInCalendarDays(addMonths(reference, -6), reference);
  const maxOffset = differenceInCalendarDays(addMonths(reference, 2), reference);
  if (offset < minOffset || offset > maxOffset) return <>
    <BoardReturn />
    {serviceWeek && <Button asChild variant="ghost" size="sm" className="mb-5"><Link to="/service-menu" search={{ week: serviceWeek, ...(fromBoard ? { fromBoard } : {}) }}><ArrowLeft />Back to weekly menu</Link></Button>}
    <PageHeader eyebrow="Daily Menu" title="Date outside the current menu" />
    <Button asChild variant="ghost" size="sm"><Link to="/menu"><ArrowLeft />Back to dates</Link></Button>
  </>;
  const status = alternativeOverview(state, reference, [date])[0];
  if (offset > 0 && isMenuCleared(state, date)) return <>
    <BoardReturn />
    {serviceWeek && <Button asChild variant="ghost" size="sm" className="mb-5"><Link to="/service-menu" search={{ week: serviceWeek, ...(fromBoard ? { fromBoard } : {}) }}><ArrowLeft />Back to weekly menu</Link></Button>}
    <Button asChild variant="ghost" size="sm" className="mb-5"><Link to="/menu"><ArrowLeft />All dates</Link></Button>
    <PageHeader eyebrow="Daily Menu" title={selected.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} />
    <section aria-label="Menu not started" className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
      <CirclePlus className="size-10 text-muted-foreground" />
      <h2 className="font-display text-xl font-semibold">Not started</h2>
      <p className="max-w-md text-sm text-muted-foreground">Menu planning for this month has not started yet, so there are no proposed meals for this date.</p>
    </section>
  </>;
  return <>
    <BoardReturn />
    {serviceWeek && <Button asChild variant="ghost" size="sm" className="mb-5"><Link to="/service-menu" search={{ week: serviceWeek, ...(fromBoard ? { fromBoard } : {}) }}><ArrowLeft />Back to weekly menu</Link></Button>}
    <Button asChild variant="ghost" size="sm" className="mb-5"><Link to="/menu"><ArrowLeft />All dates</Link></Button>
    <PageHeader eyebrow="Daily Menu" title={selected.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}>
      <div className="flex items-center gap-2">
        {offset === 0 && <Tag tone="ok">Today</Tag>}
        {offset > minOffset && <Button asChild variant="outline" size="icon" aria-label="Previous day"><Link to="/menu/$date" params={{ date: dateKey(dayAt(-1, selected)) }} search={search}><ChevronLeft /></Link></Button>}
        {offset < maxOffset && <Button asChild variant="outline" size="icon" aria-label="Next day"><Link to="/menu/$date" params={{ date: dateKey(dayAt(1, selected)) }} search={search}><ChevronRight /></Link></Button>}
      </div>
    </PageHeader>
    <Tabs key={date} defaultValue={focusMeal ?? "breakfast"}>
      <TabsList className="mb-5 grid h-auto w-full grid-cols-3 gap-1 bg-transparent p-0">
        {MEALS.map((meal) => {
          const pending = residentApprovalCount(status?.pending.filter((p) => p.meal === meal) ?? []);
          const approved = status?.approved.some((p) => p.meal === meal);
          const unresolved = status?.unresolved.some((c) => c.meal === meal);
          return <TabsTrigger key={meal} value={meal} className="min-h-16 flex-col gap-1 border border-transparent text-base data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            {MEAL_LABEL[meal]}<span className={`text-[11px] font-normal ${offset >= 0 && pending ? "rounded-md bg-danger-soft px-1.5 py-0.5 text-destructive" : ""}`}>{offset < 0 ? "Past menu" : pending ? `${pending} to approve` : unresolved ? "Needs approval" : "Approved"}</span>
          </TabsTrigger>;
        })}
      </TabsList>
      {MEALS.map((meal) => <TabsContent key={meal} value={meal}>
        <div id={`meal-focus-${meal}`} className={`scroll-mt-6 rounded-xl ${focus && focusMeal === meal ? "border-2 border-warning p-2" : ""}`}>
          {offset < 0 ? <PlannedMeal meal={meal} offset={offset} reference={reference} /> : <MealSection meal={meal} offset={offset} reference={reference} />}
        </div>
      </TabsContent>)}
    </Tabs>
  </>;
}