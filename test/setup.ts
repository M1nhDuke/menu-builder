import { vi } from "vitest";

// Services revalidate Next's cache on writes; outside Next there is no cache to revalidate.
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
