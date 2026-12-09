export const documentTheme = {
  navy: "#00265E",
  red: "#FF202E",
  blue: "#2563EB",
  tint: "#E2EFFC",
  paper: "#FFFFFF",
  ink: "#101828",
  muted: "#475569",
  line: "#CBD5E1",
  stripe: "#F4F8FD",
  green: "#15803D",
  amber: "#92400E",
  error: "#B91C1C",
  margin: 42,
  compactMargin: 34,
};

const wide = new Set([
  "class-timetable",
  "class-fees",
  "outstanding-payments",
  "payment-history",
  "financial-summary",
  "examination-results",
  "student-directory",
  "teacher-directory",
]);

const positive = new Set([
  "Active",
  "Paid",
  "Present",
  "Published",
  "Enrolled",
]);
const caution = new Set(["Late", "Partially paid", "Draft"]);
const negative = new Set(["Inactive", "Unpaid", "Absent", "Cancelled"]);
const statusColor = (value, t) => {
  if (positive.has(value)) return t.green;
  if (caution.has(value)) return t.amber;
  if (negative.has(value)) return t.error;
};
const isNumeric = (value) =>
  typeof value === "number" || /^(?:LKR |\d+(?:\.\d+)?%$)/.test(String(value));
const display = (value) =>
  value === undefined || value === null || value === "" ? "—" : value;

const icons = {
  Students: "M2 7l10-4 10 4-10 4-10-4zm4 3v6c3 3 9 3 12 0v-6m4-3v8",
  Teachers: "M4 4h16v12H4zm0 9 4-3 4 1 4-4m-4 9v4m-4 0h8",
  Classes: "M3 5h18v15H3zm0 5h18M7 3v4m10-4v4m-9 7h2m4 0h2",
  Finance: "M3 5h18v14H3zm0 5h18m-14 5h4",
  Attendance: "M6 5H4v16h16V5h-2M8 3h8v5H8zm0 11 3 3 5-5",
  Administration: "M3 4v16h18M7 16v-4m5 4V7m5 9V9",
};

function ribbon(t, width, y = 0) {
  const footer = y > 0;
  const height = 39;
  const svg = footer
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path fill="${t.navy}" d="M0 0H${width}V${height}H0Z"/><path fill="${t.tint}" d="M${width - 122} 0H${width}V3H${width - 128}Z"/><path fill="${t.red}" d="M${width - 157} 0h29l-6 3h-29Z"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="137" height="59" viewBox="0 0 137 59"><path fill="${t.tint}" d="M0 0h137v59C91 53 58 7 0 0Z"/><path fill="${t.red}" d="M24 0h113v49C89 43 69 9 24 0Z"/><path fill="${t.paper}" d="M47 0h90v43C96 38 75 9 47 0Z"/><path fill="${t.navy}" d="M53 0h84v39C101 33 82 9 53 0Z"/></svg>`;
  return { svg, absolutePosition: { x: footer ? 0 : width - 137, y } };
}

export function institutionalDefinition(document, institute, logo, text) {
  const t = documentTheme;
  const {
    title,
    group,
    reference,
    generated,
    filters = [],
    metrics = [],
    sections = [],
    signature,
    highlight,
  } = document;
  const compact = document.key === "payment-receipt";
  const landscape = wide.has(document.key);
  const margin = compact ? t.compactMargin : t.margin;
  const confidential =
    group === "Finance" ||
    group === "Students" ||
    [
      "class-fees",
      "student-directory",
      "teacher-directory",
      "examination-results",
    ].includes(document.key);
  const marker = {
    canvas: [{ type: "rect", x: 0, y: 0, w: 3, h: 13, color: t.red }],
    width: 3,
  };
  const thinRule = (width) => ({
    canvas: [
      {
        type: "line",
        x1: 0,
        y1: 0,
        x2: width,
        y2: 0,
        lineWidth: 0.65,
        lineColor: t.line,
      },
      { type: "rect", x: 0, y: -1, w: 36, h: 2, color: t.red },
    ],
  });

  const section = (item, narrow = false) => {
    const label = {
      stack: [
        {
          columnGap: 7,
          columns: [
            marker,
            text(item.title, { fontSize: 11, bold: true, color: t.navy }),
          ],
        },
      ],
      fillColor: t.tint,
    };
    if (item.bars) {
      return {
        unbreakable: true,
        margin: [0, 0, 0, 13],
        layout: {
          hLineWidth: () => 0.55,
          vLineWidth: () => 0.55,
          hLineColor: () => t.line,
          vLineColor: () => t.line,
          paddingLeft: () => 9,
          paddingRight: () => 9,
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
        table: {
          widths: ["*"],
          body: [
            [label],
            [
              {
                stack: item.bars.map(([name, ratio, value]) => ({
                  margin: [0, 2, 0, 3],
                  columnGap: 9,
                  columns: [
                    { width: "*", ...text(name, { fontSize: 8.5 }) },
                    {
                      width: 110,
                      canvas: [
                        {
                          type: "rect",
                          x: 0,
                          y: 3,
                          w: 110,
                          h: 7,
                          color: t.stripe,
                        },
                        {
                          type: "rect",
                          x: 0,
                          y: 3,
                          w: 110 * ratio,
                          h: 7,
                          color: t.blue,
                        },
                      ],
                    },
                    {
                      width: 86,
                      ...text(value, {
                        fontSize: 8.5,
                        bold: true,
                        alignment: "right",
                      }),
                    },
                  ],
                })),
              },
            ],
          ],
        },
      };
    }
    const headers = item.columns;
    const numeric = headers?.map(
      (_, col) =>
        item.rows.some((row) => isNumeric(row[col])) &&
        item.rows.every(
          (row) => display(row[col]) === "—" || isNumeric(row[col]),
        ),
    );
    const widths = headers
      ? headers.map(([, width]) => width)
      : [narrow ? 56 : compact ? 116 : 136, "*"];
    const span = (node) => [
      { ...node, colSpan: widths.length },
      ...widths.slice(1).map(() => ({})),
    ];
    const heading = span(label);
    const columnHead = headers?.map(([label], index) =>
      text(label, {
        bold: true,
        color: t.paper,
        alignment: numeric?.[index] ? "right" : "left",
      }),
    );
    const rows = item.rows || item.pairs;
    const body = rows.map((row) =>
      row.map((value, index) => {
        const statusColumn = headers
          ? /status|publication/i.test(headers[index][0])
          : index === 1 && /status|enrollment/i.test(row[0]);
        const state = statusColumn && statusColor(value, t);
        return text(item.blankValues && value === "" ? "" : display(value), {
          bold: Boolean(state || (item.pairs && index === 0)),
          color: state || (item.pairs && index === 0 ? t.muted : t.ink),
          alignment: numeric?.[index] ? "right" : "left",
          ...(narrow ? { fontSize: 8.5 } : {}),
        });
      }),
    );
    if (item.total)
      body.push(
        item.total.map((value, index) =>
          text(value, {
            bold: true,
            color: t.navy,
            fillColor: t.tint,
            alignment: numeric?.[index] ? "right" : "left",
          }),
        ),
      );
    const missing = span(
      text("No records match the selected criteria.", { color: t.muted }),
    );
    const headerRows = headers ? 2 : 1;
    if (item.photo) {
      const portrait = {
        image: item.photo,
        fit: [72, 84],
        margin: [0, 2, 0, 2],
      };
      return {
        margin: [0, 0, 0, 13],
        layout: {
          hLineWidth: () => 0.55,
          vLineWidth: () => 0.55,
          hLineColor: () => t.line,
          vLineColor: () => t.line,
          paddingLeft: () => 9,
          paddingRight: () => 9,
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
        table: {
          widths: ["*"],
          headerRows: 1,
          keepWithHeaderRows: 1,
          body: [
            [label],
            [
              {
                columnGap: 15,
                columns: [
                  { width: 72, stack: [portrait] },
                  {
                    width: "*",
                    stack: rows.map(([key, value]) => ({
                      margin: [0, 0, 0, 3],
                      columnGap: 8,
                      columns: [
                        {
                          width: 108,
                          ...text(key, { color: t.muted, fontSize: 8.8 }),
                        },
                        text(display(value), {
                          bold: true,
                          color: statusColor(value, t) || t.ink,
                        }),
                      ],
                    })),
                  },
                ],
              },
            ],
          ],
        },
      };
    }
    return {
      margin: [0, 0, 0, 13],
      layout: {
        hLineWidth: () => 0.55,
        vLineWidth: (i, node) =>
          i === 0 || i === node.table.widths.length ? 0.55 : 0,
        hLineColor: () => t.line,
        vLineColor: () => t.line,
        fillColor: (i) =>
          i === 0
            ? t.tint
            : headers && i === 1
              ? t.navy
              : (i - headerRows) % 2
                ? t.stripe
                : t.paper,
        paddingLeft: () => 7,
        paddingRight: () => 7,
        paddingTop: (i) =>
          i < headerRows ? (compact ? 4 : 6) : compact ? 2.5 : 4,
        paddingBottom: (i) =>
          i < headerRows ? (compact ? 4 : 6) : compact ? 2.5 : 4,
      },
      table: {
        widths,
        headerRows,
        dontBreakRows: true,
        keepWithHeaderRows: 1,
        body: [
          heading,
          ...(headers ? [columnHead] : []),
          ...(body.length ? body : [missing]),
        ],
      },
    };
  };

  const summary = (tiles) => ({
    unbreakable: true,
    columnGap: 7,
    margin: [0, 0, 0, 12],
    columns: tiles.map(([label, value]) => {
      const prominent = label === highlight;
      return {
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          hLineColor: () => t.line,
          vLineColor: () => t.line,
          paddingLeft: () => 8,
          paddingRight: () => 8,
          paddingTop: () => 8,
          paddingBottom: () => 8,
        },
        table: {
          widths: ["*"],
          body: [
            [
              {
                fillColor: prominent ? t.navy : t.stripe,
                stack: [
                  text(label, {
                    fontSize: 8,
                    bold: true,
                    color: prominent ? t.tint : t.muted,
                    margin: [0, 0, 0, 3],
                  }),
                  text(display(value), {
                    fontSize: compact || tiles.length > 4 ? 12 : 14,
                    bold: true,
                    color: prominent ? t.paper : t.navy,
                  }),
                ],
              },
            ],
          ],
        },
      };
    }),
  });

  const contentSections = compact
    ? [
        {
          columnGap: 10,
          columns: sections.slice(0, 2).map((item) => section(item, true)),
        },
        ...sections.slice(2).map((item) => section(item)),
      ]
    : sections.map((item) => section(item));

  return {
    pageSize: compact ? "A5" : "A4",
    pageOrientation: landscape ? "landscape" : "portrait",
    pageMargins: [margin, compact ? 79 : 100, margin, 49],
    info: { title, author: institute.name, subject: `${group} | ${reference}` },
    defaultStyle: {
      font: "Latin",
      fontSize: 9.25,
      color: t.ink,
      lineHeight: 1.12,
    },
    background: (_page, size) => ({
      stack: [ribbon(t, size.width), ribbon(t, size.width, size.height - 39)],
    }),
    header: (_page, _count, size) => ({
      stack: [
        {
          margin: [margin, compact ? 18 : 24, margin + (compact ? 30 : 69), 0],
          columnGap: 14,
          columns: [
            {
              width: institute.logoPath ? (compact ? 114 : 145) : 45,
              image: logo,
              fit: [compact ? 114 : 145, 45],
            },
            {
              width: "*",
              stack: [
                text(institute.name, {
                  bold: true,
                  fontSize: compact ? 10 : 12,
                  color: t.navy,
                }),
                text(institute.address, {
                  fontSize: 8,
                  color: t.muted,
                  margin: [0, 1, 0, 0],
                }),
                text(
                  [institute.phone, institute.email, institute.website]
                    .filter(Boolean)
                    .join("  |  "),
                  {
                    fontSize: 7,
                    color: t.muted,
                    margin: [0, 2, 0, 0],
                  },
                ),
              ],
            },
          ],
        },
        {
          ...thinRule(size.width - 2 * margin),
          absolutePosition: { x: margin, y: compact ? 68 : 86 },
        },
      ],
    }),
    footer: (page, count) => ({
      stack: [
        {
          margin: [margin, 16, margin, 0],
          columnGap: 6,
          columns: [
            {
              width: "*",
              stack: [
                text(
                  confidential
                    ? `${institute.name} | Confidential`
                    : institute.name,
                  {
                    fontSize: 8,
                    color: t.paper,
                    bold: true,
                  },
                ),
                text(`Generated ${generated}  |  ${reference}`, {
                  fontSize: 7.5,
                  color: t.tint,
                  margin: [0, 3, 0, 0],
                }),
              ],
            },
            {
              width: 72,
              ...text(`Page ${page} of ${count}`, {
                fontSize: 8.5,
                color: t.paper,
                alignment: "right",
                bold: true,
              }),
            },
          ],
        },
      ],
    }),
    content: [
      {
        margin: [0, 0, 0, 9],
        layout: {
          hLineWidth: () => 0,
          vLineWidth: () => 0,
          paddingLeft: () => 11,
          paddingRight: () => 11,
          paddingTop: () => 8,
          paddingBottom: () => 8,
        },
        table: {
          widths: ["*"],
          body: [
            [
              {
                fillColor: t.navy,
                columnGap: 9,
                columns: [
                  {
                    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><path d="${icons[group] || icons.Administration}" fill="none" stroke="${t.paper}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`,
                    width: 20,
                    margin: [0, 3, 0, 0],
                  },
                  text(title, {
                    fontSize: compact ? 19 : 21,
                    bold: true,
                    color: t.paper,
                  }),
                  {
                    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="17" height="23"><path d="M11 0H17L6 23H0Z" fill="${t.red}"/></svg>`,
                    width: 17,
                  },
                ],
              },
            ],
          ],
        },
      },
      text(
        [
          `Reference ${reference}`,
          `Generated ${generated}`,
          institute.academicYear && `Academic year ${institute.academicYear}`,
        ]
          .filter(Boolean)
          .join("   |   "),
        {
          fontSize: 8.4,
          color: t.muted,
          margin: [0, 0, 0, filters.length ? 5 : 13],
        },
      ),
      ...(filters.length
        ? [
            text(filters.join("   |   "), {
              fontSize: 8.5,
              bold: true,
              color: t.navy,
              margin: [0, 0, 0, 13],
            }),
          ]
        : []),
      ...(metrics.length ? [summary(metrics)] : []),
      ...(document.notice
        ? [
            text(document.notice, {
              fontSize: 10,
              color: t.navy,
              bold: true,
              margin: [0, 0, 0, 12],
            }),
          ]
        : []),
      ...contentSections,
      ...(signature
        ? [
            {
              unbreakable: true,
              margin: [0, compact ? 11 : 19, 0, 0],
              stack: [
                {
                  canvas: [
                    {
                      type: "line",
                      x1: 0,
                      y1: 0,
                      x2: 142,
                      y2: 0,
                      lineWidth: 0.65,
                      lineColor: t.muted,
                    },
                  ],
                },
                text(signature, {
                  fontSize: 8,
                  color: t.muted,
                  margin: [0, 4, 0, 0],
                }),
              ],
            },
          ]
        : []),
    ],
  };
}
