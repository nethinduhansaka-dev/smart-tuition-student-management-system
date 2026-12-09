import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { stat } from "node:fs/promises";
import pdfmake from "pdfmake";
import sharp from "sharp";
import { fail } from "../../utils/errors.js";
import { studentCardDefinition } from "./student-card.js";
import { institutionalDefinition } from "./theme.js";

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

const officialLogo = new URL(
  "../../../../frontend/public/images/branding/ziyora-logo-transparent.png",
  import.meta.url,
);
let officialLogoData;
let configuredLogo;

async function prepareLogo(path) {
  const image = sharp(path, { limitInputPixels: 4_000_000 });
  const meta = await image.metadata();
  if (!["png", "jpeg", "webp"].includes(meta.format) || (meta.pages || 1) !== 1)
    throw new Error("Invalid logo format");
  const bytes = await image
    .resize(600, 240, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

async function logoData(path) {
  try {
    if (!path) {
      officialLogoData ??= prepareLogo(fileURLToPath(officialLogo)).catch(
        (error) => {
          officialLogoData = undefined;
          throw error;
        },
      );
      return await officialLogoData;
    }

    const file = await stat(path);
    if (!file.isFile() || file.size > 2 * 1024 * 1024)
      throw new Error("Invalid logo size");
    if (
      configuredLogo?.path !== path ||
      configuredLogo?.modified !== file.mtimeMs ||
      configuredLogo?.size !== file.size
    ) {
      configuredLogo = {
        path,
        modified: file.mtimeMs,
        size: file.size,
        image: prepareLogo(path),
      };
    }
    const entry = configuredLogo;
    try {
      return await entry.image;
    } catch (error) {
      if (configuredLogo === entry) configuredLogo = undefined;
      throw error;
    }
  } catch {
    fail(
      500,
      "DOCUMENT_LOGO",
      "The institute logo is unavailable. Ask an administrator to check the logo file.",
    );
  }
}

export async function renderDocument(document, institute) {
  const definition = document.identity
    ? await studentCardDefinition(document, institute, text)
    : institutionalDefinition(
        document,
        institute,
        await logoData(institute.logoPath),
        text,
      );
  return pdfmake.createPdf(definition).getBuffer();
}
