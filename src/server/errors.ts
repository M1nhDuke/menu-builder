// Expected business-rule failures. Adapters turn `code` into a translated message.
export type DomainErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "LAST_OWNER"
  | "ALREADY_MEMBER"
  | "INVITATION_INVALID"
  | "EMAIL_MISMATCH"
  | "SLUG_TAKEN"
  | "INVALID_PRICE"
  | "INVALID_LOCALE"
  | "INVALID_ORDER"
  | "INVALID_IMAGE";

export class DomainError extends Error {
  constructor(public readonly code: DomainErrorCode) {
    super(code);
  }
}
