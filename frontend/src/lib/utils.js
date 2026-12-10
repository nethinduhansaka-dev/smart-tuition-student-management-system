export const money = (value) =>
  `Rs. ${Number(value).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dateLabel = (value) =>
  value
    ? new Date(`${value}T12:00:00`).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    })
    : "—";
export const initials = (name) =>
  name
    .replace(/^(Mr\.|Ms\.)\s*/, "")
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
export const grade = (value) =>
  value === "" || value == null
    ? "—"
    : value >= 96
      ? "A+"
      : value >= 75
        ? "A"
        : value >= 65
          ? "B"
          : value >= 55
            ? "C"
            : value >= 35
              ? "S"
              : "F";
export const match = (record, query) =>
  JSON.stringify(record)
    .toLowerCase()
    .includes(query.trim().toLowerCase());
export function download(name, body, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function exportCSV(title, records) {
  const keys = Object.keys(records[0] || {});
  const cell = (v) =>
    '"' +
    String(v ?? "")
      .replace(/^(\s*[=+@-]|[\t\r\n])/, "'$&")
      .replaceAll('"', '""') +
    '"';
  download(
    `${title}.csv`,
    "\uFEFF" +
    [keys, ...records.map((row) => keys.map((k) => row[k]))]
      .map((row) => row.map(cell).join(","))
      .join("\r\n"),
    "text/csv;charset=utf-8",
  );
}
