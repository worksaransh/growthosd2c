// What counts as an acceptable password. Pure, so the form and the server apply the same rule.
// The limits match the `db:reset-password` script.

export const MIN_PASSWORD_LENGTH = 10;
/** bcrypt silently ignores everything past 72 bytes, so longer passwords are refused rather than truncated. */
export const MAX_PASSWORD_BYTES = 72;

const encoder = new TextEncoder();

/** An error message for a new password, or null when it is acceptable. */
export function validateNewPassword(password: string, context: { email?: string; current?: string } = {}): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (encoder.encode(password).length > MAX_PASSWORD_BYTES) return `Use at most ${MAX_PASSWORD_BYTES} bytes (about ${MAX_PASSWORD_BYTES} characters).`;
  if (context.email && password.toLowerCase() === context.email.trim().toLowerCase()) return "Don't use your email address as your password.";
  if (context.current !== undefined && password === context.current) return "Choose a password you haven't used for this account just now.";
  if (new Set(password).size < 4) return "Use a password with more variety than that.";
  return null;
}
