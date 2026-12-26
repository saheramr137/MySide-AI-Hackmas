/** Minutes from one "HH:MM" to another on the same day. Negative when `time` has passed. */
export function minutesUntil(time: string, now: string): number {
  return toMinutes(time) - toMinutes(now);
}

function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}
