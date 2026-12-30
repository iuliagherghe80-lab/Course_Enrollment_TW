import { Router } from "express";
import { User } from "../models/User.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import { AUTH_COOKIE_NAME, requireAuth, signAuthToken } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandle.js";

const router = Router();

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError(500, "CONFIG_ERROR", "Lipsește configurarea JWT_SECRET.");
  }
  return secret;
}

function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 24 * 60 * 60 * 1000,
  });
}

function serializeUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  };
}

function isValidEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

router.post("/register", async (req, res, next) => {
  try {
    const rawEmail = req.body?.email;
    const password = req.body?.password;
    const fullName = req.body?.fullName ?? req.body?.full_name;

    const details = [];
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    const trimmedName = typeof fullName === "string" ? fullName.trim() : "";

    if (!isValidEmail(email)) {
      details.push({ field: "email", message: "Adresa de email este invalidă." });
    }
    if (typeof password !== "string" || password.length < 8) {
      details.push({
        field: "password",
        message: "Parola trebuie să aibă cel puțin 8 caractere.",
      });
    }
    if (trimmedName.length < 2) {
      details.push({
        field: "fullName",
        message: "Numele complet este obligatoriu.",
      });
    }

    if (details.length > 0) {
      return next(new AppError(400, "VALIDATION_ERROR", "Date de înregistrare invalide.", details));
    }

    const existing = await User.unscoped().findOne({
      where: { email },
      attributes: ["id"],
    });
    if (existing) {
      return next(new AppError(409, "EMAIL_EXISTS", "Există deja un cont cu acest email."));
    }

    const user = await User.create({
      email,
      passwordHash: hashPassword(password),
      fullName: trimmedName,
      role: "STUDENT",
    });

    const secret = getJwtSecret();
    const token = signAuthToken({ sub: user.id, email: user.email, role: user.role }, secret);
    setAuthCookie(res, token);

    return res.status(201).json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const rawEmail = req.body?.email;
    const password = req.body?.password;

    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    const details = [];
    if (!isValidEmail(email)) {
      details.push({ field: "email", message: "Email invalid sau lipsă." });
    }
    if (typeof password !== "string" || password.length === 0) {
      details.push({ field: "password", message: "Parola este obligatorie." });
    }
    if (details.length > 0) {
      return next(
        new AppError(400, "VALIDATION_ERROR", "Emailul și parola sunt obligatorii.", details)
      );
    }

    const user = await User.scope("withPassword").findOne({ where: { email } });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return next(new AppError(401, "INVALID_CREDENTIALS", "Email sau parolă incorectă."));
    }

    const secret = getJwtSecret();
    const token = signAuthToken({ sub: user.id, email: user.email, role: user.role }, secret);
    setAuthCookie(res, token);

    return res.json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/logout", (req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  return res.status(200).json({ ok: true });
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) {
      return next(new AppError(401, "UNAUTHORIZED", "Utilizatorul nu mai există."));
    }
    return res.json({ user: serializeUser(user) });
  } catch (err) {
    return next(err);
  }
});

export default router;