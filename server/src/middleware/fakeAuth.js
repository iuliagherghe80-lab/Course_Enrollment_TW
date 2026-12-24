export function fakeAuth(req, res, next) {
  if (process.env.NODE_ENV === "production") {
    return res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Autentificarea este obligatorie.",
        details: [],
      },
    });
  }

  const headerRole = req.header("test-role");
  const headerId = req.header("test-user-id");

  const role = headerRole === "ADMIN" ? "ADMIN" : "STUDENT";
  const parsedId = Number(headerId);
  const id = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : 1;

  req.user = {
    id,
    email: role === "ADMIN" ? "admin.test@local" : `student${id}.test@local`,
    role,
  };

  return next();
}