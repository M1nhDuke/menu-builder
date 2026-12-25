import { revalidateTag } from "next/cache";

export const restaurantTag = (restaurantId: string) => `restaurant:${restaurantId}`;
// Tags the "no restaurant here" result for a slug, so claiming that slug later expires it.
export const slugTag = (slug: string) => `slug:${slug}`;

// Expire immediately (not stale-while-revalidate): the next guest sees the change.
export function revalidateRestaurant(restaurantId: string, slug?: string) {
  revalidateTag(restaurantTag(restaurantId), { expire: 0 });
  if (slug) revalidateTag(slugTag(slug), { expire: 0 });
}
