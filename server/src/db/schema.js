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

export async function createSchema() {
  await sequelize.query(CREATE_USERS);
  await sequelize.query(CREATE_UNIQUE_EMAIL);
  await sequelize.query(CREATE_COURSES);
  await sequelize.query(CREATE_UNIQUE_EDITIE);
}