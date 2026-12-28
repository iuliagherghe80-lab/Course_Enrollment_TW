import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";

const testDbPath = path.resolve("./data/courses-list.test.sqlite");
process.env.DB_STORAGE = testDbPath;
process.env.JWT_SECRET = "test-secret-key-for-courses";

const { connectDatabase, sequelize } = await import("../src/db/index.js");
const { createSchema } = await import("../src/db/schema.js");
const { User } = await import("../src/models/User.js");
const { Course } = await import("../src/models/Course.js");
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
let token;

const fereastra = {
    enrollStart: new Date("2026-09-01"),
    enrollEnd: new Date("2026-09-30"),
};

function cere(cale, optiuni = {}) {
    return fetch(`${baseUrl}${cale}`, {
        ...optiuni,
        headers: { Authorization: `Bearer ${token}`, ...(optiuni.headers || {}) },
    });
}

test.before(async () => {
    for (const suffix of ["", "-wal", "-shm"]) {
        const file = `${testDbPath}${suffix}`;
        if (fs.existsSync(file)) fs.unlinkSync(file);
    }

    await connectDatabase();
    await createSchema();

    const student = await User.create({
        email: "student.catalog@test.ro",
        passwordHash: "salt:hash",
        fullName: "Student Catalog",
        role: "STUDENT",
    });
    token = signAuthToken(
        { sub: student.id, email: student.email, role: student.role },
        process.env.JWT_SECRET
    );

    await Course.create({ code: "CSIE101", title: "Algoritmi", department: "CSIE", credits: 6, capacity: 30, semester: 1, year: 2026, ...fereastra });
    await Course.create({ code: "CSIE102", title: "Baze de date", department: "CSIE", credits: 5, capacity: 25, semester: 1, year: 2026, ...fereastra });
    await Course.create({ code: "MATE201", title: "Statistica", department: "MATE", credits: 4, capacity: 40, semester: 2, year: 2026, ...fereastra });

    for (let i= 1; i <= 5; i++) {
        await Course.create({ code: `DUP${i}`, title: "Titlu identic", department: "CSIE", credits: 3, capacity: 10, semester: 1, year: 2027, ...fereastra });
    }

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
        if (fs.existsSync(file)) {
            fs.unlinkSync(file);
        }
    }
});

test("listarea implicita intoarce items, page, limit si total", async () => {
    const res = await cere("/api/courses");
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.page, 1);
    assert.equal(body.limit, 20);
    assert.equal(body.total, 8);
    assert.equal(body.items.length, 8);
    assert.equal(body.items[0].title, "Algoritmi");
});

test("filtrarea dupa department si dupa an", async () => {
    const res = await cere("/api/courses?department=MATE");
    const body = await res.json();
    assert.equal(body.total, 1);
    assert.equal(body.items[0].code, "MATE201");

    const res2 = await cere("/api/courses?year=2027");
    const body2 = await res2.json();
    assert.equal(body2.total, 5);
});

test("cautarea merge si dupa cod, si dupa titlu", async () => {
    const dupaCod = await (await cere("/api/courses?search=MATE2")).json();
    assert.equal(dupaCod.total, 1);

    const dupaTitlu = await (await cere("/api/courses?search=baze")).json();
    assert.equal(dupaTitlu.total, 1);
    assert.equal(dupaTitlu.items[0].code, "CSIE102");
});

test("ordonarea descrescatoare dupa credits", async () => {
    const body = await (await cere("/api/courses?sort=credits&order=desc")).json();
    assert.equal(body.items[0].credits, 6);
    assert.ok(body.items[0].credits >= body.items[1].credits);
});

test("un sort nepermis este respins cu 400", async () => {
    const res = await cere("/api/courses?sort=password_hash");
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, "INVALID_SORT");
});

test("page sau limit invalid este respins cu 400", async () => {
    assert.equal((await cere("/api/courses?page=0")).status, 400);
    assert.equal((await cere("/api/courses?limit=abc")).status, 400);
});

test("limit peste maxim este plafonat la 100", async () => {
    const body = await (await cere("/api/courses?limit=500")).json();
    assert.equal(body.limit, 100);
});

test("paginarea acopera exact aceleasi cursuri ca listarea intreaga", async () => {
    const intreg = await (await cere("/api/courses?limit=100")).json();
    const idsIntreg = intreg.items.map((c) => c.id);

    const idsPaginat = [];
    for (let page = 1; page <= 4; page++) {
        const body = await (await cere(`/api/courses?limit=2&page=${page}`)).json();
        for (const item of body.items) {
            idsPaginat.push(item.id);
        }
    }

    assert.deepEqual(idsPaginat, idsIntreg, "paginarea trebuie sa dea aceeasi ordine ca listarea intreaga");
    assert.equal(new Set(idsPaginat).size, 8, "niciun curs duplicat sau lipsa");
});

test("un curs se poate citi dupa id, iar unul inexistent da 404", async () => {
    const lista = await (await cere("/api/courses?limit=1")).json();
    const id = lista.items[0].id;

    const res = await cere(`/api/courses/${id}`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).course.id, id);

    const lipsa = await cere("/api/courses/999999");
    assert.equal(lipsa.status, 404);
    assert.equal((await lipsa.json()).error.code, "COURSE_NOT_FOUND");
});

test("fara token primesti 401", async () => {
    const res = await fetch(`${baseUrl}/api/courses`);
    assert.equal(res.status, 401);
});