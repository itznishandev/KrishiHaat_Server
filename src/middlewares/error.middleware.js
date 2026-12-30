export class AppError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function globalErrorHandler(err, req, res, _next) {
  const statusCode =
    err.statusCode ||
    (err.name === "ValidationError" ? 400 : err.code === 11000 ? 409 : 500);

  let message = err.message || "Internal server error.";

  if (err.code === 11000) {
    const duplicateField = Object.keys(err.keyPattern || {})[0] || "field";
    message = `A record with this ${duplicateField} already exists.`;
  } else if (err.name === "CastError") {
    return res.status(404).json({
      success: false,
      message: "Requested resource was not found.",
    });
  }

  if (statusCode >= 500) {
    console.error("[KrishiHaat Server Error]", err);
  }

  return res.status(statusCode).json({
    success: false,
    message,
    ...(err.details ? { details: err.details } : {}),
  });
}
