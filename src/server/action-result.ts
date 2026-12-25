import { ZodError } from "zod";
import { DomainError, type DomainErrorCode } from "./errors";

export type ActionResult = { ok: true } | { ok: false; error: DomainErrorCode | "VALIDATION" };

// Server actions run a service call and return an error code the UI translates.
export async function toActionResult(run: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await run();
    return { ok: true };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, error: e.code };
    if (e instanceof ZodError) return { ok: false, error: "VALIDATION" };
    throw e;
  }
}
