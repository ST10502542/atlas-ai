import { db, runMigrations } from "@/server/db";
import { DEMO_ADMIN, DEMO_DOMAIN, DEMO_MEMBER, DEMO_PASSWORD, DEMO_SLUG } from "@/server/seed/constants";
import { seedDemo } from "@/server/seed/demo";

runMigrations(db);
seedDemo({ name: "Northwind Outfitters", slug: DEMO_SLUG, emailDomain: DEMO_DOMAIN }).then(
  () => console.log(`Demo workspace 'Northwind Outfitters' seeded. Sign in with ${DEMO_ADMIN} or ${DEMO_MEMBER} / ${DEMO_PASSWORD}.`),
  (e) => {
    console.error("Seeding failed:", e);
    process.exit(1);
  },
);
