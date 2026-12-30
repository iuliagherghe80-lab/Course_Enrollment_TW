import { sequelize } from "./index.js";

const CREATE_USERS = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER  PRIMARY KEY AUTOINCREMENT,
  email         TEXT     NOT NULL UNIQUE,
  password_hash TEXT     NOT NULL,
  full_name     TEXT     NOT NULL,
  role          TEXT     NOT NULL DEFAULT 'STUDENT',
  created_at    DATETIME NOT NULL,
  updated_at    DATETIME NOT NULL,
  CONSTRAINT rol_valid CHECK (role IN ('STUDENT', 'ADMIN'))
);`;

const CREATE_UNIQUE_EMAIL = `
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
  ON users (email);`;

const CREATE_COURSES = `
CREATE TABLE IF NOT EXISTS courses (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT     NOT NULL,
  title          TEXT     NOT NULL,
  department     TEXT     NOT NULL,
  credits        INTEGER  NOT NULL,
  capacity       INTEGER  NOT NULL,
  enrolled_count INTEGER  NOT NULL DEFAULT 0,
  semester       INTEGER  NOT NULL,
  year           INTEGER  NOT NULL,
  enroll_start   DATETIME NOT NULL,
  enroll_end     DATETIME NOT NULL,
  created_at     DATETIME NOT NULL,
  updated_at     DATETIME NOT NULL,
  CONSTRAINT capacity_pozitiva   CHECK (capacity > 0),
  CONSTRAINT locuri_in_limita    CHECK (enrolled_count >= 0 AND enrolled_count <= capacity),
  CONSTRAINT fereastra_valida    CHECK (enroll_start < enroll_end),
  CONSTRAINT semestru_valid      CHECK (semester IN (1, 2))
);`;

const CREATE_UNIQUE_EDITIE = `
CREATE UNIQUE INDEX IF NOT EXISTS courses_code_semester_year
  ON courses (code, semester, year);`;

const CREATE_ENROLLMENTS = `
CREATE TABLE IF NOT EXISTS enrollments (
  id                INTEGER  PRIMARY KEY AUTOINCREMENT,
  student_id        INTEGER  NOT NULL,
  course_id         INTEGER  NOT NULL,
  status            TEXT     NOT NULL,
  waitlist_position INTEGER,
  created_at        DATETIME NOT NULL,
  updated_at        DATETIME NOT NULL,
  FOREIGN KEY (student_id) REFERENCES users (id) ON DELETE CASCADE,
  FOREIGN KEY (course_id)  REFERENCES courses (id) ON DELETE CASCADE,
  CONSTRAINT status_valid CHECK (status IN ('ENROLLED', 'WAITLISTED', 'CANCELLED', 'EXPIRED')),
  CONSTRAINT waitlist_pozitiva CHECK (waitlist_position IS NULL OR waitlist_position > 0)
);`;

const CREATE_UNIQUE_ACTIVE_ENROLLMENT = `
CREATE UNIQUE INDEX IF NOT EXISTS enrollments_active_unique
  ON enrollments (student_id, course_id)
  WHERE status IN ('ENROLLED', 'WAITLISTED');`;

const CREATE_ENROLLMENTS_COURSE_STATUS_IDX = `
CREATE INDEX IF NOT EXISTS enrollments_course_status_idx
  ON enrollments (course_id, status, waitlist_position, created_at);`;

const CREATE_INDEXURI_CATALOG = [
  `CREATE INDEX IF NOT EXISTS courses_title_id ON courses (title, id);`,
  `CREATE INDEX IF NOT EXISTS courses_department_title ON courses (department, title, id);`,
  `CREATE INDEX IF NOT EXISTS courses_semester_year ON courses (semester, year);`,
  `CREATE INDEX IF NOT EXISTS courses_credits_id ON courses (credits , id);`,
];

export async function createSchema() {
  await sequelize.query(CREATE_USERS);
  await sequelize.query(CREATE_UNIQUE_EMAIL);
  await sequelize.query(CREATE_COURSES);
  await sequelize.query(CREATE_UNIQUE_EDITIE);
  await sequelize.query(CREATE_ENROLLMENTS);
  await sequelize.query(CREATE_UNIQUE_ACTIVE_ENROLLMENT);
  await sequelize.query(CREATE_ENROLLMENTS_COURSE_STATUS_IDX);
  for (const sql of CREATE_INDEXURI_CATALOG) {
    await sequelize.query(sql);
  }
}