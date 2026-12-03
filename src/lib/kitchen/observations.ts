import { dishById } from "./data";
import type { Observation, ObservationVersion } from "./types";

type ObservationChanges = Partial<Pick<Observation, "serviceDate" | "meal" | "dishId" | "reaction" | "severity" | "status" | "assignee" | "dueDate" | "resolution">>;

/** An entry link never expands to unrelated entries or another resident's log. */
export function residentObservations(observations: Observation[], residentId: string, observationId: string | null = null): Observation[] {
  return observations.filter((entry) => entry.residentId === residentId && (observationId === null || entry.id === observationId))
    .sort((a, b) => b.notedAt - a.notedAt);
}

/** Expand only other entries on the selected resident's service date. */
export function sameDayObservations(observations: Observation[], residentId: string, observationId: string): Observation[] {
  const selected = residentObservations(observations, residentId, observationId)[0];
  if (!selected) return [];
  return residentObservations(observations, residentId).filter((entry) => entry.id !== selected.id && entry.serviceDate === selected.serviceDate);
}

/** Capture the version being replaced, including when that version was originally saved. */
export function observationVersion(observation: Observation): ObservationVersion {
  return {
    savedAt: observation.updatedAt ?? observation.notedAt,
    serviceDate: observation.serviceDate,
    meal: observation.meal,
    dishId: observation.dishId,
    reaction: observation.reaction,
    severity: observation.severity,
    status: observation.status,
    ...(observation.assignee ? { assignee: observation.assignee } : {}),
    ...(observation.dueDate ? { dueDate: observation.dueDate } : {}),
    ...(observation.resolution ? { resolution: observation.resolution } : {}),
  };
}

/** Preserve the replaced version in the same shared observation record. */
export function reviseObservation(observation: Observation, changes: ObservationChanges, at: number): Observation {
  return {
    ...observation,
    ...changes,
    updatedAt: at,
    history: [...(observation.history ?? []), observationVersion(observation)],
  };
}

/** Current version first, followed by prior versions from newest to oldest. */
export function observationVersions(observation: Observation): ObservationVersion[] {
  return [observationVersion(observation), ...(observation.history ?? []).slice().reverse()];
}

/** A concern reads "Resolved" only when staff recorded what was done; older reviews stay "Reviewed". */
export function observationStatusLabel(observation: Pick<Observation, "severity" | "status" | "resolution">): string {
  if (observation.severity === "note") return observation.status === "reviewed" ? "Note · reviewed" : "Note only";
  if (observation.status === "open") return "Needs follow-up";
  return observation.resolution ? "Resolved" : "Reviewed";
}

export const needsFollowUp = (observation: Pick<Observation, "severity" | "status">) => observation.severity === "concern" && observation.status === "open";

const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Who owns an unresolved concern and when it is due; overdue once the due date has passed. */
export function followUpPlan(observation: Pick<Observation, "severity" | "status" | "assignee" | "dueDate">, today: string): { text: string; overdue: boolean } | null {
  if (!needsFollowUp(observation)) return null;
  const overdue = Boolean(observation.dueDate && observation.dueDate < today);
  const owner = observation.assignee ? `Assigned to ${observation.assignee}` : "Unassigned";
  const due = observation.dueDate ? `${overdue ? "overdue since" : "due"} ${shortDate(observation.dueDate)}` : "no due date";
  return { text: `${owner} · ${due}`, overdue };
}

/** Surface only unresolved concerns; informational notes and reviewed concerns do not need action. */
export function residentFollowUpCount(observations: Observation[], residentId: string): number {
  return observations.filter((entry) => entry.residentId === residentId && entry.severity === "concern" && entry.status === "open").length;
}

/** Search current entries by their human-readable details, not internal IDs alone. */
export function searchObservations(observations: Observation[], query: string): Observation[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return observations;
  return observations.filter((observation) => {
    const formattedDate = new Date(`${observation.serviceDate}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const haystack = [
      observation.id,
      observation.serviceDate,
      formattedDate,
      observation.meal,
      dishById(observation.dishId).name,
      observation.reaction,
      observation.severity,
      observation.status,
      observation.assignee ?? "",
      observation.resolution ?? "",
      observationStatusLabel(observation),
    ].join(" ").toLocaleLowerCase();
    return haystack.includes(needle);
  });
}
