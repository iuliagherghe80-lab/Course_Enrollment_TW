import { Router } from "express";
import { QueryTypes } from "sequelize";
import { sequelize } from "../db/index.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandle.js";

const router = Router();

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const SORT_COLUMNS = {
  title: "c.title",
  code: "c.code",
  capacity: "c.capacity",
  enrolledCount: "c.enrolled_count",
  waitlistCount: "waitlistCount",
  occupancyPercent: "occupancyPercent",
};

function parsePositiveInt(raw, name) {
  if (raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError(400, "INVALID_QUERY", `Parametrul ${name} trebuie să fie întreg pozitiv.`);
  }
  return n;
}

function buildFilters(query) {
  const conditions = [];
  const replacements = {};

  if (query.department && String(query.department).trim() !== "") {
    conditions.push("c.department = :department");
    replacements.department = String(query.department).trim();
  }

  const semester = parsePositiveInt(query.semester, "semester");
  if (semester !== undefined) {
    if (semester !== 1 && semester !== 2) {
      throw new AppError(400, "INVALID_QUERY", "Parametrul semester acceptă doar 1 sau 2.");
    }
    conditions.push("c.semester = :semester");
    replacements.semester = semester;
  }

  const year = parsePositiveInt(query.year, "year");
  if (year !== undefined) {
    conditions.push("c.year = :year");
    replacements.year = year;
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  return { whereSql, replacements };
}

function buildSorting(query) {
  const sortKey = query.sort ? String(query.sort) : "occupancyPercent";
  const sortExpr = SORT_COLUMNS[sortKey];
  if (!sortExpr) {
    throw new AppError(
      400,
      "INVALID_SORT",
      `Ordonarea după "${sortKey}" nu este permisă. Valori acceptate: ${Object.keys(SORT_COLUMNS).join(", ")}.`
    );
  }

  const order = query.order ? String(query.order).toUpperCase() : "DESC";
  if (order !== "ASC" && order !== "DESC") {
    throw new AppError(400, "INVALID_ORDER", 'Parametrul order acceptă doar "asc" sau "desc".');
  }

  return `${sortExpr} ${order}, c.id ASC`;
}

// GET /api/admin/reports
router.get("/reports", requireAuth, requireRole("ADMIN"), async (req, res, next) => {
  try {
    const { whereSql, replacements } = buildFilters(req.query);
    const orderSql = buildSorting(req.query);
    const page = parsePositiveInt(req.query.page, "page") ?? 1;
    const requestedLimit = parsePositiveInt(req.query.limit, "limit") ?? DEFAULT_LIMIT;
    const limit = Math.min(requestedLimit, MAX_LIMIT);
    const offset = (page - 1) * limit;

    const [summaryRow] = await sequelize.query(
      `SELECT
         COUNT(*) AS totalCourses,
         COALESCE(SUM(c.capacity), 0) AS totalCapacity,
         COALESCE(SUM(c.enrolled_count), 0) AS totalEnrolled,
         COALESCE(SUM(COALESCE(w.waitlist_count, 0)), 0) AS totalWaitlisted
       FROM courses c
       LEFT JOIN (
         SELECT course_id, COUNT(*) AS waitlist_count
         FROM enrollments
         WHERE status = 'WAITLISTED'
         GROUP BY course_id
       ) w ON w.course_id = c.id
       ${whereSql}`,
      { replacements, type: QueryTypes.SELECT }
    );

    const totalCapacity = Number(summaryRow.totalCapacity) || 0;
    const totalEnrolled = Number(summaryRow.totalEnrolled) || 0;
    const summary = {
      totalCourses: Number(summaryRow.totalCourses) || 0,
      totalCapacity,
      totalEnrolled,
      totalWaitlisted: Number(summaryRow.totalWaitlisted) || 0,
      overallOccupancyPercent:
        totalCapacity > 0
          ? Number(((totalEnrolled * 100) / totalCapacity).toFixed(1))
          : 0,
    };

    const rows = await sequelize.query(
      `SELECT
         c.id,
         c.code,
         c.title,
         c.department,
         c.semester,
         c.year,
         c.capacity,
         c.enrolled_count AS enrolledCount,
         COALESCE(w.waitlist_count, 0) AS waitlistCount,
         ROUND(CAST(c.enrolled_count AS REAL) * 100.0 / c.capacity, 1) AS occupancyPercent
       FROM courses c
       LEFT JOIN (
         SELECT course_id, COUNT(*) AS waitlist_count
         FROM enrollments
         WHERE status = 'WAITLISTED'
         GROUP BY course_id
       ) w ON w.course_id = c.id
       ${whereSql}
       ORDER BY ${orderSql}
       LIMIT :limit OFFSET :offset`,
      {
        replacements: { ...replacements, limit, offset },
        type: QueryTypes.SELECT,
      }
    );

    return res.status(200).json({
      summary,
      items: rows,
      page,
      limit,
      total: summary.totalCourses,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;