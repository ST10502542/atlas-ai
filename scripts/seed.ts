import { eq } from "drizzle-orm";
import { db, runMigrations } from "@/server/db";
import { document } from "@/server/db/schema";
import { DEMO_ADMIN, DEMO_DOMAIN, DEMO_MEMBER, DEMO_PASSWORD, DEMO_SLUG } from "@/server/seed/constants";
import { seedDemo } from "@/server/seed/demo";

runMigrations(db);
seedDemo({ name: "Northwind Outfitters", slug: DEMO_SLUG, emailDomain: DEMO_DOMAIN }).then(
  ({ workspaceId }) => {
    const docs = db.select({ status: document.status }).from(document).where(eq(document.workspaceId, workspaceId)).all();
    console.log(`Demo workspace 'Northwind Outfitters' seeded with ${docs.filter((d) => d.status === "ready").length}/${docs.length} ready documents. Sign in with ${DEMO_ADMIN} or ${DEMO_MEMBER} / ${DEMO_PASSWORD}.`);
  },
  (e) => {
    console.error("Seeding failed:", e);
    process.exit(1);
  },
);
