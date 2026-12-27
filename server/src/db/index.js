import fs from "node:fs";
import path from "node:path";
import { Sequelize } from "sequelize";

const storage = process.env.DB_STORAGE || "./data/app.sqlite";

fs.mkdirSync(path.dirname(storage), { recursive: true });

export const sequelize = new Sequelize({
    dialect: "sqlite",
    storage,
    logging: false,
    define: {
        underscored: true,
    },
});

export async function connectDatabase() {
    await sequelize.authenticate();
    await sequelize.query("PRAGMA journal_mode=WAL;");
    await sequelize.query("PRAGMA foreign_keys=ON;");
    await sequelize.query("PRAGMA busy_timeout=5000;");
    return sequelize;
}