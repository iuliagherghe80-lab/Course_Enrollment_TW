import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const testDbPath = path.resolve("./data/notify-sim.test.sqlite");
process.env.DB_STORAGE = testDbPath;

const { connectDatabase, sequelize } = await import("../src/db/index.js");
const { createSchema } = await import("../src/db/schema.js");
const { User } = await import("../src/models/User.js");
const { Course } = await import("../src/models/Course.js");
const { Enrollment } = await import("../src/models/Enrollment.js");
const { enrollStudent, cancelEnrollment } = await import(
  "../src/services/enrollmentService.js"
);
const { createNotifySimulator } = await import("../src/sim/notifySimulator.js");

let simServer;
let simUrl;
let s1;
let s2;
let s3;
let s4;
let course;

async function setSimConfig(config) {
  const res = await fetch(`${simUrl}/config`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  assert.equal(res.status, 200);
}

async function resetSimNotifications() {
  const res = await fetch(`${simUrl}/notifications`, { method: "DELETE" });
  assert.equal(res.status, 200);
}

async function createFullCourseWithWaitlist(code, students) {
  const now = new Date();
  const start = new Date(now.getTime() - 60 * 60 * 1000);
  const end = new Date(now.getTime() + 60 * 60 * 1000);
  const c = await Course.create({
    code,
    title: `Curs ${code}`,
    department: "CSIE",
    credits: 4,
    capacity: 1,
    semester: 1,
    year: 2026,
    enrollStart: start,
    enrollEnd: end,
  });

  await enrollStudent(students[0].id, c.id, now); // ENROLLED
  const waiting = await enrollStudent(students[1].id, c.id, now); // WAITLISTED
  return { course: c, waiting };
}

test.before(async () => {
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${testDbPath}${suffix}`;
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }

  await connectDatabase();
  await createSchema();

  [s1, s2, s3, s4] = await User.bulkCreate([
    { email: "ns1@test.ro", passwordHash: "h:1", fullName: "S1", role: "STUDENT" },
    { email: "ns2@test.ro", passwordHash: "h:2", fullName: "S2", role: "STUDENT" },
    { email: "ns3@test.ro", passwordHash: "h:3", fullName: "S3", role: "STUDENT" },
    { email: "ns4@test.ro", passwordHash: "h:4", fullName: "S4", role: "STUDENT" },
  ]);

  const simApp = createNotifySimulator();
  await new Promise((resolve) => {
    simServer = simApp.listen(0, "127.0.0.1", () => {
      const addr = simServer.address();
      simUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  process.env.NOTIFY_URL = `${simUrl}/notify`;
  process.env.NOTIFY_TIMEOUT_MS = "150";
});

test.after(async () => {
  delete process.env.NOTIFY_URL;
  delete process.env.NOTIFY_TIMEOUT_MS;
  await new Promise((resolve) => simServer.close(resolve));
  await sequelize.close();
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${testDbPath}${suffix}`;
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
});

test("simulatorul inregistreaza promovarea in modul ok si ignora duplicatul", async () => {
  await setSimConfig({ mode: "ok", delayMs: 0, errorStatus: 500 });
  await resetSimNotifications();

  const pair = await createFullCourseWithWaitlist("SIM101", [s1, s2]);
  course = pair.course;

  const result = await cancelEnrollment(s1.id, course.id);
  assert.equal(result.promotedStudentId, s2.id);

  const listRes = await fetch(`${simUrl}/notifications`);
  const listBody = await listRes.json();
  assert.equal(listBody.items.length, 1);
  assert.equal(listBody.items[0].studentId, s2.id);

  // Retrimitere aceeasi notificare -> raspuns duplicat, fara inregistrare noua
  const dupRes = await fetch(`${simUrl}/notify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event: "WAITLIST_PROMOTED",
      courseId: course.id,
      studentId: s2.id,
      enrollmentId: pair.waiting.id,
    }),
  });
  assert.equal(dupRes.status, 200);
  const dupBody = await dupRes.json();
  assert.equal(dupBody.duplicate, true);
  assert.equal(dupBody.status, "DUPLICATE_IGNORED");

  const listAfter = await (await fetch(`${simUrl}/notifications`)).json();
  assert.equal(listAfter.items.length, 1);
});

test("eroarea simulatorului (500) nu anuleaza promovarea", async () => {
  await setSimConfig({ mode: "error", delayMs: 0, errorStatus: 500 });
  await resetSimNotifications();

  const { course: c, waiting } = await createFullCourseWithWaitlist("SIM102", [s1, s2]);
  const result = await cancelEnrollment(s1.id, c.id);
  assert.equal(result.promotedStudentId, s2.id);

  const updated = await Enrollment.findByPk(waiting.id);
  assert.equal(updated.status, "ENROLLED");

  const updatedCourse = await Course.findByPk(c.id);
  assert.equal(updatedCourse.enrolledCount, 1);
});

test("timeout-ul simulatorului nu anuleaza promovarea", async () => {
  await setSimConfig({ mode: "delay", delayMs: 400, errorStatus: 500 });
  await resetSimNotifications();

  const { course: c, waiting } = await createFullCourseWithWaitlist("SIM103", [s3, s4]);
  const result = await cancelEnrollment(s3.id, c.id);
  assert.equal(result.promotedStudentId, s4.id);

  const updated = await Enrollment.findByPk(waiting.id);
  assert.equal(updated.status, "ENROLLED");

  const updatedCourse = await Course.findByPk(c.id);
  assert.equal(updatedCourse.enrolledCount, 1);
});

test("simulatorul valideaza payload invalid, config invalid si modul duplicate", async () => {
  const badConfig = await fetch(`${simUrl}/config`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "gresit", delayMs: -5, errorStatus: 200 }),
  });
  assert.equal(badConfig.status, 400);

  const badNotify = await fetch(`${simUrl}/notify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event: "" }),
  });
  assert.equal(badNotify.status, 400);

  await setSimConfig({ mode: "duplicate", delayMs: 0, errorStatus: 500 });
  const dupModeRes = await fetch(`${simUrl}/notify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event: "WAITLIST_PROMOTED",
      courseId: 99,
      studentId: 88,
      enrollmentId: 77,
    }),
  });
  assert.equal(dupModeRes.status, 200);
  const dupModeBody = await dupModeRes.json();
  assert.equal(dupModeBody.duplicate, true);

  const healthRes = await fetch(`${simUrl}/health`);
  assert.equal(healthRes.status, 200);
});