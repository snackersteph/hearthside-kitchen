export type Meal = "breakfast" | "lunch" | "dinner";
export const MEALS: Meal[] = ["breakfast", "lunch", "dinner"];
export type Allergen = "dairy" | "gluten" | "nuts" | "shellfish" | "fish" | "egg" | "soy";
export const ALLERGENS: Allergen[] = ["dairy", "gluten", "nuts", "shellfish", "fish", "egg", "soy"];
export type Diet = "vegetarian" | "low-sodium" | "diabetic" | "soft" | "pureed";
export const DIETS: Diet[] = ["vegetarian", "low-sodium", "diabetic", "soft", "pureed"];
export type DishTag = "vegetarian" | "high-sodium" | "high-sugar" | "soft" | "pureed";
export type AgentId = "dietary" | "menu" | "inventory";

export interface Resident {
  id: string;
  dietaryRevision?: number;
  name: string;
  photoUrl?: string | undefined;
  room: string;
  age: number;
  allergens: Allergen[];
  diets: Diet[];
  likes: string[];
  notes: string;
  careProfile?: Record<string, string>;
  mealInstructions?: string[];
}

export interface Ingredient {
  category?: import("./inventory-catalog").FoodCategory;
  photoUrl?: string | undefined;
  id: string;
  name: string;
  unit: string;
  stock: number;
  onOrder: number;
  vendor: string;
  packSize: number;
  unitCost: number;
  /** Days a delivery stays usable in storage; when absent, a catalog planning assumption is used or the gap is flagged. */
  shelfLifeDays?: number;
}

export interface Dish {
  id: string;
  name: string;
  meal: Meal;
  description: string;
  allergens: Allergen[];
  tags: DishTag[];
  halal?: boolean;
  vegan?: boolean;
  /** qty is per serving; unit "g"/"ml" converts to the ingredient's kg/L stock unit. */
  ingredients: { id: string; qty: number; unit?: "g" | "ml" }[];
}

export interface Decision {
  proposalId: string;
  kind: "substitution" | "purchase";
  status: "approved" | "rejected";
  at: number;
  summary: string;
  modified: boolean;
  serviceDate?: string;
  note?: string;
  /** Service week a weekly purchase decision belongs to. */
  serviceWeekId?: string;
  /** Order as reviewed, retained even after delivery, deletion or rejection. */
  purchaseDetails?: PurchaseProposal;
  alternativeScope?: { meal: Meal; fromDishId: string; dishId: string; residentSignatures: Record<string, string> };
}

/** A staff-visible record that a resident's care information was changed. */
export interface ProfileUpdate {
  demo?: boolean;
  id: string;
  residentId: string;
  at: number;
  summary: string;
  review: "open" | "seen";
  changes?: import("./profile-changes").ProfileContentChange[];
  residentName?: string;
  acknowledgedAt?: number;
}

/** One saved version of an observation, retained when staff edit or review it. */
export interface ObservationVersion {
  savedAt: number;
  serviceDate: string;
  meal: Meal;
  dishId: string;
  reaction: string;
  severity: "note" | "concern";
  status: "open" | "reviewed";
  assignee?: string;
  dueDate?: string;
  resolution?: string;
}

/** A reaction observed after a resident ate a specific meal. */
export interface Observation {
  demo?: boolean;
  id: string;
  residentId: string;
  serviceDate: string;
  meal: Meal;
  dishId: string;
  reaction: string;
  severity: "note" | "concern";
  status: "open" | "reviewed";
  notedAt: number;
  updatedAt?: number;
  /** Staff member responsible for the follow-up; empty when unassigned. */
  assignee?: string;
  /** Date (YYYY-MM-DD) the follow-up is due; empty when not set. */
  dueDate?: string;
  /** What was done about a concern; a concern is resolved only once this is recorded. */
  resolution?: string;
  history?: ObservationVersion[];
}

/** Staff edits to an agent's own description and configuration values. */
export interface AgentProfileEdit {
  summary?: string;
  duties?: string[];
  config?: Record<string, string>;
}

export interface Vendor {
  id: string;
  name: string;
  aliases: string[];
  contactName: string;
  email: string;
  phone: string;
  address: string;
  website: string;
  notes: string;
}

export interface KitchenState {
  vendors?: Vendor[];
  deletedVendorIds?: string[];
  /** Showcase emergency decisions only; never resident care instructions or serving overrides. */
  emergencyDemoApprovals?: Record<string, number>;
  inventoryReplenishmentVersion?: number;
  approvalCleanupVersion?: number;
  demoContentVersion?: number;
  mealHistoryVersion?: number;
  menuResetVersion?: number;
  /** Year-month keys (e.g. "2027-01") whose proposed menus were cleared; planning has not started. */
  clearedMonths?: string[];
  orderSnapshotVersion?: number;
  recipes?: import("./recipes").Recipe[];
  deletedRecipeIds?: string[];
  deletedIngredientIds?: string[];
  additionalResidentsVersion?: number;
  alternativePreferences?: { residentId: string; meal: Meal; fromDishId: string; dishId: string; dietarySignature?: string }[];
  seeded?: boolean;
  residentProfileVersion?: number;
  purchaseHorizonDays?: 7 | 14;
  leadTimeDays?: number;
  orders?: PurchaseOrder[];
  profileUpdates?: ProfileUpdate[];
  observations?: Observation[];
  /** Monday–Sunday service weeks moving through planning → purchasing → service. */
  weeklyPlans?: import("./weekly-schedule").WeeklyPlan[];
  /** The service week staff are currently focused on; must match a weeklyPlans id. */
  selectedWeekId?: string;
  /** Weekly agent orchestration runs and the structured handoffs they produced. */
  workflowRuns?: import("./agent-workflow").WorkflowRun[];
  agentEvents?: import("./agent-workflow").AgentEvent[];
  /** Staff-authored overrides for each agent's "what it does" and configuration. */
  agentEdits?: Partial<Record<AgentId, AgentProfileEdit>>;
  plan: Record<Meal, string>;
  scheduledPlans?: Record<string, Partial<Record<Meal, string>>>;
  scheduledOverrides?: Record<string, Partial<Record<Meal, Record<string, string>>>>;
  mealApprovals?: Record<string, Partial<Record<Meal, { signature: string; approvedAt: number }>>>;
  mealRejections?: Record<string, Partial<Record<Meal, { signature: string; rejectedAt: number }>>>;
  overrides: Record<Meal, Record<string, string>>;
  residents: Resident[];
  ingredients: Ingredient[];
  history: Decision[];
}

export interface SubstitutionProposal {
  approved?: boolean;
  id: string;
  kind: "substitution";
  agent: "menu";
  meal: Meal;
  fromDishId: string;
  serviceDate?: string;
  approvalDueDate?: string;
  dishId: string;
  residentIds: string[];
  reasons: Record<string, string[]>;
}

export interface PurchaseLine {
  ingredientId: string;
  shortage: number;
  qty: number;
}

export interface PurchaseProposal {
  horizonDays?: 7 | 14;
  deliveryDate?: string;
  neededDate?: string;
  orderByDate?: string;
  id: string;
  kind: "purchase";
  agent: "inventory";
  vendor: string;
  lines: PurchaseLine[];
  total: number;
  /** Set for weekly purchasing drafts generated from an approved weekly menu. */
  serviceWeekId?: string;
  /** Assumptions and missing information staff should check before approving. */
  flags?: string[];
}

export type Proposal = SubstitutionProposal | PurchaseProposal;

export interface PurchaseOrder {
  id: string;
  vendor: string;
  lines: PurchaseLine[];
  deliveryDate: string;
  status: "incoming" | "received";
  receivedAt?: number;
  /** Service week this order was approved for (weekly purchasing). */
  serviceWeekId?: string;
}

export interface Conflict {
  meal: Meal;
  residentId: string;
  dishId: string;
  reasons: string[];
  status: "proposal-pending" | "needs-staff";
}

export interface AgentMessage {
  id: string;
  agent: AgentId;
  to?: AgentId | "staff";
  meal?: Meal;
  text: string;
  tone: "info" | "alert" | "ok";
}
