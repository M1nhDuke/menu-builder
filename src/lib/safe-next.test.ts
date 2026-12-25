import { expect, test } from "vitest";
import { safeNext } from "./safe-next";

test("allows same-site paths only", () => {
  expect(safeNext("/fr/invite/abc")).toBe("/fr/invite/abc");
  for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "evil", "", null]) expect(safeNext(bad)).toBeNull();
});
