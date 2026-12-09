import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import {
  cardFields,
  cardLayout,
} from "../../../../frontend/src/lib/studentIdCardLayout.js";

const assets = new URL(
  "../../../../frontend/public/images/branding/",
  import.meta.url,
);
const require = createRequire(import.meta.url);
const { default: qrEncoder } = require("pdfmake/js/qrEnc.js");

function qrCanvas(url, size) {
  // pdfmake rounds the module size to an integer point. Build in a larger
  // coordinate space before scaling to preserve all modules on an ID-1 card.
  const { _canvas: modules, _width: width } = qrEncoder.measure({
    qr: url,
    fit: 1000,
    eccLevel: "M",
    padding: 4,
    foreground: "#000000",
    background: "#FFFFFF",
  });
  const scale = size / width;
  return modules.map(({ x, y, w, h, ...rest }) => ({
    ...rest,
    x: x * scale,
    y: y * scale,
    w: w * scale,
    h: h * scale,
  }));
}

export async function studentCardDefinition({ identity }, institute, text) {
  const [frame, logo] = await Promise.all([
    readFile(new URL("student-id-frame.svg", assets), "utf8"),
    readFile(new URL("ziyora-icon.png", assets)),
  ]);
  const width = (cardLayout.widthMm * 72) / 25.4;
  const height = (cardLayout.heightMm * 72) / 25.4;
  const scale = width / cardLayout.width;
  const at = (node, x, y) => ({
    ...node,
    absolutePosition: { x: x * scale, y: y * scale },
  });
  const line = (value, x, baseline, columnWidth, fontSize, options = {}) =>
    at(
      {
        columns: [
          {
            width: columnWidth * scale,
            ...text(value, {
              fontSize: fontSize * scale,
              noWrap: true,
              bold: true,
              color: cardLayout.navy,
              ...options,
            }),
          },
        ],
      },
      x,
      baseline - fontSize * 1.04,
    );
  const photo = cardLayout.photo;
  const qr = cardLayout.qr;
  const mark = cardLayout.logo;
  return {
    pageSize: { width, height },
    pageMargins: [0, 0, 0, 0],
    info: { title: "Student ID Card", author: institute.name },
    defaultStyle: { font: "Latin", color: cardLayout.ink },
    content: [
      at({ svg: frame, width, height }, 0, 0),
      at(
        {
          image: `data:image/png;base64,${logo.toString("base64")}`,
          fit: [mark.width * scale, mark.height * scale],
        },
        mark.x,
        mark.y,
      ),
      ...cardLayout.instituteName.map(
        ({ label, x, baseline, width, fontSize }) =>
          line(label, x, baseline, width, fontSize),
      ),
      ...cardLayout.location.map((label, index) =>
        line(label, 487, 51 + 22 * index, 160, 17),
      ),
      line("STUDENT ID CARD", 182, 168, 493, 34, {
        color: "#FFFFFF",
        alignment: "center",
      }),
      ...(identity.photo
        ? [
            at(
              { image: identity.photo, width: (photo.width - 4) * scale },
              photo.x + 2,
              photo.y + 2,
            ),
          ]
        : []),
      ...cardFields({
        ...identity,
        academicYear: institute.academicYear,
      }).flatMap((field) => [
        line(field.label, field.x, field.y + 20, 275, 17),
        ...field.lines.map((value, index) =>
          line(
            value,
            field.x,
            field.y + field.valueBaseline + index * field.lineHeight,
            275,
            field.valueSize,
            { color: cardLayout.ink },
          ),
        ),
      ]),
      at({ canvas: qrCanvas(identity.scanUrl, qr.size * scale) }, qr.x, qr.y),
    ],
  };
}
