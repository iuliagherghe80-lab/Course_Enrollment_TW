import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";

const testDbPath = path.resolve("./data/enrollment.test.sqlite");
process.env.DB_STORAGE = testDbPath;
process.env.JWT_SECRET = "test-secret-key-for-enrollment";

const { connectDatabase, sequelize } = await import("../src/db/index.js");
const { createSchema } = await import("../src/db/schema.js");
const { User } = await import("../src/models/User.js");
const { Course } = await import("../src/models/Course.js");
const { Enrollment } = await import("../src/models/Enrollment.js");
const { canTransition, expireWaitlistForCourse } = await import(
  "../src/services/enrollmentService.js"
);
const { signAuthToken } = await import("../src/middleware/auth.js");
const enrollmentsRouter = (await import("../src/routes/enrollments.js")).default;
const { notFoundHandler, errorHandler } = await import("../src/middleware/errorHandle.js");

const app = express();
app.use(express.json());
app.use("/api", enrollmentsRouter);
app.use(notFoundHandler);
app.use(errorHandler);

let server;
let baseUrl;
let students = [];
let adminToken;

function makeToken(user) {
  return signAuthToken(
    { sub: user.id, email: user.email, role: user.role },
    process.env.JWT_SECRET
  );
}

test.before(async () => {
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${testDbPath}${suffix}`;
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }

  await connectDatabase();
  await createSchema();

  // Creăm 20 de studenți + 1 admin pentru teste și scenariul CON
  students = [];
  for (let i = 1; i <= 20; i++) {
    const user = await User.create({
      email: `stud${i}@test.ro`,
      passwordHash: "salt:hash",
      fullName: `Student ${i}`,
      role: "STUDENT",
    });
    students.push({ user, token: makeToken(user) });
  }

  const admin = await User.create({
    email: "admin.enroll@test.ro",
    passwordHash: "salt:hash",
    fullName: "Admin Test",
    role: "ADMIN",
  });
  adminToken = makeToken(admin);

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

test("canTransition permite doar tranzitiile valide", () => {
  assert.equal(canTransition("ENROLLED", "CANCELLED"), true);
  assert.equal(canTransition("WAITLISTED", "ENROLLED"), true);
  assert.equal(canTransition("WAITLISTED", "CANCELLED"), true);
  assert.equal(canTransition("WAITLISTED", "EXPIRED"), true);

  assert.equal(canTransition("CANCELLED", "ENROLLED"), false);
  assert.equal(canTransition("EXPIRED", "ENROLLED"), false);
  assert.equal(canTransition("ENROLLED", "WAITLISTED"), false);
  assert.equal(canTransition("ENROLLED", "EXPIRED"), false);
});

test("inscriere cu loc liber -> ENROLLED, dubla -> 409, fereastra inchisa -> 409", async () => {
  const now = Date.now();
  const openCourse = await Course.create({
    code: "EN101",
    title: "Algoritmi",
    department: "CSIE",
    credits: 5,
    capacity: 2,
    semester: 1,
    year: 2026,
    enrollStart: new Date(now - 3600_000),
    enrollEnd: new Date(now + 3600_000),
  });

  const closedCourse = await Course.create({
    code: "EN102",
    title: "Curs inchis",
    department: "CSIE",
    credits: 4,
    capacity: 10,
    semester: 1,
    year: 2026,
    enrollStart: new Date(now - 7200_000),
    enrollEnd: new Date(now - 3600_000),
  });

  // Înscriere validă
  const res1 = await fetch(`${baseUrl}/api/courses/${openCourse.id}/enroll`, {
    method: "POST",
    headers: { Authorization: `Bearer ${students[0].token}` },
  });
  assert.equal(res1.status, 201);
  const body1 = await res1.json();
  assert.equal(body1.enrollment.status, "ENROLLED");

  // Dublă înscriere -> 409
  const resDup = await fetch(`${baseUrl}/api/courses/${openCourse.id}/enroll`, {
    method: "POST",
    headers: { Authorization: `Bearer ${students[0].token}` },
  });
  assert.equal(resDup.status, 409);
  const bodyDup = await resDup.json();
  assert.equal(bodyDup.error.code, "ALREADY_ENROLLED");

  // Fereastră închisă -> 409
  const resClosed = await fetch(`${baseUrl}/api/courses/${closedCourse.id}/enroll`, {
    method: "POST",
    headers: { Authorization: `Bearer ${students[0].token}` },
  });
  assert.equal(resClosed.status, 409);
  const bodyClosed = await resClosed.json();
  assert.equal(bodyClosed.error.code, "WINDOW_CLOSED");
});

test("rutele de inscriere intorc 401 fara token si 403 pentru ADMIN", async () => {
  const noAuth = await fetch(`${baseUrl}/api/me/enrollments`);
  assert.equal(noAuth.status, 401);

  const asAdmin = await fetch(`${baseUrl}/api/me/enrollments`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(asAdmin.status, 403);
});

test("anularea unui ENROLLED promoveaza automat primul student WAITLISTED", async () => {
  const now = Date.now();
  const course = await Course.create({
    code: "PR201",
    title: "Baze de date",
    department: "CSIE",
    credits: 5,
    capacity: 1,
    semester: 1,
    year: 2026,
    enrollStart: new Date(now - 3600_000),
    enrollEnd: new Date(now + 3600_000),
  });

  // Student 0 intră ENROLLED
  const r0 = await fetch(`${baseUrl}/api/courses/${course.id}/enroll`, {
    method: "POST",
    headers: { Authorization: `Bearer ${students[0].token}` },
  });
  assert.equal((await r0.json()).enrollment.status, "ENROLLED");

  // Student 1 intră WAITLISTED (poziția 1)
  const r1 = await fetch(`${baseUrl}/api/courses/${course.id}/enroll`, {
    method: "POST",
    headers: { Authorization: `Bearer ${students[1].token}` },
  });
  const b1 = await r1.json();
  assert.equal(b1.enrollment.status, "WAITLISTED");
  assert.equal(b1.enrollment.waitlistPosition, 1);

  // Student 0 anulează -> Student 1 trebuie promovat în ENROLLED
  const delRes = await fetch(`${baseUrl}/api/courses/${course.id}/enroll`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${students[0].token}` },
  });
  assert.equal(delRes.status, 200);
  const delBody = await delRes.json();
  assert.equal(delBody.promotedStudentId, students[1].user.id);

  // Verificăm direct în DB
  const updatedCourse = await Course.findByPk(course.id);
  assert.equal(updatedCourse.enrolledCount, 1);

  const promoted = await Enrollment.findOne({
    where: { courseId: course.id, studentId: students[1].user.id },
  });
  assert.equal(promoted.status, "ENROLLED");
  assert.equal(promoted.waitlistPosition, null);

  // Verificăm GET /api/me/enrollments pentru Student 1
  const meRes = await fetch(`${baseUrl}/api/me/enrollments`, {
    headers: { Authorization: `Bearer ${students[1].token}` },
  });
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  const found = meBody.items.find((i) => i.courseId === course.id);
  assert.equal(found.status, "ENROLLED");
});

test("expireWaitlistForCourse trece WAITLISTED in EXPIRED dupa inchiderea ferestrei", async () => {
  const now = Date.now();
  const course = await Course.create({
    code: "EX301",
    title: "Tehnologii Web",
    department: "CSIE",
    credits: 5,
    capacity: 1,
    semester: 2,
    year: 2026,
    enrollStart: new Date(now - 3600_000),
    enrollEnd: new Date(now + 3600_000),
  });

  await Enrollment.create({
    studentId: students[2].user.id,
    courseId: course.id,
    status: "WAITLISTED",
    waitlistPosition: 1,
  });

  const future = new Date(now + 7200_000);
  const { expiredCount } = await expireWaitlistForCourse(course.id, future);
  assert.equal(expiredCount, 1);

  const row = await Enrollment.findOne({
    where: { courseId: course.id, studentId: students[2].user.id },
  });
  assert.equal(row.status, "EXPIRED");
  assert.equal(row.waitlistPosition, null);
});

test("CON: 20 de cereri concurente pentru un singur loc -> exact 1 ENROLLED, 19 WAITLISTED, fara supraalocare", async () => {
  const now = Date.now();
  const course = await Course.create({
    code: "CON999",
    title: "Curs concurenta",
    department: "CSIE",
    credits: 6,
    capacity: 1,
    semester: 1,
    year: 2027,
    enrollStart: new Date(now - 3600_000),
    enrollEnd: new Date(now + 3600_000),
  });

  const responses = await Promise.all(
    students.map(async (s) => {
      const res = await fetch(`${baseUrl}/api/courses/${course.id}/enroll`, {
        method: "POST",
        headers: { Authorization: `Bearer ${s.token}` },
      });
      const body = await res.json();
      return { status: res.status, body };
    })
  );

  const created = responses.filter((r) => r.status === 201);
  assert.equal(created.length, 20, "Toate cele 20 de cereri trebuie procesate fara 500");

  const enrolledResp = created.filter((r) => r.body.enrollment.status === "ENROLLED");
  const waitlistedResp = created.filter((r) => r.body.enrollment.status === "WAITLISTED");
  assert.equal(enrolledResp.length, 1);
  assert.equal(waitlistedResp.length, 19);

  // Verificare finală direct în baza de date
  const refreshedCourse = await Course.findByPk(course.id);
  assert.equal(refreshedCourse.enrolledCount, 1);
  assert.ok(refreshedCourse.enrolledCount <= refreshedCourse.capacity);

  const enrolledInDb = await Enrollment.count({
    where: { courseId: course.id, status: "ENROLLED" },
  });
  const waitlistedInDb = await Enrollment.count({
    where: { courseId: course.id, status: "WAITLISTED" },
  });
  assert.equal(enrolledInDb, 1);
  assert.equal(waitlistedInDb, 19);
});

test("un student nu poate anula inscrierea altui student si dubla anulare intoarce 404", async () => {
  const now = Date.now();
  const course = await Course.create({
    code: "SEC401",
    title: "Securitate inscriere",
    department: "CSIE",
    credits: 5,
    capacity: 2,
    semester: 1,
    year: 2026,
    enrollStart: new Date(now - 3600_000),
    enrollEnd: new Date(now + 3600_000),
  });

  // Student 0 se inscrie
  await fetch(`${baseUrl}/api/courses/${course.id}/enroll`, {
    method: "POST",
    headers: { Authorization: `Bearer ${students[0].token}` },
  });

  // Student 5 (neinscris) incearca sa anuleze -> nu are dreptul / nu exista inscrierea lui
  const otherCancel = await fetch(`${baseUrl}/api/courses/${course.id}/enroll`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${students[5].token}` },
  });
  assert.equal(otherCancel.status, 404);

  // Student 0 isi anuleaza prima data -> 200
  const firstCancel = await fetch(`${baseUrl}/api/courses/${course.id}/enroll`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${students[0].token}` },
  });
  assert.equal(firstCancel.status, 200);

  // Student 0 trimite anularea a doua oara -> 404 (nu modifica enrolled_count din nou)
  const secondCancel = await fetch(`${baseUrl}/api/courses/${course.id}/enroll`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${students[0].token}` },
  });
  assert.equal(secondCancel.status, 404);

  const refreshed = await Course.findByPk(course.id);
  assert.equal(refreshed.enrolledCount, 0);
});