export class AppError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req, res, next) {
  next(new AppError(404, "NOT_FOUND", "Resursa nu a fost găsită."));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof SyntaxError && err?.status === 400 && "body" in err) {
    err = new AppError(400, "INVALID_JSON", "Corpul cererii nu este JSON valid.");
  } else if (err?.name === "SequelizeUniqueConstraintError") {
    err = new AppError(409, "CONFLICT", "Înregistrarea există deja.");
  } else if (err?.name === "SequelizeValidationError") {
    const validationDetails = (err.errors || []).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    err = new AppError(400, "VALIDATION_ERROR", "Date invalide.", validationDetails);
  } else if (err?.name === "SequelizeForeignKeyConstraintError") {
    err = new AppError(400, "INVALID_REFERENCE", "Referință invalidă în baza de date.");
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