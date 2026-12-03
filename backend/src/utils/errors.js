export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}
export const fail = (status, code, message) => {
  throw new ApiError(status, code, message);
};
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.name === "ZodError")
    return res.status(422).json({
      error: {
        code: "VALIDATION",
        message: "Please correct the indicated fields.",
        fields: error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
    });
  if (error.code === 11000)
    return res.status(409).json({
      error: {
        code: "DUPLICATE",
        message: "A record with these identifiers already exists.",
      },
    });
  if (error.type === "entity.parse.failed")
    error = new ApiError(400, "INVALID_JSON", "Invalid JSON body.");
  if (error.type === "entity.too.large")
    error = new ApiError(
      413,
      "PAYLOAD_TOO_LARGE",
      "Request body is too large.",
    );
  if (error.name === "ValidationError" || error.name === "CastError")
    error = new ApiError(422, "VALIDATION", "Invalid record values.");
  if (!error.status) console.error("Request failed:", error.name); // Never log request bodies, credentials or DB URLs.
  res.status(error.status || 500).json({
    error: {
      code: error.status ? error.code : "INTERNAL",
      message: error.status
        ? error.message
        : "The request could not be completed. Please try again.",
      ...(error.fields ? { fields: error.fields } : {}),
    },
  });
}
