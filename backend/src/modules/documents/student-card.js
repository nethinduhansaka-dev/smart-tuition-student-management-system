const segmenter = new Intl.Segmenter();
const compact = (value, max) => {
  const chars = [
    ...segmenter.segment(
      String(value || "")
        .replace(/\s+/g, " ")
        .trim(),
    ),
  ];
  return chars.length > max
    ? chars
        .slice(0, max - 1)
        .map(({ segment }) => segment)
        .join("") + "…"
    : chars.map(({ segment }) => segment).join("");
};

export function studentCardDefinition(
  { identity, generated },
  institute,
  logo,
  text,
) {
  // ID-1 card proportions at actual print size, centered on A4 for trimming.
  const width = (85.6 * 72) / 25.4;
  const height = (53.98 * 72) / 25.4;
  const left = (595.28 - width) / 2;
  const top = 58;
  const forest = "#07584A";
  const mint = "#55D7A6";
  const ink = "#102F28";
  const at = (node, x, y) => ({
    ...node,
    absolutePosition: { x: left + x, y: top + y },
  });
  const line = (value, x, y, columnWidth, style) =>
    at({ columns: [{ width: columnWidth, ...text(value, style) }] }, x, y);
  const shape = (x, y, w, h, fill, r) => ({
    type: "rect",
    x,
    y,
    w,
    h,
    r,
    color: fill,
  });
  const name = compact(identity.student, 46);
  const initials = identity.student
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(
      (word) =>
        segmenter.segment(word)[Symbol.iterator]().next().value?.segment || "",
    )
    .join("");
  return {
    pageSize: "A4",
    pageMargins: [0, 0, 0, 0],
    info: { title: "Student ID Card", author: institute.name },
    defaultStyle: { font: "Latin", fontSize: 8, color: ink },
    content: [
      at(
        {
          canvas: [
            {
              ...shape(0, 0, width, height, "#EAF6D4", 10),
              linearGradient: ["#8BD7B5", "#EDF4D3", "#FCF2D1"],
            },
            shape(0, 0, width, 33, forest, 10),
            shape(0, 20, width, 13, forest),
            shape(width - 48, 8, 37, 9, "#2AB98B", 5),
            shape(width - 28, 19, 17, 4, "#92E6BF", 2),
            shape(0, 129, width, height - 129, forest, 10),
            shape(0, 129, width, 12, forest),
            shape(11, 137, 20, 8, "#2AB98B", 4),
            shape(12, 60, 45, 56, "#287B65", 4),
            shape(13, 61, 43, 54, "#D5EFDE", 3),
            shape(170, 58, 64, 64, "#FFFFFF", 4),
          ],
        },
        0,
        0,
      ),
      logo
        ? at({ image: logo, fit: [21, 22] }, 12, 6)
        : line("S", 13, 8, 19, { fontSize: 14, bold: true, color: mint }),
      line(compact(institute.name, 36), 37, 5, 148, {
        bold: true,
        fontSize: 11,
        color: "#FFFFFF",
      }),
      line(compact(institute.address, 38), 37, 21, 146, {
        fontSize: 5.8,
        color: "#C6ECDD",
      }),
      line("STUDENT ID CARD", 12, 38, 219, {
        bold: true,
        fontSize: 13,
        color: forest,
      }),
      identity.photo
        ? at({ image: identity.photo, width: 43, height: 54 }, 13, 61)
        : line(compact(initials, 2), 13, 78, 43, {
            fontSize: 14,
            bold: true,
            color: forest,
            alignment: "center",
          }),
      at(
        {
          columns: [
            {
              width: 101,
              stack: [
                text(name, {
                  bold: true,
                  fontSize: name.length > 25 ? 7.1 : 8.8,
                  margin: [0, 0, 0, 4],
                }),
                text("STUDENT ID", {
                  bold: true,
                  fontSize: 5.3,
                  color: forest,
                }),
                text(compact(identity.registration, 32), {
                  fontSize: 6.5,
                  margin: [0, 0, 0, 3],
                }),
                ...(identity.grade
                  ? [
                      text(`Grade ${compact(identity.grade, 16)}`, {
                        fontSize: 6.5,
                      }),
                    ]
                  : []),
                text(`Issued ${generated}`, { fontSize: 6.5 }),
              ],
            },
          ],
        },
        63,
        60,
      ),
      at(
        {
          columns: [
            {
              width: 64,
              alignment: "center",
              qr: identity.scanUrl,
              fit: 54,
              eccLevel: "M",
              background: "#FFFFFF",
              foreground: "#000000",
            },
          ],
        },
        170,
        70,
      ),
      line("STAFF RECORD", 172, 122, 60, {
        bold: true,
        fontSize: 4.8,
        color: forest,
        alignment: "center",
      }),
      line(
        institute.academicYear
          ? `Academic year ${compact(institute.academicYear, 26)}`
          : "STSMS",
        38,
        137,
        143,
        { fontSize: 6, color: "#DDF6E9" },
      ),
    ],
  };
}
