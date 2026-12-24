// Maps a Better Auth client error to a message key in the "Auth" namespace,
// so users never see the library's English-only messages.
const byCode: Record<string, string> = {
  USER_ALREADY_EXISTS: "userExists",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "userExists",
  INVALID_EMAIL_OR_PASSWORD: "invalidCredentials",
  PASSWORD_TOO_SHORT: "passwordHint",
  EMAIL_NOT_VERIFIED: "notVerified",
  INVALID_TOKEN: "resetInvalid",
};

export function authErrorKey(error: { status: number; code?: string }) {
  if (error.status === 429) return "tooManyRequests";
  return (error.code && byCode[error.code]) || "genericError";
}
