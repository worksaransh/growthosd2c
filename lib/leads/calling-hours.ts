// Calls to customers are made between 9 AM and 9 PM India time only (TRAI's rule for commercial calls); a person who asks not to be called is marked "Do not call again".
export const CALL_FROM_HOUR = 9;
export const CALL_TO_HOUR = 21;

/** The hour (0-23) in India right now. */
export function istHour(now: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(now));
}

export const insideCallingHours = (now: Date): boolean => {
  const h = istHour(now);
  return h >= CALL_FROM_HOUR && h < CALL_TO_HOUR;
};
