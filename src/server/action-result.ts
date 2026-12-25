import { ZodError } from "zod";
import { DomainError, type DomainErrorCode } from "./errors";

export type ActionResult<T = unknown> = { ok: true; value?: T } | { ok: false; error: DomainErrorCode | "VALIDATION" };

// Server actions run a service call and return its value, or an error code the UI translates.
export async function toActionResult<T>(run: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: DomainErrorCode | "VALIDATION" }> {
  try {
    return { ok: true, value: await run() };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, error: e.code };
    if (e instanceof ZodError) return { ok: false, error: "VALIDATION" };
    throw e;
  }
}
