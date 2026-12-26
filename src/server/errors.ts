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
  | "INVALID_IMAGE"
  // Plan limits: adding more of something the effective plan does not allow.
  | "LIMIT_RESTAURANTS"
  | "LIMIT_MENUS"
  | "LIMIT_DISHES"
  | "LIMIT_LANGUAGES"
  | "LIMIT_SEATS"
  | "LIMIT_DISH_PHOTOS"
  | "LIMIT_HISTORY"
  // The organization has used its trial, or is not on Free.
  | "TRIAL_UNAVAILABLE"
  // The organization already pays, or has a complimentary plan: changes go through the billing portal.
  | "CHECKOUT_UNAVAILABLE"
  // Deletion: the typed organization name or email doesn't match.
  | "CONFIRMATION_MISMATCH"
  // Admin: only a trial that was started can be extended.
  | "NO_TRIAL";

export class DomainError extends Error {
  constructor(public readonly code: DomainErrorCode) {
    super(code);
  }
}
