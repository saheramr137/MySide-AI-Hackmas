const clock = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

/** "16:55" becomes "4:55 PM". Wall-clock times have no time zone, so none is applied. */
export function formatClockTime(value: string): string {
  return clock.format(new Date(`1970-01-01T${value}:00Z`));
}
