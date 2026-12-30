import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";

const testDbPath = path.resolve("./data/auth.test.sqlite");
process.env.DB_STORAGE = testDbPath;
process.env.JWT_SECRET = "test-secret-key-for-ci";

const { connectDatabase, sequelize } = await import("../src/db/index.js");
const { createSchema } = await import("../src/db/schema.js");
const { User } = await import("../src/models/User.js");
const { createApp } = await import("../src/index.js");
const { requireAuth, requireRole, signAuthToken, verifyAuthToken } = await import(
  "../src/middleware/auth.js"
);
const { errorHandler } = await import("../src/middleware/errorHandle.js");
const { hashPassword, verifyPassword } = await import("../src/utils/password.js");

const app = express();
app.get("/api/admin-check", requireAuth, requireRole("ADMIN"), (req, res) => {
  res.json({ ok: true, user: req.user });
});
app.use(createApp());
app.use(errorHandler);

let server;
let baseUrl;

test.before(async () => {
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${testDbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
  await connectDatabase();
  await createSchema();

  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await sequelize.close();
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${testDbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
});

test("register creeaza un STUDENT, nu accepta escaladare la ADMIN si nu intoarce passwordHash", async () => {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "student1@test.ro",
      password: "Password123!",
      fullName: "Ana Popescu",
      role: "ADMIN",
    }),
  });

  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.user.role, "STUDENT");
  assert.equal(body.user.email, "student1@test.ro");
  assert.equal("passwordHash" in body.user, false);
  assert.ok(typeof body.token === "string" && body.token.length > 0);
});

test("register duplicat intoarce 409 in formatul unic de eroare", async () => {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "student1@test.ro",
      password: "Password123!",
      fullName: "Ana Popescu",
    }),
  });

  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.error.code, "EMAIL_EXISTS");
});

test("login valid intoarce token, iar /me functioneaza cu Bearer", async () => {
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "student1@test.ro",
      password: "Password123!",
    }),
  });

  assert.equal(loginRes.status, 200);
  const { token } = await loginRes.json();

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.user.email, "student1@test.ro");
});

test("login cu parola gresita intoarce 401", async () => {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "student1@test.ro",
      password: "WrongPassword!",
    }),
  });

  assert.equal(res.status, 401);
});

test("rutele protejate intorc 401 fara token si 403 pentru STUDENT pe ruta de ADMIN", async () => {
  const noTokenRes = await fetch(`${baseUrl}/api/admin-check`);
  assert.equal(noTokenRes.status, 401);

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "student1@test.ro",
      password: "Password123!",
    }),
  });
  const { token } = await loginRes.json();

  const forbiddenRes = await fetch(`${baseUrl}/api/admin-check`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(forbiddenRes.status, 403);

  // Verificare rapida ca un ADMIN trece
  await User.update({ role: "ADMIN" }, { where: { email: "student1@test.ro" } });
  const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "student1@test.ro",
      password: "Password123!",
    }),
  });
  const adminData = await adminLogin.json();

  const okRes = await fetch(`${baseUrl}/api/admin-check`, {
    headers: { Authorization: `Bearer ${adminData.token}` },
  });
  assert.equal(okRes.status, 200);
});

test("register respinge date invalide cu 400 si detalii pe fiecare camp", async () => {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "nu-e-email",
      password: "123",
      fullName: "A",
    }),
  });

  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, "VALIDATION_ERROR");
  const fields = body.error.details.map((d) => d.field);
  assert.deepEqual(fields, ["email", "password", "fullName"]);
});

test("login respinge email inexistent si valideaza campul lipsa corect", async () => {
  const missingPasswordRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "student1@test.ro", password: "" }),
  });
  assert.equal(missingPasswordRes.status, 400);
  const missingBody = await missingPasswordRes.json();
  assert.equal(missingBody.error.code, "VALIDATION_ERROR");
  assert.deepEqual(
    missingBody.error.details.map((d) => d.field),
    ["password"]
  );

  const missingEmailRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "invalid", password: "Password123!" }),
  });
  assert.equal(missingEmailRes.status, 400);
  const missingEmailBody = await missingEmailRes.json();
  assert.deepEqual(
    missingEmailBody.error.details.map((d) => d.field),
    ["email"]
  );

  const notFoundRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "inexistent@test.ro",
      password: "Password123!",
    }),
  });
  assert.equal(notFoundRes.status, 401);
  const notFoundBody = await notFoundRes.json();
  assert.equal(notFoundBody.error.code, "INVALID_CREDENTIALS");
});

test("autentificarea functioneaza si cu cookie HttpOnly, iar logout il sterge", async () => {
  const registerRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "cookie.student@test.ro",
      password: "Password123!",
      fullName: "Cookie Student",
    }),
  });
  assert.equal(registerRes.status, 201);

  const setCookie = registerRes.headers.get("set-cookie") || "";
  assert.match(setCookie, /auth_token=/);
  assert.match(setCookie, /HttpOnly/i);
  const cookiePair = setCookie.split(";")[0];

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: cookiePair },
  });
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.user.email, "cookie.student@test.ro");

  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
  });
  assert.equal(logoutRes.status, 200);
  const clearCookie = logoutRes.headers.get("set-cookie") || "";
  assert.match(clearCookie, /auth_token=;/);
});

test("verifyAuthToken respinge token malformat, JSON invalid, alg gresit si token expirat", () => {
  const secret = process.env.JWT_SECRET;

  assert.equal(verifyAuthToken("invalid-token", secret), null);
  assert.equal(verifyAuthToken("a..c", secret), null);

  const badSigToken = `${signAuthToken({ sub: 1 }, secret)}x`;
  assert.equal(verifyAuthToken(badSigToken, secret), null);

  const expiredToken = signAuthToken({ sub: 1 }, secret, -10);
  assert.equal(verifyAuthToken(expiredToken, secret), null);

  const signRaw = (headerObj, rawPayload) => {
    const h = Buffer.from(JSON.stringify(headerObj)).toString("base64url");
    const b = Buffer.from(rawPayload).toString("base64url");
    const s = crypto.createHmac("sha256", secret).update(`${h}.${b}`).digest("base64url");
    return `${h}.${b}.${s}`;
  };

  const invalidJsonToken = signRaw({ alg: "HS256", typ: "JWT" }, "{not-json");
  assert.equal(verifyAuthToken(invalidJsonToken, secret), null);

  const wrongAlgToken = signRaw(
    { alg: "none", typ: "JWT" },
    JSON.stringify({ sub: 1, exp: Math.floor(Date.now() / 1000) + 60 })
  );
  assert.equal(verifyAuthToken(wrongAlgToken, secret), null);
});

test("requireAuth si /me trateaza lipsa JWT_SECRET, token invalid si utilizator sters", async () => {
  const invalidTokenRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: "Bearer a.b.c" },
  });
  assert.equal(invalidTokenRes.status, 401);
  const invalidBody = await invalidTokenRes.json();
  assert.equal(invalidBody.error.code, "INVALID_TOKEN");

  const ghostToken = signAuthToken(
    { sub: 999999, email: "ghost@test.ro", role: "STUDENT" },
    process.env.JWT_SECRET
  );
  const ghostRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${ghostToken}` },
  });
  assert.equal(ghostRes.status, 401);

  const originalSecret = process.env.JWT_SECRET;
  delete process.env.JWT_SECRET;
  try {
    const missingSecretRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${ghostToken}` },
    });
    assert.equal(missingSecretRes.status, 500);
    const body = await missingSecretRes.json();
    assert.equal(body.error.code, "CONFIG_ERROR");
  } finally {
    process.env.JWT_SECRET = originalSecret;
  }

  let capturedError;
  requireRole("ADMIN")({ user: null }, {}, (err) => {
    capturedError = err;
  });
  assert.equal(capturedError?.status, 401);
});

test("verifyPassword respinge hash gol, malformat sau de lungime invalida", () => {
  const validHash = hashPassword("Secret123!");
  assert.equal(verifyPassword("Secret123!", validHash), true);
  assert.equal(verifyPassword("Wrong123!", validHash), false);
  assert.equal(verifyPassword("Secret123!", ""), false);
  assert.equal(verifyPassword("Secret123!", "fara-doua-puncte"), false);
  assert.equal(verifyPassword("Secret123!", "abc:def"), false);
});

test("createApp expune health, CORS credentials, 404 JSON si respinge JSON invalid", async () => {
  const [fk] = await sequelize.query("PRAGMA foreign_keys");
  const [[jm]] = await sequelize.query("PRAGMA journal_mode");
  const [[bt]] = await sequelize.query("PRAGMA busy_timeout");
  assert.equal(fk.foreign_keys, 1);
  assert.equal(jm.journal_mode, "wal");
  assert.equal(bt.timeout, 5000);

  const healthRes = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "http://localhost:5173" },
  });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get("access-control-allow-credentials"), "true");

  const notFoundRes = await fetch(`${baseUrl}/api/ruta-inexistenta`);
  assert.equal(notFoundRes.status, 404);
  const notFoundBody = await notFoundRes.json();
  assert.equal(notFoundBody.error.code, "NOT_FOUND");

  const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid-json",
  });
  assert.equal(badJsonRes.status, 400);
  const badJsonBody = await badJsonRes.json();
  assert.equal(badJsonBody.error.code, "INVALID_JSON");
});

test("errorHandler mapeaza erorile Sequelize si ascunde detaliile erorilor 500", () => {
  const makeRes = (headersSent = false) => {
    const out = { headersSent, statusCode: null, payload: null };
    out.status = (code) => {
      out.statusCode = code;
      return out;
    };
    out.json = (body) => {
      out.payload = body;
      return out;
    };
    return out;
  };
  const req = { method: "GET", originalUrl: "/api/test" };

  let forwarded = null;
  const sentRes = makeRes(true);
  const sentErr = new Error("already-sent");
  errorHandler(sentErr, req, sentRes, (e) => {
    forwarded = e;
  });
  assert.equal(forwarded, sentErr);

  const uniqueRes = makeRes();
  errorHandler({ name: "SequelizeUniqueConstraintError" }, req, uniqueRes, () => {});
  assert.equal(uniqueRes.statusCode, 409);
  assert.equal(uniqueRes.payload.error.code, "CONFLICT");

  const validationRes = makeRes();
  errorHandler(
    {
      name: "SequelizeValidationError",
      errors: [{ path: "email", message: "invalid" }],
    },
    req,
    validationRes,
    () => {}
  );
  assert.equal(validationRes.statusCode, 400);
  assert.equal(validationRes.payload.error.code, "VALIDATION_ERROR");
  assert.deepEqual(validationRes.payload.error.details, [
    { field: "email", message: "invalid" },
  ]);

  const fkRes = makeRes();
  errorHandler({ name: "SequelizeForeignKeyConstraintError" }, req, fkRes, () => {});
  assert.equal(fkRes.statusCode, 400);
  assert.equal(fkRes.payload.error.code, "INVALID_REFERENCE");

  const internalRes = makeRes();
  errorHandler(new Error("secret stack trace"), req, internalRes, () => {});
  assert.equal(internalRes.statusCode, 500);
  assert.equal(internalRes.payload.error.code, "INTERNAL_ERROR");
  assert.doesNotMatch(internalRes.payload.error.message, /secret/i);

  for (const [status, expectedCode] of [
    [400, "BAD_REQUEST"],
    [401, "UNAUTHORIZED"],
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
    [409, "CONFLICT"],
  ]) {
    const res = makeRes();
    errorHandler({ status }, req, res, () => {});
    assert.equal(res.statusCode, status);
    assert.equal(res.payload.error.code, expectedCode);
  }
});