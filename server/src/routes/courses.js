import { Router } from "express";
import { Op } from "sequelize";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandle.js";
import { Course } from "../models/Course.js";
import { Enrollment } from "../models/Enrollment.js";

const router = Router();

const COLOANE_SORTABILE = ["title", "code", "credits", "capacity", "year"];
const LIMIT_IMPLICIT = 20;
const LIMIT_MAXIM = 100;

function citesteId(brut) {
    const id = Number(brut);
    if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, "INVALID_COURSE_ID", "ID-ul cursului este invalid");
    }
    return id;
}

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
        const id = citesteId(req.params.id);

        const course = await Course.findByPk(id);
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Cursul nu a fost gasit.");
        }

        return res.status(200).json({ course });
    } catch (err) {
        return next(err);
    }
});

const CAMPURI_TEXT = ["code", "title", "department"];
const CAMPURI_NUMAR = ["credits", "capacity", "semester", "year"];
const CAMPURI_DATA = ["enrollStart", "enrollEnd"];
const TOATE_CAMPURILE = [...CAMPURI_TEXT, ...CAMPURI_NUMAR, ...CAMPURI_DATA];

function citesteCampuri(body, obligatorii) {
    const date = {};
    const erori = [];

    for (const camp of CAMPURI_TEXT) {
        const valoare = body?.[camp];
        if (valoare === undefined) {
            if (obligatorii) {
                erori.push({ field: camp, message: "Campul este obligatoriu." });
            }
            continue;
        }

        const text = String(valoare).trim();
        if (text === "") {
            erori.push({ field: camp, message: "Campul nu poate fi gol." });
            continue;
        }
        date[camp] = text;
    }

    for (const camp of CAMPURI_NUMAR) {
        const valoare = body?.[camp];
        if (valoare === undefined) {
            if (obligatorii) {
                erori.push({ field: camp, message: "Campul este obligatoriu." });
            }
            continue;
        }

        const numar = Number(valoare);
        if (!Number.isInteger(numar) || numar <= 0) {
            erori.push({ field: camp, message: "Trebuie sa fie un numar intreg pozitiv." });
            continue;
        }
        date[camp] = numar;
    }

    for (const camp of CAMPURI_DATA) {
        const valoare = body?.[camp];
        if (valoare === undefined) {
            if (obligatorii) {
                erori.push({ field: camp, message: "Campul este obligatoriu." });
            }
            continue;
        }

        const data = new Date(valoare);
        if (Number.isNaN(data.getTime())) {
            erori.push({ field: camp, message: "Data nu este valida." });
            continue;
        }
        date[camp] = data;
    }

    if (erori.length > 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Datele cursului sunt invalide.", erori);
    }
    return date;
}

async function numaraInscrieriActive(courseId) {
    return Enrollment.count({
        where: { courseId, status: { [Op.in]: ["ENROLLED", "WAITLISTED"] } },
    });
}

//POST /api/courses
router.post("/courses", requireAuth, requireRole("ADMIN"), async (req, res, next) => {
    try {
        const date = citesteCampuri(req.body, true);
        if (date.enrollStart >= date.enrollEnd) {
            throw new AppError(400, "VALIDATION_ERROR", "Datele cursului sunt invalide.", [
                { field: "enrollEnd", message: "Sfarsitul inscrierii trebuie sa fie dupa inceput." },
            ]);
        }
        const course = await Course.create({ ...date, enrolledCount: 0 });
        return res.status(201).json({ course });
    } catch (err) {
        return next(err);
    }
});

//PATCH /api/courses/:id
router.patch("/courses/:id", requireAuth, requireRole("ADMIN"), async (req, res, next) => {
    try {
        const id = citesteId(req.params.id);
        const trimise = TOATE_CAMPURILE.filter((camp) => req.body?.[camp] !== undefined);
        if (trimise.length === 0) {
            throw new AppError(400, "NO_FIELDS", "Nu ai trimis niciun camp de modificat.");
        }

        const course = await Course.findByPk(id);
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Cursul nu a fost gasit.");
        }

        const date = citesteCampuri(req.body, false);
        if (date.capacity !== undefined && date.capacity < course.enrolledCount) {
            throw new AppError(409, "CAPACITY_BELOW_ENROLLED", `Capacitatea nu poate fi sub numarul de studenti inscrisi (${course.enrolledCount}).`);
        }
        let inceput;
        if (date.enrollStart === undefined) {
            inceput = course.enrollStart;
        }
        else {
            inceput = date.enrollStart;
        }

        let sfarsit;
        if (date.enrollStart === undefined) {
            sfarsit = course.enrollEnd;
        } else {
            sfarsit = date.enrollEnd;
        }

        if (new Date(inceput) >= new Date(sfarsit)) {
            throw new AppError(400, "VALIDATION_ERROR", "Datele cursului sunt invalide.", [
                { field: "enrollEnd", message: "Sfarsitul inscrierii trebuie sa fie dupa inceput." },
            ]);
        }

        await course.update(date);
        return res.status(200).json({ course });
    } catch (err) {
        return next(err);
    }
});

//DELETE /api/courses/:id
router.delete("/courses/:id", requireAuth, requireRole("ADMIN"), async (req, res, next) => {
    try {
        const id = citesteId(req.params.id);
        const course = await Course.findByPk(id);
        if (!course) {
            throw new AppError(404, "COURSE_NOT_FOUND", "Cursul nu a fost gasit.");
        }

        const active = await numaraInscrieriActive(id);
        if (active > 0) {
            throw new AppError(409, "COURSE_HAS_ENROLLMENTS", `Cursul are ${active} inscrieri active si nu poate fi sters.`);
        }

        await course.destroy();
        return res.status(204).send();
    } catch (err) {
        return next(err);
    }
});

export default router;