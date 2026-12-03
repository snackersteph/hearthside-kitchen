import { Check } from "lucide-react";
import { ORDER_PROGRESS_LABEL, type OrderProgress } from "@/lib/kitchen/order-display";
import { cn } from "@/lib/utils";

const STEPS: OrderProgress[] = ["awaiting-approval", "ordered", "awaiting-delivery", "received"];

/** Small coloured label for one order's place in the shared progress vocabulary. */
export function OrderProgressBadge({ progress, className }: { progress: OrderProgress; className?: string }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
    progress === "received" ? "bg-success-soft text-success" : progress === "awaiting-delivery" ? "bg-warning-soft text-warning" : progress === "awaiting-approval" ? "bg-danger-soft text-destructive" : "bg-muted text-muted-foreground", className)}>{ORDER_PROGRESS_LABEL[progress]}</span>;
}

/** The four order stages in sequence; stock is added only at the last one. */
export function OrderProgressSteps({ status }: { status: string }) {
  const current = STEPS.findIndex((step) => ORDER_PROGRESS_LABEL[step] === status);
  if (current < 0) return null;
  return <div>
    <ol aria-label="Order progress" className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-4">
      {STEPS.map((step, index) => <li key={step} aria-current={index === current ? "step" : undefined} className="flex min-w-0 items-center gap-2 text-sm">
        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", index < current ? "bg-success/15 text-success" : index === current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{index < current ? <Check className="size-3.5" /> : index + 1}</span>
        <span className={cn("min-w-0", index === current ? "font-semibold text-foreground" : "text-muted-foreground")}>{ORDER_PROGRESS_LABEL[step]}</span>
      </li>)}
    </ol>
    <p className="mt-3 text-xs text-muted-foreground">{current === 3 ? "Delivery confirmed — these quantities are in food stock." : "Food stock increases only when the delivery is confirmed as received."}</p>
  </div>;
}
