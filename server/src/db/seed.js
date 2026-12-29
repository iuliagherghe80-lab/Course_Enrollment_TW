import "dotenv/config";
import { connectDatabase, sequelize } from "./index.js";
import { createSchema } from "./schema.js";
import { hashPassword } from "../utils/password.js";

const NUMAR_STUDENTI = 10000;
const CODURI_DE_CURS = 2500;
const ANI = [2024, 2025, 2026, 2027];
const SEMESTRE = [1, 2];
const LOT = 1000;
const SAMANTA = 20262027;

const PAROLA_COMUNA = "Parola123!";

function creeazaGenerator(samanta) {
    const MODUL = 2147483647;
    const MULTIPLICATOR = 16807;

    let stare = samanta % MODUL;
    if (stare <= 0) {
        stare += MODUL - 1;
    }

    return function urmatorul() {
        stare = (stare * MULTIPLICATOR) % MODUL;
        return (stare - 1) / (MODUL - 1);
    };
}

const aleator = creeazaGenerator(SAMANTA);

function intreg(minim, maxim) {
    return minim + Math.floor(aleator() * (maxim - minim + 1));
}

function alege(lista) {
    return lista[Math.floor(aleator() * lista.length)];
}

const DEPARTAMENTE = ["CSIE", "MATE", "FABIZ", "REI", "MAN", "FIN", "MK", "ETA"];
const SUBSTANTIVE = ["Algoritmi", "Baze de date", "Statistica", "Econometrie", "Retele",
    "Contabilitate", "Marketing", "Management", "Finante", "Programare",
    "Analiza datelor", "Inteligenta artificiala", "Logistica", "Audit", "Fiscalitate"];
const ADJECTIVE = ["aplicata", "avansata", "introductiva", "comparata", "moderna",
    "digitala", "internationala", "cantitativa", "experimentala", "practica"];

async function golesteTabelele() {
    await sequelize.query("DELETE FROM enrollments");
    await sequelize.query("DELETE FROM courses");
    await sequelize.query("DELETE FROM users");
    await sequelize.query("DELETE FROM sqlite_sequence WHERE name IN ('users', 'courses', 'enrollments')");
}

async function inserareInLoturi(tabel, coloane, randuri) {
    const listaColoane = coloane.join(", ");
    for (let i = 0; i < randuri.length; i += LOT) {
        const lot = randuri.slice(i, i + LOT);
        const semne = lot.map(() => `(${coloane.map(() => "?").join(", ")})`).join(", ");
        const valori = lot.flat();
        await sequelize.query(`INSERT INTO ${tabel} (${listaColoane}) VALUES ${semne}`, {
            replacements: valori,
        });
    }
}

async function main() {
    const start = Date.now();

    await connectDatabase();
    await createSchema();
    await golesteTabelele();

    const hash = hashPassword(PAROLA_COMUNA);
    const acum = new Date().toISOString().replace("T", " ").replace("Z", " +00:00");

    const utilizatori = [
        ["admin@test.ro", hash, "Administrator Test", "ADMIN", acum, acum],
        ["student@test.ro", hash, "Student Test", "STUDENT", acum, acum]
    ];

    for (let i = 1; i <= NUMAR_STUDENTI; i++) {
        utilizatori.push([`student${i}@test.ro`, hash, `Student Numarul ${i}`, "STUDENT", acum, acum]);
    }
    await inserareInLoturi("users",
        ["email", "password_hash", "full_name", "role", "created_at", "updated_at"],
        utilizatori);

    const primulStudentId = 3;

    const cursuri = [];
    for (let i = 0; i < CODURI_DE_CURS; i++) {
        const titlu = `${alege(SUBSTANTIVE)} ${alege(ADJECTIVE)} ${i + 1}`;
        const departament = alege(DEPARTAMENTE);
        const credite = intreg(3, 6);

        for (const an of ANI) {
            for (const semestru of SEMESTRE) {
                cursuri.push([
                    `TW${1000 + i}`, titlu, departament, credite,
                    intreg(10, 120), 0, semestru, an,
                    `${an}-0${semestru === 1 ? 9 : 2}-01 00:00:00.000 +00:00`,
                    `${an + 1}-06-30 00:00:00.000 +00:00`,
                    acum, acum,
                ]);
            }
        }
    }

    await inserareInLoturi("courses",
        ["code", "title", "department", "credits", "capacity", "enrolled_count",
            "semester", "year", "enroll_start", "enroll_end", "created_at", "updated_at"],
        cursuri);

    const PAS = 7919;
    const inscrieri = [];
    for (let idx = 0; idx < cursuri.length; idx += 3) {
        const courseId = idx + 1;
        const capacitate = cursuri[idx][4];
        const ocupate = Math.min(capacitate, intreg(0, Math.floor(capacitate * 0.9)));
        if (ocupate === 0) {
            continue;
        }

        let pozitie = intreg(0, NUMAR_STUDENTI - 1);
        for (let k = 0; k < ocupate; k++) {
            pozitie = (pozitie + PAS) % NUMAR_STUDENTI;
            inscrieri.push([primulStudentId + pozitie, courseId, "ENROLLED", null, acum, acum]);
        }
    }

    const idCursCON = 2;
    const capacitateCON = 30;
    const inscrisiCON = 29;
    let pozitieCON = 500;
    for (let k = 0; k < inscrisiCON; k++) {
        pozitieCON = (pozitieCON + PAS) % NUMAR_STUDENTI;
        inscrieri.push([primulStudentId + pozitieCON, idCursCON, "ENROLLED", null, acum, acum]);
    }

    await inserareInLoturi("enrollments",
        ["student_id", "course_id", "status", "waitlist_position", "created_at", "updated_at"],
        inscrieri);

    await sequelize.query(`
        UPDATE courses 
        SET enrolled_count =(
        SELECT COUNT(*) FROM enrollments e
        WHERE e.course_id=courses.id AND status='ENROLLED')`
    );
    await sequelize.query(
        "UPDATE courses SET capacity = ? WHERE id = ?",
        { replacements: [capacitateCON, idCursCON] }
    );

    const [[verificare]] = await sequelize.query(`
        SELECT
          (SELECT COUNT(*) FROM users)       AS utilizatori,
          (SELECT COUNT(*) FROM courses)     AS cursuri,
          (SELECT COUNT(*) FROM enrollments) AS inscrieri,
          (SELECT COUNT(*) FROM courses WHERE enrolled_count > capacity) AS supraalocate
    `);

    const [[con]] = await sequelize.query(
        "SELECT code, capacity, enrolled_count FROM courses WHERE id = ?",
        { replacements: [idCursCON] }
    );

    console.log(`Seed terminat in ${((Date.now() - start) / 1000).toFixed(1)} s`);
    console.log(`  utilizatori: ${verificare.utilizatori}`);
    console.log(`  cursuri:     ${verificare.cursuri}`);
    console.log(`  inscrieri:   ${verificare.inscrieri}`);
    console.log(`  supraalocate: ${verificare.supraalocate} (trebuie 0)`);
    console.log(`  curs CON:    ${con.code} -> ${con.enrolled_count}/${con.capacity}, un loc liber`);
    console.log(`  parola pentru toate conturile: ${PAROLA_COMUNA}`);

    await sequelize.close();
}

await main();