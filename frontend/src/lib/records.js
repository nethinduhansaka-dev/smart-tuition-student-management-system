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
export const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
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

