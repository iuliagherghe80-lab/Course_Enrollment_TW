import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";

const testDbPath = path.resolve("./data/admin-reports.test.sqlite");
process.env.DB_STORAGE = testDbPath;
process.env.JWT_SECRET = "test-secret-key-reports";

const { connectDatabase, sequelize } = await import("../src/db/index.js");
const { createSchema } = await import("../src/db/schema.js");
const { User } = await import("../src/models/User.js");
const { Course } = await import("../src/models/Course.js");
const { Enrollment } = await import("../src/models/Enrollment.js");
const { signAuthToken } = await import("../src/middleware/auth.js");
const adminReportsRouter = (await import("../src/routes/adminReports.js")).default;
const { notFoundHandler, errorHandler } = await import("../src/middleware/errorHandle.js");

const app = express();
app.use(express.json());
app.use("/api/admin", adminReportsRouter);
app.use(notFoundHandler);
app.use(errorHandler);

let server;
let baseUrl;
let adminToken;
let studentToken;

test.before(async () => {
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${testDbPath}${suffix}`;
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }

  await connectDatabase();
  await createSchema();

  const [admin, s1, s2, s3] = await User.bulkCreate([
    { email: "rep-admin@test.ro", passwordHash: "h:1", fullName: "Admin", role: "ADMIN" },
    { email: "rep-s1@test.ro", passwordHash: "h:2", fullName: "S1", role: "STUDENT" },
    { email: "rep-s2@test.ro", passwordHash: "h:3", fullName: "S2", role: "STUDENT" },
    { email: "rep-s3@test.ro", passwordHash: "h:4", fullName: "S3", role: "STUDENT" },
  ]);

  adminToken = signAuthToken({ sub: admin.id, email: admin.email, role: "ADMIN" }, process.env.JWT_SECRET);
  studentToken = signAuthToken({ sub: s1.id, email: s1.email, role: "STUDENT" }, process.env.JWT_SECRET);

  const [c1, c2] = await Course.bulkCreate([
    {
      code: "REP101",
      title: "Curs plin",
      department: "CSIE",
      credits: 5,
      capacity: 2,
      enrolledCount: 2,
      semester: 1,
      year: 2026,
      enrollStart: new Date("2026-09-01"),
      enrollEnd: new Date("2026-12-31"),
    },
    {
      code: "REP102",
      title: "Curs gol",
      department: "MATE",
      credits: 4,
      capacity: 10,
      enrolledCount: 0,
      semester: 2,
      year: 2026,
      enrollStart: new Date("2026-09-01"),
      enrollEnd: new Date("2026-12-31"),
    },
  ]);

  await Enrollment.bulkCreate([
    { studentId: s1.id, courseId: c1.id, status: "ENROLLED", waitlistPosition: null },
    { studentId: s2.id, courseId: c1.id, status: "ENROLLED", waitlistPosition: null },
    { studentId: s3.id, courseId: c1.id, status: "WAITLISTED", waitlistPosition: 1 },
    { studentId: s3.id, courseId: c2.id, status: "CANCELLED", waitlistPosition: null },
  ]);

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
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
});

test("rapoartele intorc 401 fara token si 403 pentru STUDENT", async () => {
  const noAuth = await fetch(`${baseUrl}/api/admin/reports`);
  assert.equal(noAuth.status, 401);

  const asStudent = await fetch(`${baseUrl}/api/admin/reports`, {
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  assert.equal(asStudent.status, 403);
});

test("ADMIN primeste summary si grad de ocupare corect per curs", async () => {
  const res = await fetch(`${baseUrl}/api/admin/reports`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.summary.totalCourses, 2);
  assert.equal(body.summary.totalCapacity, 12);
  assert.equal(body.summary.totalEnrolled, 2);
  assert.equal(body.summary.totalWaitlisted, 1);
  assert.equal(body.summary.overallOccupancyPercent, 16.7);

  assert.equal(body.items.length, 2);
  assert.equal(body.items[0].code, "REP101");
  assert.equal(body.items[0].occupancyPercent, 100);
  assert.equal(body.items[0].waitlistCount, 1);
  assert.equal(body.items[1].code, "REP102");
  assert.equal(body.items[1].occupancyPercent, 0);
  assert.equal(body.items[1].waitlistCount, 0);
});

test("filtrele, paginarea si validarea parametrilor functioneaza corect", async () => {
  const filtered = await fetch(`${baseUrl}/api/admin/reports?department=CSIE&semester=1&year=2026&limit=500`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(filtered.status, 200);
  const body = await filtered.json();
  assert.equal(body.total, 1);
  assert.equal(body.limit, 100);
  assert.equal(body.items[0].code, "REP101");

  const badSort = await fetch(`${baseUrl}/api/admin/reports?sort=id;DROP`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(badSort.status, 400);

  const badOrder = await fetch(`${baseUrl}/api/admin/reports?order=random`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(badOrder.status, 400);

  const badSemester = await fetch(`${baseUrl}/api/admin/reports?semester=3`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(badSemester.status, 400);

  const badPage = await fetch(`${baseUrl}/api/admin/reports?page=0`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(badPage.status, 400);
});