import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";

const testDbPath = path.resolve("./data/auth.test.sqlite");
process.env.DB_STORAGE = testDbPath;
process.env.JWT_SECRET = "test-secret-key-for-ci";

const { connectDatabase, sequelize } = await import("../src/db/index.js");
const { createSchema } = await import("../src/db/schema.js");
const { User } = await import("../src/models/User.js");
const authRouter = (await import("../src/routes/auth.js")).default;
const { requireAuth, requireRole } = await import("../src/middleware/auth.js");
const { notFoundHandler, errorHandler } = await import("../src/middleware/errorHandle.js");

const app = express();
app.use(express.json());
app.use("/api/auth", authRouter);
app.get("/api/admin-check", requireAuth, requireRole("ADMIN"), (req, res) => {
  res.json({ ok: true, user: req.user });
});
app.use(notFoundHandler);
app.use(errorHandler);

let server;
let baseUrl;

test.before(async () => {
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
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