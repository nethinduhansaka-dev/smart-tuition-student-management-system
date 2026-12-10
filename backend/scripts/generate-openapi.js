import { writeFile } from "node:fs/promises";
import { z } from "zod";
import * as v from "../src/validators/index.js";
import { documentCatalog } from "../src/modules/documents/catalog.js";
import {
  IMAGE_TYPES,
  imageKeyPattern,
} from "../src/modules/profile-image/storage.js";
const schemas = {};
for (const [name, schema] of Object.entries({
  CreateUser: v.createUser,
  UpdateUser: v.updateUser,
  Login: v.login,
  PasswordChange: v.changePassword,
  SubjectInput: v.subject,
  ClassInput: v.classBody,
  EnrollmentInput: z.strictObject({ student: v.id }),
  AttendanceInput: v.attendance,
  FeeInput: v.fee,
  PaymentInput: v.payment,
  PaymentSlipReview: v.paymentSlipReview,
  ExaminationInput: v.examination,
  ResultsInput: v.results,
  AnnouncementInput: v.announcement,
}))
  schemas[name] = z.toJSONSchema(schema);
const id = { type: "string", pattern: "^[a-fA-F0-9]{24}$" };
const record = {
  type: "object",
  required: ["id"],
  properties: { id },
  additionalProperties: true,
};
schemas.Error = z.toJSONSchema(
  z.object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      fields: z
        .array(z.object({ path: z.string(), message: z.string() }))
        .optional(),
    }),
  }),
);
schemas.Record = record;
schemas.Page = {
  type: "object",
  required: ["data", "meta"],
  properties: {
    data: { type: "array", items: { $ref: "#/components/schemas/Record" } },
    meta: {
      type: "object",
      properties: {
        page: { type: "integer" },
        limit: { type: "integer" },
        total: { type: "integer" },
        pages: { type: "integer" },
      },
    },
  },
};
const spec = {
  openapi: "3.1.0",
  info: {
    title: "STSMS REST API",
    version: "1.0.0",
    description:
      "Prototype baseline: SRS v0.1. Record-level scope is always applied. Response field details and business constraints are documented in README.md. Money is integer LKR minor units.",
  },
  servers: [{ url: "/api/v1" }],
  security: [{ AccessCookie: [] }],
  components: {
    securitySchemes: {
      AccessCookie: {
        type: "apiKey",
        in: "cookie",
        name: "stsms_access",
        description: "Short-lived JWT bound to a server-side session.",
      },
      RefreshCookie: {
        type: "apiKey",
        in: "cookie",
        name: "stsms_refresh",
        description: "Single-use opaque refresh credential.",
      },
    },
    schemas,
  },
  paths: {},
};
const error = {
  description: "Safe error contract; no stack traces or database internals.",
  content: {
    "application/json": { schema: { $ref: "#/components/schemas/Error" } },
  },
};
function add(path, method, summary, role, input, success = 200, list = false) {
  const parameters = [];
  if (path.includes("{id}"))
    parameters.push({ name: "id", in: "path", required: true, schema: id });
  if (path.includes("{key}"))
    parameters.push({
      name: "key",
      in: "path",
      required: true,
      schema: { type: "string", pattern: imageKeyPattern.source },
    });
  if (method !== "get")
    parameters.push(
      {
        name: "X-STSMS-Request",
        in: "header",
        required: true,
        schema: { type: "string", const: "1" },
      },
      {
        name: "Origin",
        in: "header",
        required: true,
        schema: { type: "string" },
        description:
          "Must exactly match FRONTEND_ORIGIN; browsers supply this automatically.",
      },
    );
  if (list) {
    for (const [name, schema] of Object.entries({
      page: { type: "integer", minimum: 1, default: 1 },
      limit: { type: "integer", minimum: 1, maximum: 100, default: 50 },
      q: { type: "string", maxLength: 100 },
      class: id,
      student: id,
      from: { type: "string", format: "date" },
      to: { type: "string", format: "date" },
      role: { type: "string", enum: ["admin", "teacher", "student"] },
      status: { type: "string", enum: ["Active", "Inactive"] },
    }))
      parameters.push({
        name,
        in: "query",
        schema,
        description: "See README for resource-specific applicability.",
      });
  }
  (spec.paths[path] ??= {})[method] = {
    summary,
    description: `Allowed roles: ${role}. Authorization also applies to the selected records.`,
    parameters,
    responses: {
      [success]: {
        description: "Successful operation",
        content: {
          "application/json": {
            schema: list
              ? { $ref: "#/components/schemas/Page" }
              : {
                  type: "object",
                  required: ["data"],
                  properties: { data: { type: "object" } },
                },
          },
        },
      },
      400: error,
      401: error,
      403: error,
      404: error,
      409: error,
      413: error,
      415: error,
      422: error,
      429: error,
      503: error,
      500: error,
    },
    ...(input
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: `#/components/schemas/${input}` },
              },
            },
          },
        }
      : {}),
  };
}
add("/health", "get", "Database readiness", "public");
spec.paths["/health"].get.security = [];
for (const [status, value] of [
  [200, "ok"],
  [503, "unavailable"],
]) {
  spec.paths["/health"].get.responses[status] = {
    description:
      status === 200
        ? "Database connection is ready."
        : "Database connection is unavailable.",
    content: {
      "application/json": {
        schema: z.toJSONSchema(
          z.object({ data: z.object({ status: z.literal(value) }) }),
        ),
      },
    },
  };
}
add("/auth/login", "post", "Sign in", "public", "Login");
spec.paths["/auth/login"].post.security = [];
add("/auth/me", "get", "Current account", "admin, teacher, student");
add(
  "/auth/refresh",
  "post",
  "Rotate refresh credential and issue a new access JWT",
  "admin, teacher, student",
);
spec.paths["/auth/refresh"].post.security = [{ RefreshCookie: [] }];
add(
  "/auth/logout",
  "post",
  "Invalidate current session",
  "public (idempotent logout)",
);
spec.paths["/auth/logout"].post.security = [];
add(
  "/auth/password",
  "post",
  "Change own password and revoke all sessions",
  "admin, teacher, student",
  "PasswordChange",
);
for (const resource of [
  "users",
  "students",
  "teachers",
  "subjects",
  "classes",
  "attendance",
  "fees",
  "payments",
  "examinations",
  "announcements",
]) {
  const role =
    resource === "users"
      ? "admin"
      : ["fees", "payments"].includes(resource)
        ? "admin, student (own)"
        : "admin, teacher (assigned), student (own/enrolled)";
  add("/" + resource, "get", "List " + resource, role, null, 200, true);
  add("/" + resource + "/{id}", "get", "Read " + resource, role);
}
for (const path of ["/examinations", "/examinations/{id}"]) {
  spec.paths[path].get.description =
    "Published results include each visible student's rank and the number of students with a mark (rankedCount). Rank is calculated across the full exam before filtering. Equal marks share the same rank (1, 1, 3). Students receive only their own result, and rankedCount is omitted if they have no mark.";
}
for (const [path, method, title, role, schema, status] of [
  ["/users", "post", "Create account", "admin", "CreateUser", 201],
  ["/users/{id}", "patch", "Update profile/status", "admin", "UpdateUser", 200],
  ["/subjects", "post", "Create subject", "admin", "SubjectInput", 201],
  ["/subjects/{id}", "put", "Update subject", "admin", "SubjectInput", 200],
  [
    "/classes",
    "post",
    "Create class and initial roster",
    "admin",
    "ClassInput",
    201,
  ],
  [
    "/classes/{id}",
    "put",
    "Update class/schedule/assignment",
    "admin",
    "ClassInput",
    200,
  ],
  [
    "/classes/{id}/enrollments",
    "post",
    "Enroll student",
    "admin",
    "EnrollmentInput",
    201,
  ],
  [
    "/attendance",
    "put",
    "Save attendance session",
    "admin, assigned teacher",
    "AttendanceInput",
    200,
  ],
  ["/fees", "post", "Create explicit fee obligation", "admin", "FeeInput", 201],
  [
    "/payments",
    "post",
    "Record payment idempotently",
    "admin",
    "PaymentInput",
    201,
  ],
  [
    "/examinations",
    "post",
    "Configure examination",
    "admin",
    "ExaminationInput",
    201,
  ],
  [
    "/examinations/{id}/results",
    "put",
    "Replace draft or published marks",
    "assigned teacher",
    "ResultsInput",
    200,
  ],
  [
    "/announcements",
    "post",
    "Publish notice",
    "admin, assigned teacher",
    "AnnouncementInput",
    201,
  ],
  [
    "/announcements/{id}",
    "put",
    "Update notice",
    "admin, assigned teacher author",
    "AnnouncementInput",
    200,
  ],
  ["/announcements/{id}", "delete", "Delete notice", "admin", null, 200],
])
  add(path, method, title, role, schema, status);
add(
  "/payments/{id}/receipt",
  "get",
  "Saved payment receipt data",
  "admin, owning student",
);
add(
  "/reports/dashboard",
  "get",
  "Role-scoped stored-record summary",
  "admin, teacher, student",
);
for (const kind of ["students", "attendance", "payments", "examinations"])
  add(
    "/reports/" + kind,
    "get",
    "Filtered " + kind + " report",
    kind === "payments"
      ? "admin, owning student"
      : "admin, teacher (assigned), student (own)",
    null,
    200,
    true,
  );
add(
  "/documents",
  "get",
  "List available document types and filter definitions",
  "admin, teacher, student",
);
spec.paths["/documents"].get.responses[200].content[
  "application/json"
].schema.properties.data = {
  type: "array",
  items: {
    type: "object",
    required: ["key", "title", "group", "target", "filters"],
  },
};
const date = { type: "string", format: "date" };
spec.paths["/documents/{type}"] = {
  get: {
    summary: "Generate a role-scoped PDF",
    description:
      "Use GET /documents to discover the required target and optional filters for each document. The response uses Content-Disposition: inline.",
    parameters: [
      {
        name: "type",
        in: "path",
        required: true,
        schema: {
          type: "string",
          enum: documentCatalog("admin").map(({ key }) => key),
        },
      },
      ...Object.entries({
        student: id,
        teacher: id,
        class: id,
        subject: id,
        fee: id,
        payment: id,
        from: date,
        to: date,
        month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
        attendanceStatus: {
          type: "string",
          enum: ["Present", "Absent", "Late"],
        },
        paymentStatus: {
          type: "string",
          enum: ["Paid", "Partially paid", "Unpaid"],
        },
      }).map(([name, schema]) => ({ name, in: "query", schema })),
    ],
    responses: {
      200: {
        description: "Generated PDF",
        content: {
          "application/pdf": { schema: { type: "string", format: "binary" } },
        },
      },
      401: error,
      403: error,
      404: error,
      409: error,
      422: error,
      429: error,
      503: error,
    },
  },
};
add(
  "/payment-slips",
  "get",
  "List payment slips and review status",
  "admin, owning student",
);
spec.paths["/payment-slips"].get.parameters = [
  {
    name: "page",
    in: "query",
    schema: { type: "integer", minimum: 1, default: 1 },
  },
  {
    name: "limit",
    in: "query",
    schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
  },
  {
    name: "status",
    in: "query",
    schema: { type: "string", enum: ["Pending", "Approved", "Rejected"] },
  },
];
spec.paths["/payment-slips"].get.responses[200].content[
  "application/json"
].schema = { $ref: "#/components/schemas/Page" };
add(
  "/payment-slips",
  "post",
  "Submit bank transfer evidence",
  "student",
  null,
  201,
);
const submission = spec.paths["/payment-slips"].post;
submission.requestBody = {
  required: true,
  content: {
    "multipart/form-data": {
      schema: {
        type: "object",
        required: [
          "fee",
          "amountMinor",
          "date",
          "reference",
          "submissionKey",
          "slip",
        ],
        properties: {
          fee: id,
          amountMinor: { type: "string", pattern: "^\\d{1,10}$" },
          date,
          reference: { type: "string", minLength: 1, maxLength: 120 },
          submissionKey: { type: "string", format: "uuid" },
          slip: {
            type: "string",
            format: "binary",
            description: "JPEG, PNG or WebP smaller than 4 MB.",
          },
        },
      },
    },
  },
};
submission.responses[200] = {
  ...submission.responses[201],
  description: "Original submission returned for a matching retry",
};
Object.assign(submission.responses, { 413: error, 415: error, 429: error });
add(
  "/payment-slips/{id}/evidence",
  "get",
  "Read private payment slip evidence",
  "admin, owning student",
);
spec.paths["/payment-slips/{id}/evidence"].get.responses[200].content = {
  "image/webp": { schema: { type: "string", format: "binary" } },
};
add(
  "/payment-slips/{id}/review",
  "patch",
  "Approve or reject a payment slip",
  "admin",
  "PaymentSlipReview",
);
add(
  "/students/{id}/record",
  "get",
  "Read a scanned student's profile and academic record",
  "admin, assigned teacher",
);
spec.paths["/students/{id}/record"].get.description =
  "Assigned teachers receive personal information and records for their classes. Administrators also receive fees, payments and payment slip decisions.";
for (const [path, summary, role] of [
  ["/users/me/profile-image/{key}", "Read your current custom photo", "owner"],
  [
    "/users/{id}/profile-image/{key}",
    "Read an account's current directory photo",
    "admin",
  ],
  [
    "/students/{id}/record/photo",
    "Read a scanned student's profile photo",
    "admin, assigned teacher",
  ],
]) {
  add(path, "get", summary, role);
  spec.paths[path].get.responses[200].content = {
    "image/webp": { schema: { type: "string", format: "binary" } },
  };
}
add(
  "/students/{id}/id-card",
  "get",
  "Read a student's ID card details",
  "admin, owning student",
);
for (const [path, summary, role] of [
  [
    "/users/me/profile-image",
    "Upload or replace your custom photo",
    "admin, teacher, student (self)",
  ],
  [
    "/students/{id}/record/photo",
    "Upload a student's profile and ID card photo",
    "admin",
  ],
]) {
  add(path, "post", summary, role);
  spec.paths[path].post.requestBody = {
    required: true,
    content: Object.fromEntries(
      IMAGE_TYPES.map((type) => [
        type,
        {
          schema: {
            type: "string",
            format: "binary",
            description:
              "Still image up to 5 MB and 16 megapixels. Saved as a 512 × 512 WebP.",
          },
        },
      ]),
    ),
  };
}
add(
  "/users/me/profile-image",
  "delete",
  "Reset your photo to the default avatar",
  "admin, teacher, student (self)",
);
await writeFile(
  new URL("../openapi.json", import.meta.url),
  JSON.stringify(spec, null, 2) + "\n",
);
console.log(
  "Generated backend/openapi.json from implemented request validators.",
);
