import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";

const testDbPath = path.resolve("./data/courses-admin.test.sqlite");
process.env.DB_STORAGE = testDbPath;
process.env.JWT_SECRET = "test-secret-key-for-admin";

const { connectDatabase, sequelize } = await import("../src/db/index.js");
const { createSchema } = await import("../src/db/schema.js");
const { User } = await import("../src/models/User.js");
const { Course } = await import("../src/models/Course.js");
const { Enrollment } = await import("../src/models/Enrollment.js");
const { signAuthToken } = await import("../src/middleware/auth.js");
const coursesRouter = (await import("../src/routes/courses.js")).default;
const { notFoundHandler, errorHandler } = await import("../src/middleware/errorHandle.js");

const app = express();
app.use(express.json());
app.use("/api", coursesRouter);
app.use(notFoundHandler);
app.use(errorHandler);

let server;
let baseUrl;
let tokenAdmin;
let tokenStudent;
let idStudent;

const cursNou = {
    code: "ADM100",
    title: "Curs de proba",
    department: "CSIE",
    credits: 5,
    capacity: 20,
    semester: 1,
    year: 2026,
    enrollStart: "2026-09-01T00:00:00.000Z",
    enrollEnd: "2026-09-30T00:00:00.000Z",
};

function cere(cale, token, optiuni = {}) {
    return fetch(`${baseUrl}${cale}`, {
        ...optiuni,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(optiuni.headers || {}),
        },
    });
}

test.before(async () => {
    for (const suffix of ["", "-wal", "-shm"]) {
        const file = `${testDbPath}${suffix}`;
        if (fs.existsSync(file)) fs.unlinkSync(file);
    }

    await connectDatabase();
    await createSchema();

    const admin = await User.create({
        email: "admin.curs@test.ro", passwordHash: "salt:hash",
        fullName: "Admin Test", role: "ADMIN",
    });
    const student = await User.create({
        email: "student.curs@test.ro", passwordHash: "salt:hash",
        fullName: "Student Test", role: "STUDENT",
    });
    idStudent = student.id;

    tokenAdmin = signAuthToken({ sub: admin.id, email: admin.email, role: admin.role }, process.env.JWT_SECRET);
    tokenStudent = signAuthToken({ sub: student.id, email: student.email, role: student.role }, process.env.JWT_SECRET);

    await new Promise((resolve) => {
        server = app.listen(0, "127.0.0.1", () => {
            baseUrl = `http://127.0.0.1:${server.address().port}`;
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

test("adminul creeaza un curs", async () => {
    const res = await cere("/api/courses", tokenAdmin, { method: "POST", body: JSON.stringify(cursNou) });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.course.code, "ADM100");
    assert.equal(body.course.enrolledCount, 0);
});

test("studentul nu poate crea cursuri", async () => {
    const res = await cere("/api/courses", tokenStudent, {
        method: "POST", body: JSON.stringify({ ...cursNou, code: "ADM101" }),
    });
    assert.equal(res.status, 403);
});

test("fara token nu se poate crea", async () => {
    const res = await cere("/api/courses", null, { method: "POST", body: JSON.stringify(cursNou) });
    assert.equal(res.status, 401);
});

test("campurile lipsa sunt raportate una cate una", async () => {
    const res = await cere("/api/courses", tokenAdmin, {
        method: "POST", body: JSON.stringify({ code: "ADM102" }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.ok(body.error.details.length >= 8);
});

test("acelasi cod in acelasi semestru si an da 409", async () => {
    const res = await cere("/api/courses", tokenAdmin, { method: "POST", body: JSON.stringify(cursNou) });
    assert.equal(res.status, 409);
});

test("fereastra inversata este respinsa", async () => {
    const res = await cere("/api/courses", tokenAdmin, {
        method: "POST",
        body: JSON.stringify({ ...cursNou, code: "ADM103", enrollStart: "2026-10-01T00:00:00.000Z", enrollEnd: "2026-09-01T00:00:00.000Z" }),
    });
    assert.equal(res.status, 400);
});

test("adminul modifica titlul", async () => {
    const curs = await Course.findOne({ where: { code: "ADM100" } });
    const res = await cere(`/api/courses/${curs.id}`, tokenAdmin, {
        method: "PATCH", body: JSON.stringify({ title: "Titlu modificat" }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).course.title, "Titlu modificat");
});

test("capacitatea nu poate cobori sub numarul de inscrisi", async () => {
    const curs = await Course.findOne({ where: { code: "ADM100" } });
    await curs.update({ enrolledCount: 12 });

    const prea_mica = await cere(`/api/courses/${curs.id}`, tokenAdmin, {
        method: "PATCH", body: JSON.stringify({ capacity: 10 }),
    });
    assert.equal(prea_mica.status, 409);
    assert.equal((await prea_mica.json()).error.code, "CAPACITY_BELOW_ENROLLED");

    const marita = await cere(`/api/courses/${curs.id}`, tokenAdmin, {
        method: "PATCH", body: JSON.stringify({ capacity: 30 }),
    });
    assert.equal(marita.status, 200);

    await curs.reload();
    await curs.update({ enrolledCount: 0 });
});

test("patch fara niciun camp da 400, iar pe un curs inexistent da 404", async () => {
    const curs = await Course.findOne({ where: { code: "ADM100" } });
    assert.equal((await cere(`/api/courses/${curs.id}`, tokenAdmin, { method: "PATCH", body: "{}" })).status, 400);
    assert.equal((await cere("/api/courses/999999", tokenAdmin, { method: "PATCH", body: JSON.stringify({ title: "x" }) })).status, 404);
});

test("un curs cu inscrieri active nu poate fi sters", async () => {
    const curs = await Course.findOne({ where: { code: "ADM100" } });
    await Enrollment.create({ studentId: idStudent, courseId: curs.id, status: "ENROLLED" });

    const res = await cere(`/api/courses/${curs.id}`, tokenAdmin, { method: "DELETE" });
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error.code, "COURSE_HAS_ENROLLMENTS");

    const ramane = await Course.findByPk(curs.id);
    assert.ok(ramane, "cursul trebuie sa existe in continuare");
});

test("un curs fara inscrieri active se sterge", async () => {
    const creat = await cere("/api/courses", tokenAdmin, {
        method: "POST", body: JSON.stringify({ ...cursNou, code: "ADM200" }),
    });
    const { course } = await creat.json();

    const res = await cere(`/api/courses/${course.id}`, tokenAdmin, { method: "DELETE" });
    assert.equal(res.status, 204);
    assert.equal(await Course.findByPk(course.id), null);
});

test("stergerea unui curs inexistent da 404", async () => {
    assert.equal((await cere("/api/courses/999999", tokenAdmin, { method: "DELETE" })).status, 404);
});