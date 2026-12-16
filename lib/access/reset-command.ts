// The command the "Forgot password" screen shows for resetting a password from the machine that runs the app.
// The email is typed by a visitor and ends up in a line someone will paste into a terminal, so anything that
// isn't a plain address is left out in favour of a placeholder.
const SAFE_EMAIL = /^[^\s;&|<>$`"'\\()*?!{}[\]~#%^]+@[^\s;&|<>$`"'\\()*?!{}[\]~#%^]+\.[^\s;&|<>$`"'\\()*?!{}[\]~#%^]+$/;

export const EMAIL_PLACEHOLDER = "you@example.com";

export function resetCommand(email: string): string {
  const trimmed = email.trim();
  return `npm run db:reset-password -- ${SAFE_EMAIL.test(trimmed) ? trimmed : EMAIL_PLACEHOLDER}`;
}
