import "dotenv/config";
import { connectDatabase, sequelize } from "./index.js";
import { createSchema } from "./schema.js";

await connectDatabase();
await createSchema();

const [[mode]]=await sequelize.query("PRAGMA journal_mode");
console.log(`Baza de date este pregatita (journal_mode=${mode.journal_mode}).`);

await sequelize.close();