import crypto from "node:crypto";
import { AppError } from "./errorHandle.js";

export const AUTH_COOKIE_NAME = "auth_token";

function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input) {
  return Buffer.from(input, "base64url").toString("utf8");
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (typeof cookieHeader !== "string" || cookieHeader.length === 0) {
    return cookies;
  }

  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

function extractToken(req) {
  const authHeader = req.header("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const cookies = parseCookies(req.header("cookie"));
  return cookies[AUTH_COOKIE_NAME] || null;
}

export function signAuthToken(payload, secret, expiresInSeconds = 60 * 60 * 24) {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    })
  );
  const data = `${header}.${body}`;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyAuthToken(token, secret) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;

  const [header, body, sig] = parts;
  if (!header || !body || !sig) return null;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${body}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  let parsedHeader;
  let payload;
  try {
    parsedHeader = JSON.parse(base64UrlDecode(header));
    payload = JSON.parse(base64UrlDecode(body));
  } catch {
    return null;
  }

  if (parsedHeader?.alg !== "HS256") {
    return null;
  }

  if (typeof payload?.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return payload;
}

export function requireAuth(req, res, next) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return next(new AppError(500, "CONFIG_ERROR", "Lipsește configurarea JWT_SECRET."));
  }

  const token = extractToken(req);
  if (!token) {
    return next(new AppError(401, "UNAUTHORIZED", "Autentificarea este obligatorie."));
  }

  const payload = verifyAuthToken(token, secret);
  if (!payload?.sub) {
    return next(new AppError(401, "INVALID_TOKEN", "Token invalid sau expirat."));
  }

  req.user = {
    id: payload.sub,
    email: payload.email,
    role: payload.role,
  };
  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, "UNAUTHORIZED", "Autentificarea este obligatorie."));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, "FORBIDDEN", "Nu ai permisiunea necesară."));
    }
    return next();
  };
}