// The only place plan limits are defined (the payment provider holds prices, never limits).
// Shared by the server (enforcement) and the dashboard (usage bars, locked ranges).
export const PLAN_IDS = ["free", "pro", "business"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type PlanLimits = {
  restaurants: number;
  menusPerRestaurant: number;
  dishesPerRestaurant: number;
  languages: number; // enabled per restaurant, the default included
  seats: number; // members + pending invitations
  dishPhotos: boolean;
  removeBadge: boolean;
  historyDays: number; // how far back analytics can be viewed
};

export const PLANS: Record<PlanId, PlanLimits> = {
  free: { restaurants: 1, menusPerRestaurant: 1, dishesPerRestaurant: 30, languages: 1, seats: 1, dishPhotos: false, removeBadge: false, historyDays: 30 },
  pro: { restaurants: 1, menusPerRestaurant: Infinity, dishesPerRestaurant: Infinity, languages: Infinity, seats: 2, dishPhotos: true, removeBadge: true, historyDays: 180 },
  business: { restaurants: 5, menusPerRestaurant: Infinity, dishesPerRestaurant: Infinity, languages: Infinity, seats: 10, dishPhotos: true, removeBadge: true, historyDays: 365 },
};

// One-time Pro trial: its length, and how long before its end the trial reminder goes out.
export const TRIAL = { days: 30, reminderDaysBefore: 3 };

export const ANALYTICS_RANGES = [7, 30, 90, 180, 365];
