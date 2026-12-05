import { createRequire } from "node:module";
import { stat } from "node:fs/promises";
import pdfmake from "pdfmake";
import sharp from "sharp";
import { fail } from "../../utils/errors.js";
import { studentCardDefinition } from "./student-card.js";

const require = createRequire(import.meta.url);
const font = (family, subset) => {
  const file = (weight) =>
    require.resolve(
      `@fontsource/${family}/files/${family}-${subset}-${weight}-normal.woff`,
    );
  return { normal: file(400), bold: file(700) };
};
const fonts = {
  Latin: font("noto-sans", "latin"),
  LatinExtended: font("noto-sans", "latin-ext"),
  Sinhala: font("noto-sans-sinhala", "sinhala"),
  Tamil: font("noto-sans-tamil", "tamil"),
};
const allowedFonts = new Set(Object.values(fonts).flatMap(Object.values));
pdfmake.addFonts(fonts);
pdfmake.setLocalAccessPolicy((path) => allowedFonts.has(path));
pdfmake.setUrlAccessPolicy(() => false);

const navy = "#142842";
const green = "#17634E";
const ink = "#20334C";
const muted = "#4C6075";
const line = "#D6E0E8";
const alternating = "#F3F7FA";
const tint = "#E9F3EE";
const margin = 42;

function text(value, style = {}) {
  const clean = String(value ?? "").replace(
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,
    "",
  );
  const runs = clean.split(
    /([\u0d80-\u0dff][\u0d80-\u0dff\u200c\u200d]*|[\u0b80-\u0bff][\u0b80-\u0bff\u200c\u200d]*|[\u0100-\u024f]+)/u,
  );
  return {
    ...style,
    text: runs.filter(Boolean).map((run) => ({
      text: run,
      font: /^[\u0d80-\u0dff]/u.test(run)
        ? "Sinhala"
        : /^[\u0b80-\u0bff]/u.test(run)
          ? "Tamil"
          : /^[\u0100-\u024f]/u.test(run)
            ? "LatinExtended"
            : "Latin",
    })),
  };
}

const tableLayout = {
  hLineWidth: (index) => (index === 0 ? 0 : 0.5),
  vLineWidth: () => 0,
  hLineColor: () => line,
  fillColor: (index) =>
    index === 0 ? navy : index % 2 ? "#FFFFFF" : alternating,
  paddingLeft: () => 8,
  paddingRight: () => 8,
  paddingTop: (index) => (index === 0 ? 6 : 4),
  paddingBottom: (index) => (index === 0 ? 6 : 4),
};
const sectionTitle = (title, columns) => [
  {
    ...text(title, { color: "#FFFFFF", bold: true, fontSize: 10 }),
    colSpan: columns,
  },
  ...Array.from({ length: columns - 1 }, () => ({})),
];
const rightAligned = (value) =>
  typeof value === "number" || String(value).startsWith("LKR ");

function sectionBlock(section, compact = false) {
  const columns = section.columns || [
    ["Field", compact ? 80 : 126],
    ["Details", "*"],
  ];
  const rows = section.rows || section.pairs;
  const headers = [sectionTitle(section.title, columns.length)];
  if (section.columns)
    headers.push(
      columns.map(([label], index) =>
        text(label, {
          bold: true,
          color: navy,
          fillColor: "#E3EBF1",
          alignment: rightAligned(section.rows[0]?.[index]) ? "right" : "left",
        }),
      ),
    );
  const body = rows.length
    ? rows.map((row) =>
        row.map((value, index) =>
          text(value, {
            bold: Boolean(section.pairs && index === 0),
            color: section.pairs && index === 0 ? muted : ink,
            alignment:
              section.columns && rightAligned(value) ? "right" : "left",
          }),
        ),
      )
    : [
        {
          ...text("No records match the selected criteria.", { color: muted }),
          colSpan: columns.length,
        },
        ...Array.from({ length: columns.length - 1 }, () => ({})),
      ];

  return {
    margin: [0, 0, 0, 14],
    layout: tableLayout,
    table: {
      widths: columns.map(([, width]) => width),
      headerRows: headers.length,
      dontBreakRows: true,
      keepWithHeaderRows: 1,
      body: [...headers, ...body],
    },
  };
}

function metricsBlock(metrics) {
  return {
    unbreakable: true,
    margin: [0, 0, 0, 16],
    columnGap: 8,
    columns: metrics.map(([label, value]) => ({
      layout: {
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingLeft: () => 9,
        paddingRight: () => 9,
        paddingTop: () => 8,
        paddingBottom: () => 8,
      },
      table: {
        widths: ["*"],
        body: [
          [
            {
              fillColor: tint,
              stack: [
                text(label, {
                  fontSize: 8,
                  bold: true,
                  color: green,
                  margin: [0, 0, 0, 3],
                }),
                text(value, { fontSize: 14, bold: true, color: navy }),
              ],
            },
          ],
        ],
      },
    })),
  };
}

async function logoData(path) {
  if (!path) return undefined;
  try {
    const file = await stat(path);
    if (!file.isFile() || file.size > 2 * 1024 * 1024)
      throw new Error("Invalid size");
    const image = sharp(path, { limitInputPixels: 4_000_000 });
    const meta = await image.metadata();
    if (
      !["png", "jpeg", "webp"].includes(meta.format) ||
      (meta.pages || 1) !== 1
    )
      throw new Error("Invalid format");
    const bytes = await image
      .resize(160, 160, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    fail(
      500,
      "DOCUMENT_LOGO",
      "The configured institute logo is unavailable. Ask an administrator to check the logo file.",
    );
  }
}

export async function renderDocument(document, institute) {
  const {
    title,
    group,
    reference,
    generated,
    filters,
    metrics,
    sections,
    signature,
    identity,
  } = document;
  const logo = await logoData(institute.logoPath);
  if (identity)
    return pdfmake
      .createPdf(studentCardDefinition(document, institute, logo, text))
      .getBuffer();
  const financialSlip =
    document.key === "payment-receipt" || document.key === "fee-invoice";
  const wideReport = [
    "class-fees",
    "outstanding-payments",
    "payment-history",
    "financial-summary",
  ].includes(document.key);
  const bodySections = financialSlip
    ? [
        {
          columnGap: 12,
          columns: sections
            .slice(0, 2)
            .map((section) => sectionBlock(section, true)),
        },
        ...sections.slice(2).map((section) => sectionBlock(section)),
      ]
    : (sections || []).map((section) => sectionBlock(section));
  const definition = {
    pageSize: "A4",
    pageOrientation: wideReport ? "landscape" : "portrait",
    pageMargins: [margin, 114, margin, 54],
    info: {
      title,
      author: institute.name,
      subject: `${group} document - ${reference}`,
    },
    defaultStyle: {
      font: "Latin",
      fontSize: 8.6,
      color: ink,
      lineHeight: 1.12,
    },
    background: (_page, size) => ({
      canvas: [
        { type: "rect", x: 0, y: 0, w: size.width, h: 95, color: navy },
        { type: "rect", x: 0, y: 95, w: size.width, h: 3, color: green },
      ],
    }),
    header: () => ({
      margin: [margin, 16, margin, 0],
      columnGap: 11,
      columns: [
        logo
          ? { width: 43, image: logo, fit: [43, 43] }
          : {
              width: 42,
              ...text("STSMS", {
                color: "#ABE0C5",
                bold: true,
                fontSize: 10,
                margin: [0, 4, 0, 0],
              }),
            },
        {
          width: "*",
          stack: [
            text(institute.name, {
              color: "#FFFFFF",
              fontSize: 16,
              bold: true,
              margin: [0, 0, 0, 3],
            }),
            text(institute.address, { color: "#DCE6F1", fontSize: 8 }),
          ],
        },
        {
          width: 136,
          stack: [institute.phone, institute.email, institute.website]
            .filter(Boolean)
            .map((value) =>
              text(value, {
                color: "#DCE6F1",
                fontSize: 8,
                alignment: "right",
                margin: [0, 1, 0, 1],
              }),
            ),
        },
      ],
    }),
    footer: (page, count, size) => ({
      margin: [margin, 5, margin, 0],
      stack: [
        {
          canvas: [
            {
              type: "line",
              x1: 0,
              y1: 0,
              x2: size.width - margin * 2,
              y2: 0,
              lineWidth: 0.5,
              lineColor: line,
            },
          ],
        },
        {
          margin: [0, 7, 0, 0],
          columns: [
            text(reference, { color: muted, fontSize: 8 }),
            text(`Page ${page} of ${count}`, {
              color: muted,
              fontSize: 8,
              alignment: "right",
            }),
          ],
        },
      ],
    }),
    content: [
      text(group.toUpperCase(), {
        color: green,
        bold: true,
        fontSize: 9,
        characterSpacing: 1.3,
      }),
      text(title, {
        fontSize: 24,
        bold: true,
        color: navy,
        margin: [0, 2, 0, 5],
      }),
      text(
        [
          `Reference ${reference}`,
          `Generated ${generated}`,
          institute.academicYear && `Academic year ${institute.academicYear}`,
        ]
          .filter(Boolean)
          .join("   |   "),
        {
          color: muted,
          fontSize: 8.6,
          margin: [0, 0, 0, filters.length ? 6 : 16],
        },
      ),
      ...(filters.length
        ? [
            text(filters.join("   |   "), {
              color: muted,
              fontSize: 8.6,
              margin: [0, 0, 0, 15],
            }),
          ]
        : []),
      ...(metrics?.length ? [metricsBlock(metrics)] : []),
      ...bodySections,

      ...(signature
        ? [
            {
              unbreakable: true,
              margin: [0, 25, 0, 0],
              stack: [
                {
                  canvas: [
                    {
                      type: "line",
                      x1: 0,
                      y1: 0,
                      x2: 150,
                      y2: 0,
                      lineWidth: 0.7,
                      lineColor: muted,
                    },
                  ],
                },
                text(signature, {
                  color: muted,
                  fontSize: 8,
                  margin: [0, 4, 0, 0],
                }),
              ],
            },
          ]
        : []),
    ],
  };
  return pdfmake.createPdf(definition).getBuffer();
}
