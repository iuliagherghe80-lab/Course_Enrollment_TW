import { Router } from "express";
import { Op } from "sequelize";
import { requireAuth } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandle.js";
import { Course } from "../models/Course.js";

const router = Router();

const COLOANE_SORTABILE = ["title", "code", "credits", "capacity", "year"];
const LIMIT_IMPLICIT = 20;
const LIMIT_MAXIM = 100;

function parseNumarPozitiv(valoare, nume) {
    if (valoare === undefined || valoare === "") {
        return undefined;
    }
    const n = Number(valoare);
    if (!Number.isInteger(n) || n <= 0) {
        throw new AppError(400, "INVALID_QUERY", `Parametrul ${nume} trebuie sa fie un numar intreg pozitiv.`);
    }
    return n;
}

function construiesteFiltre(query) {
    const where = {};
    if (query.search) {
        const tipar = `%${String(query.search).trim()}%`;
        where[Op.or] = [{ code: { [Op.like]: tipar } }, { title: { [Op.like]: tipar } }];
    }
    if (query.department) {
        where.department = String(query.department).trim();
    }

    const semester = parseNumarPozitiv(query.semester, "semester");
    if (semester !== undefined) {
        where.semester = semester;
    }

    const year = parseNumarPozitiv(query.year, "year");
    if (year !== undefined) {
        where.year = year;
    }

    return where;
}

function construiesteOrdonarea(query) {
    const sort = query.sort ? String(query.sort) : "title";
    if (!COLOANE_SORTABILE.includes(sort)) {
        throw new AppError(
            400,
            "INVALID_SORT",
            `Ordonarea dupa "${sort}" nu este permisa. Valori acceptate: ${COLOANE_SORTABILE.join(", ")}.`
        );
    }

    const order = query.order ? String(query.order).toUpperCase() : "ASC";
    if (order !== "ASC" && order !== "DESC") {
        throw new AppError(400, "INVALID_ORDER", 'Parametrul order accepta doar "asc" sau "desc".');
    }

    return [[sort, order], ["id", "ASC"]];
}

function construiestePaginarea(query) {
    let page = parseNumarPozitiv(query.page, "page");
    if (page === undefined) {
        page = 1;
    }
    let limitCerut = parseNumarPozitiv(query.limit, "limit");
    if (limitCerut === undefined) {
        limitCerut = LIMIT_IMPLICIT;
    }
    const limit = Math.min(limitCerut, LIMIT_MAXIM);
    return { page, limit, offset: (page - 1) * limit };
}

//GET /api/courses
router.get("/courses", requireAuth, async (req, res, next) => {
    try {
        const where = construiesteFiltre(req.query);
        const order = construiesteOrdonarea(req.query);
        const { page, limit, offset } = construiestePaginarea(req.query);

        const { rows, count } = await Course.findAndCountAll({ where, order, limit, offset });
        return res.status(200).json({ items: rows, page, limit, total: count });
    } catch (err) {
        return next(err);
    }
});

//GET /api//courses/:id
router.get("/courses/:id", requireAuth, async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
            throw new AppError(400, "INVALID_COURSE_ID", "ID-ul cursului este invalid.");
        }

        const course = await Course.findByPk(id);
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Cursul nu a fost gasit.");
        }

        return res.status(200).json({ course });
    } catch (err) {
        return next(err);
    }
});

export default router;