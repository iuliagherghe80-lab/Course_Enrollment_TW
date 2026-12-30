import fs from "node:fs";
import path from "node:path";

const e2eDbPath = path.resolve("./server/data/e2e.sqlite");
process.env.DB_STORAGE = e2eDbPath;

for (const suffix of ["", "-wal", "-shm"]) {
  const file = `${e2eDbPath}${suffix}`;
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

const { connectDatabase, sequelize } = await import("../server/src/db/index.js");
const { createSchema } = await import("../server/src/db/schema.js");
const { User } = await import("../server/src/models/User.js");
const { Course } = await import("../server/src/models/Course.js");
const { hashPassword } = await import("../server/src/utils/password.js");

await connectDatabase();
await createSchema();

await User.create({
  email: "e2e.student@test.ro",
  passwordHash: hashPassword("Parola123!"),
  fullName: "Student E2E",
  role: "STUDENT",
});

const now = new Date();
const enrollStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
const enrollEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

await Course.create({
  code: "E2E101",
  title: "Statistica pentru test E2E",
  department: "CSIE",
  credits: 5,
  capacity: 2,
  enrolledCount: 0,
  semester: 1,
  year: 2026,
  enrollStart,
  enrollEnd,
});

await sequelize.close();
console.log("Baza de date E2E pregatita.");