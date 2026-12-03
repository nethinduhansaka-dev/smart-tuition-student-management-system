// The institute is in Sri Lanka. Date-only rules must not depend on the server's timezone.
export const instituteToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
