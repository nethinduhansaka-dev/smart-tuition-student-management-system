import { randomUUID } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { studentCardFilename } from "../../../../frontend/src/lib/studentIdCardLayout.js";
import { instituteSettings } from "../../config/institute.js";
import { instituteToday } from "../../utils/dates.js";
import { fail } from "../../utils/errors.js";
import {
  attendanceDocument,
  examinationDocument,
  operationsDocument,
} from "./academic.js";
import { accountDocument, classDocument } from "./accounts.js";
import { documentCatalog, documentRequest } from "./catalog.js";
import { className, documentContext, person } from "./context.js";
import { financeDocument } from "./finance.js";
import { renderDocument } from "./pdf.js";

function templateFor(definition) {
  const { key, group } = definition;
  if (["student-academic", "examination-results"].includes(key))
    return (_key, ctx) => examinationDocument(ctx);
  if (
    ["student-attendance", "class-attendance"].includes(key) ||
    group === "Attendance"
  )
    return attendanceDocument;
  if (group === "Finance" || ["class-fees", "student-payments"].includes(key))
    return financeDocument;
  if (["monthly-operations", "institute-performance"].includes(key))
    return operationsDocument;
  if (group === "Classes" || key === "class-summary") return classDocument;
  return accountDocument;
}

async function filterDescriptions(ctx, definition) {
  const { filters } = ctx;
  const refs =
    filters.teacher || filters.subject ? await ctx.references() : null;
  return [
    filters.from && `From ${filters.from}`,
    filters.to && `Through ${filters.to}`,
    ctx.selectedClass && className(ctx.selectedClass),
    ctx.student && definition.target !== "student" && person(ctx.student),
    filters.teacher && person(refs.teachers.get(filters.teacher)),
    filters.subject && refs.subjects.get(filters.subject)?.name,
    filters.attendanceStatus && `Attendance ${filters.attendanceStatus}`,
    filters.paymentStatus && `Payment status ${filters.paymentStatus}`,
  ].filter(Boolean);
}

function documentFilename(definition, ctx, result, academicYear) {
  if (result.identity)
    return `${studentCardFilename(result.identity.registration)}.pdf`;
  const { from, to, month } = ctx.filters;
  const fullMonth =
    from &&
    to &&
    from.endsWith("-01") &&
    from.slice(0, 7) === to.slice(0, 7) &&
    new Date(new Date(to).getTime() + 86_400_000).getUTCDate() === 1;
  const period =
    month ||
    (fullMonth
      ? from.slice(0, 7)
      : [from, to === from ? null : to].filter(Boolean).join("_")) ||
    (["class-timetable", "student-academic", "examination-results"].includes(
      definition.key,
    )
      ? academicYear
      : null);
  const target =
    result.filenameId ||
    ctx.student?.username ||
    ctx.selectedClass?.code ||
    (["payment-receipt", "fee-invoice"].includes(definition.key)
      ? result.reference
      : null);
  return (
    ["Ziyora", definition.title, target, period]
      .filter(Boolean)
      .map((part) =>
        String(part)
          .replace(/[^A-Za-z0-9-]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 75),
      )
      .filter(Boolean)
      .join("_") + ".pdf"
  );
}

export function documentRoutes(config) {
  const router = Router();
  const institute = config.institute ?? instituteSettings();
  const active = new Set();
  router.get("/", (req, res) =>
    res.json({ data: documentCatalog(req.user.role) }),
  );
  router.get(
    "/:type",
    rateLimit({
      windowMs: 60_000,
      limit: 60,
      keyGenerator: (req) => req.user.id,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: {
          code: "RATE_LIMIT",
          message: "Too many documents requested. Try again in a minute.",
        },
      },
    }),
    async (req, res) => {
      const { definition, filters } = documentRequest(
        req.params.type,
        req.user.role,
        req.query,
      );
      if (active.has(req.user.id))
        fail(
          429,
          "DOCUMENT_BUSY",
          "A document is already being prepared for this account.",
        );
      if (active.size >= 4)
        fail(
          503,
          "DOCUMENT_BUSY",
          "The document service is busy. Try again shortly.",
        );
      active.add(req.user.id);
      try {
        const ctx = await documentContext(req.user, filters);
        const result = await templateFor(definition)(
          definition.key,
          ctx,
          config,
        );
        const reference =
          result.reference || `STS-${randomUUID().slice(0, 13).toUpperCase()}`;
        const pdf = await renderDocument(
          {
            ...result,
            ...definition,
            reference,
            generated: instituteToday(),
            filters: await filterDescriptions(ctx, definition),
          },
          institute,
        );
        res
          .type("application/pdf")
          .set(
            "Content-Disposition",
            `inline; filename="${documentFilename(definition, ctx, result, institute.academicYear)}"`,
          )
          .send(pdf);
      } finally {
        active.delete(req.user.id);
      }
    },
  );
  return router;
}
