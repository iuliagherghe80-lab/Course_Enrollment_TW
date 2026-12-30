import { copyFileSync, unlinkSync } from "node:fs";
import sqlite3 from "sqlite3";

const BAZA = "server/data/app.sqlite";
const COPIE = "server/data/masuratoare-temp.sqlite";
const REPETARI = 30;

const INTEROGARI = [
    {
        nume: "listare implicita (ORDER BY title, id LIMIT 20)",
        sql: "SELECT * FROM courses ORDER BY title ASC, id ASC LIMIT 20 OFFSET 0",
    },
    {
        nume: "numarare totala",
        sql: "SELECT COUNT(*) AS total FROM courses",
    },
    {
        nume: "filtru pe departament",
        sql: "SELECT * FROM courses WHERE department = 'Informatica' ORDER BY title ASC, id ASC LIMIT 20",
    },
    {
        nume: "cautare textuala (LIKE '%...%')",
        sql: "SELECT * FROM courses WHERE title LIKE '%algebra%' ORDER BY title ASC, id ASC LIMIT 20",
    },
];

const INDEXURI = [
    "courses_title_id",
    "courses_department_title",
    "courses_semester_year",
    "courses_credits_id",
];

function ruleaza(db, sql) {
    return new Promise(function (rezolva, respinge) {
        db.all(sql, function (eroare, randuri) {
            if (eroare) {
                respinge(eroare);
                return;
            }
            rezolva(randuri);
        });
    });
}

async function masoara(db, sql) {
    await ruleaza(db, sql);
    const inceput = process.hrtime.bigint();
    for (let i = 0; i < REPETARI; i = i + 1) {
        await ruleaza(db, sql);
    }
    const sfarsit = process.hrtime.bigint();
    return Number(sfarsit - inceput) / 1e6 / REPETARI;
}

async function planul(db, sql) {
    const randuri = await ruleaza(db, "EXPLAIN QUERY PLAN " + sql);
    return randuri.map(function (r) { return r.detail; }).join(" | ");
}

async function principal() {
    copyFileSync(BAZA, COPIE);
    const db = new sqlite3.Database(COPIE);

    const cuIndexuri = [];
    for (const interogare of INTEROGARI) {
        cuIndexuri.push({
            durata: await masoara(db, interogare.sql),
            plan: await planul(db, interogare.sql),
        });
    }

    for (const nume of INDEXURI) {
        await ruleaza(db, "DROP INDEX IF EXISTS " + nume);
    }

    const faraIndexuri = [];
    for (const interogare of INTEROGARI) {
        faraIndexuri.push({
            durata: await masoara(db, interogare.sql),
            plan: await planul(db, interogare.sql),
        });
    }

    console.log("Medie pe " + REPETARI + " rulari, pe o copie a bazei.\n");
    for (let i = 0; i < INTEROGARI.length; i = i + 1) {
        console.log(INTEROGARI[i].nume);
        console.log("  fara indexuri : " + faraIndexuri[i].durata.toFixed(2) + " ms");
        console.log("                  " + faraIndexuri[i].plan);
        console.log("  cu indexuri   : " + cuIndexuri[i].durata.toFixed(2) + " ms");
        console.log("                  " + cuIndexuri[i].plan);
        console.log("");
    }

    db.close(function () {
        unlinkSync(COPIE);
        console.log("Copia temporara a fost stearsa. app.sqlite nu a fost modificata.");
    });
}

principal();