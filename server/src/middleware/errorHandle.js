export class AppError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Resursa nu a fost găsită.",
      details: [],
    },
  });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const status = Number.isInteger(err?.status) ? err.status : 500;
  const code =
    typeof err?.code === "string" && err.code.length > 0
      ? err.code
      : status === 400
        ? "BAD_REQUEST"
        : status === 401
          ? "UNAUTHORIZED"
          : status === 403
            ? "FORBIDDEN"
            : status === 404
              ? "NOT_FOUND"
              : status === 409
                ? "CONFLICT"
                : "INTERNAL_ERROR";

  const message =
    status >= 500
      ? "A apărut o eroare internă de server."
      : err?.message || "Cererea nu a putut fi procesată.";

  const details = Array.isArray(err?.details) ? err.details : [];

  if (status >= 500) {
    console.error(`[ERROR ${status}] ${req.method} ${req.originalUrl} - ${code}`);
  }

  return res.status(status).json({
    error: {
      code,
      message,
      details,
    },
  });
}