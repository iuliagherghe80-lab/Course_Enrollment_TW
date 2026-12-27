import test from "node:test";
import assert from "node:assert/strict";

process.env.DB_STORAGE="./data/test.sqlite";

const {connectDatabase, sequelize}=await import("../src/db/index.js");
const {createSchema}=await import("../src/db/schema.js");
const {Course}=await import("../src/models/Course.js");

const curs = {
  code: "CSIE3021",
  title: "Retele de calculatoare",
  department: "CSIE",
  credits: 5,
  capacity: 30,
  semester: 1,
  year: 2026,
  enrollStart: new Date("2026-09-01"),
  enrollEnd: new Date("2026-09-30"),
};

test.before(async () => {
  await connectDatabase();
  await sequelize.query("DROP TABLE IF EXISTS courses");
  await createSchema();
});

test.after(async () => {
  await sequelize.close();
});

test("un curs valid se salveaza si pleaca de la 0 locuri ocupate", async () => {
  const c = await Course.create(curs);
  assert.equal(c.enrolledCount, 0);
});

test("capacitatea zero este respinsa de baza de date", async () => {
  await assert.rejects(() => Course.create({ ...curs, code: "T1", capacity: 0 }));
});


test("enrolled_count peste capacitate este respins", async () => {
  await assert.rejects(() =>
    Course.create({ ...curs, code: "T2", capacity: 5, enrolledCount: 9 })
  );
});

test("fereastra de inscriere inversata este respinsa", async () => {
  await assert.rejects(() =>
    Course.create({
      ...curs,
      code: "T3",
      enrollStart: new Date("2026-10-01"),
      enrollEnd: new Date("2026-09-01"),
    })
  );
});

test("acelasi cod in acelasi semestru si an este respins", async () => {
  await assert.rejects(() => Course.create(curs));
});

test("acelasi cod in alt an este acceptat", async () => {
  const c = await Course.create({ ...curs, year: 2027 });
  assert.equal(c.year, 2027);
});