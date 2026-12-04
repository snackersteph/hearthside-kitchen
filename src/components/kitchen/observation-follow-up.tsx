import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useKitchen } from "@/lib/kitchen/store";
import { dishById } from "@/lib/kitchen/data";
import { followUpPlan } from "@/lib/kitchen/observations";
import { dateKey } from "@/lib/kitchen/schedule";
import type { Observation } from "@/lib/kitchen/types";
import { cn } from "@/lib/utils";

/** Who owns an open concern and when it is due, in red once overdue. */
export function FollowUpPlanText({ observation, className }: { observation: Observation; className?: string }) {
  const { reference } = useKitchen();
  const plan = followUpPlan(observation, dateKey(reference));
  if (!plan) return null;
  return <span className={cn("text-xs", plan.overdue ? "font-semibold text-destructive" : "text-muted-foreground", className)}>{plan.text}</span>;
}

/** Opens the follow-up form for a concern: assign it, set a due date, or resolve it with a note. */
export function ObservationFollowUpButton({ observation, variant = "outline", size = "sm", className }: { observation: Observation; variant?: "default" | "outline"; size?: "sm" | "default"; className?: string }) {
  const [open, setOpen] = useState(false);
  const { state } = useKitchen();
  const name = state.residents.find((r) => r.id === observation.residentId)?.name ?? observation.residentId;
  return <>
    <Button type="button" variant={variant} size={size} className={className} aria-label={`Follow up on ${name}'s observation`} onClick={() => setOpen(true)}><ClipboardCheck />Follow up</Button>
    {open && <ObservationFollowUpDialog observation={observation} residentName={name} onClose={() => setOpen(false)} />}
  </>;
}

function ObservationFollowUpDialog({ observation, residentName, onClose }: { observation: Observation; residentName: string; onClose: () => void }) {
  const { dispatch } = useKitchen();
  const [assignee, setAssignee] = useState(observation.assignee ?? "");
  const [dueDate, setDueDate] = useState(observation.dueDate ?? "");
  const [resolution, setResolution] = useState("");

  function savePlan() {
    dispatch({ type: "planObservation", id: observation.id, assignee, dueDate });
    toast.success("Follow-up plan saved — still needs follow-up");
    onClose();
  }
  function resolve() {
    if (!resolution.trim()) { toast.error("Add a resolution note describing what was done"); return; }
    dispatch({ type: "planObservation", id: observation.id, assignee, dueDate });
    dispatch({ type: "reviewObservation", id: observation.id, resolution });
    toast.success("Follow-up resolved");
    onClose();
  }

  return <Dialog open onOpenChange={(next) => !next && onClose()}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Follow up · {residentName}</DialogTitle>
        <DialogDescription>{dishById(observation.dishId).name} · {observation.reaction}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="follow-up-assignee">Responsible staff member</Label>
            <Input id="follow-up-assignee" value={assignee} maxLength={80} onChange={(e) => setAssignee(e.target.value)} placeholder="Name" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="follow-up-due">Due date</Label>
            <Input id="follow-up-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="follow-up-resolution">Resolution note</Label>
          <Textarea id="follow-up-resolution" rows={3} maxLength={1000} value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="What was done — e.g. spoke with nursing, texture changed to minced, no further coughing at dinner." />
          <p className="text-xs text-muted-foreground">Required to resolve. Leave empty to save the plan and keep this as “Needs follow-up”.</p>
        </div>
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="outline" onClick={savePlan}>Save plan</Button>
        <Button onClick={resolve}>Resolve follow-up</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
