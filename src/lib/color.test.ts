import { expect, test } from "vitest";
import { textColorOn } from "./color";

test("text on an accent color stays readable", () => {
  expect(textColorOn("#7c2d12")).toBe("#ffffff"); // dark brown
  expect(textColorOn("#000000")).toBe("#ffffff");
  expect(textColorOn("#fde047")).toBe("#000000"); // yellow
  expect(textColorOn("#ffffff")).toBe("#000000");
});
