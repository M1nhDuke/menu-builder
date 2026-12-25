// Fixed, legally standard lists (EU Regulation 1169/2011 Annex II). Labels live in the
// "Allergens" / "Dietary" message namespaces; owners cannot add their own.
export const ALLERGENS = [
  "gluten",
  "crustaceans",
  "eggs",
  "fish",
  "peanuts",
  "soy",
  "milk",
  "nuts",
  "celery",
  "mustard",
  "sesame",
  "sulphites",
  "lupin",
  "molluscs",
] as const;

export const DIETARY_TAGS = ["vegetarian", "vegan", "gluten_free", "spicy", "halal"] as const;

export const ITEM_STATUSES = ["available", "sold_out", "hidden"] as const;

export type Allergen = (typeof ALLERGENS)[number];
export type DietaryTag = (typeof DIETARY_TAGS)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];

// Shown next to the translated label, never alone.
export const ICONS: Record<Allergen | DietaryTag, string> = {
  gluten: "🌾",
  crustaceans: "🦐",
  eggs: "🥚",
  fish: "🐟",
  peanuts: "🥜",
  soy: "🫘",
  milk: "🥛",
  nuts: "🌰",
  celery: "🥬",
  mustard: "🟡",
  sesame: "⚪",
  sulphites: "🍷",
  lupin: "🌼",
  molluscs: "🐚",
  vegetarian: "🥕",
  vegan: "🌱",
  gluten_free: "🚫🌾",
  spicy: "🌶️",
  halal: "☪️",
};
