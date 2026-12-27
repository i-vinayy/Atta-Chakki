import { getDb } from "./index";
import { seedInitialData } from "./bootstrap";

async function main() {
  const db = await getDb();
  const seeded = await seedInitialData(db as any);
  if (seeded) {
    console.log("Database seeded with wholesale wheat flour test data.");
  } else {
    console.log("Database already has products; skipping seed.");
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

