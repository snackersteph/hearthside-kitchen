import type { ReactNode } from "react";
import { CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One shared empty message: say why the list is empty and offer the next step.
 * `tone="clear"` is for "nothing needs attention"; the default is for filtered-out or not-yet-started lists.
 */
export function EmptyState({ title, description, tone = "empty", className, children }: { title: string; description?: string; tone?: "empty" | "clear"; className?: string; children?: ReactNode }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-9 text-center", className)}>
      {tone === "clear" && <CircleCheck className="size-5 text-success" aria-hidden />}
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {children && <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{children}</div>}
    </div>
  );
}
