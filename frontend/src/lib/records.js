export const options = (rows, label = "name") =>
  rows.map((r) => ({
    value: r.id,
    label: r.profile?.name || r[label] || r.code || r.id,
  }));
export const nameOf = (rows, id) =>
  rows.find((r) => r.id === id)?.profile?.name ||
  rows.find((r) => r.id === id)?.name ||
  "—";
export const className = (data, id) =>
  data.classes.find((c) => c.id === id)?.code || "—";
export const moneyMinor = (n) =>
  new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" }).format(
    (n || 0) / 100,
  );
const instituteDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Colombo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const today = (now = new Date()) => instituteDate.format(now);

const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function upcomingClasses(classes, now = new Date()) {
  const date = today(now);
  const weekday = new Date(date).getUTCDay();
  return classes
    .flatMap((group) => {
      const meetingDay = weekdays.indexOf(group.day);
      if (group.status !== "Active" || meetingDay < 0 || !group.startTime)
        return [];
      const start = new Date(`${date}T${group.startTime}:00+05:30`);
      if (!Number.isFinite(+start)) return [];
      const delay = (meetingDay - weekday + 7) % 7;
      start.setUTCDate(start.getUTCDate() + delay);
      if (start < now) start.setUTCDate(start.getUTCDate() + 7);
      return [{ group, start }];
    })
    .sort(
      (a, b) => a.start - b.start || a.group.code.localeCompare(b.group.code),
    );
}
export function classPayload(c, changes = {}) {
  return {
    ...Object.fromEntries(
      [
        "code",
        "name",
        "subject",
        "teacher",
        "capacity",
        "grade",
        "room",
        "day",
        "startTime",
        "endTime",
        "status",
        "students",
      ]
        .filter((k) => c[k] !== undefined)
        .map((k) => [k, c[k]]),
    ),
    ...changes,
  };
}

