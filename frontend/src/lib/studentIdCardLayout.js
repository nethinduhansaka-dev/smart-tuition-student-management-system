export const cardLayout = {
  width: 856,
  height: 540,
  widthMm: 85.6,
  heightMm: 53.98,
  logo: { x: 88, y: 16, width: 86, height: 86 },
  instituteName: [
    { label: "ZIYORA", x: 188, baseline: 57, width: 225, fontSize: 34 },
    {
      label: "EDUCATIONAL INSTITUTE",
      x: 188,
      baseline: 80,
      width: 225,
      fontSize: 16,
    },
  ],
  photo: { x: 42, y: 205, width: 210, height: 250, radius: 21 },
  qr: { x: 689, y: 226, size: 114 },
  ink: "#101828",
  navy: "#082662",
  location: ["Akuressa, Matara,", "Sri Lanka"],
};

const graphemes = new Intl.Segmenter();
const labels = ["Student Name", "Student ID", "Grade", "Academic Year"];
const valueWidth = 270;
function widthRatio(segment) {
  if (!/^[\x20-\x7e]$/.test(segment))
    return Math.max(1, [...segment].length * 0.8);
  if (/[MW@%]/.test(segment)) return 1;
  if (/[ iIl.,:'-]/.test(segment)) return 0.4;
  if (/[mwA-Z]/.test(segment)) return 0.75;
  return 0.58;
}

const measure = (value) =>
  [...graphemes.segment(value)].reduce(
    (width, { segment }) => width + widthRatio(segment),
    0,
  );

export function cardFields({ student, registration, grade, academicYear }) {
  return [student, registration, grade, academicYear].map((value, index) => {
    const fullValue =
      typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    const display = fullValue || "—";
    let lines = [display];
    if (measure(display) * 22 > valueWidth) {
      const segments = [...graphemes.segment(display)];
      const middle = display.length / 2;
      const wordBreak = [...display.matchAll(/ /g)]
        .map(({ index: offset }) => offset)
        .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
      const offset =
        wordBreak != null && Math.abs(wordBreak - middle) < middle / 2
          ? wordBreak
          : segments[Math.floor(segments.length / 2)].index;
      if (offset)
        lines = [display.slice(0, offset).trim(), display.slice(offset).trim()];
    }
    const twoLines = lines.length > 1;
    return {
      label: labels[index],
      fullValue: display,
      lines,
      x: 360,
      y: 208 + 63 * index,
      valueSize: Math.min(
        twoLines ? 17 : 22,
        valueWidth / Math.max(...lines.map(measure)),
      ),
      valueBaseline: twoLines ? 37 : 45,
      lineHeight: 15,
    };
  });
}

export function studentCardFilename(registration) {
  return (
    "Ziyora-Student-ID-" +
    (registration.replace(/[^A-Za-z0-9_.-]/g, "_") || "student")
  );
}
