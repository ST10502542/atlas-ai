import { db, runMigrations } from "@/server/db";

runMigrations(db);
console.log("Migrations applied.");
