// Copies every collection from a source MongoDB to a target MongoDB.
// Usage: SOURCE_URI=... TARGET_URI=... npx ts-node-dev --transpile-only src/scripts/copyLocalToAtlas.ts
import mongoose from "mongoose";

async function main() {
  const sourceUri = process.env.SOURCE_URI;
  const targetUri = process.env.TARGET_URI;
  if (!sourceUri || !targetUri) throw new Error("SOURCE_URI and TARGET_URI are required");

  const src = await mongoose.createConnection(sourceUri).asPromise();
  const dst = await mongoose.createConnection(targetUri).asPromise();

  const collections = await src.db!.listCollections().toArray();
  for (const { name } of collections) {
    if (name.startsWith("system.")) continue;
    const docs = await src.db!.collection(name).find().toArray();
    const existing = await dst.db!.collection(name).countDocuments();
    if (existing > 0) {
      console.log(`${name}: target already has ${existing} docs — skipped`);
      continue;
    }
    if (docs.length) await dst.db!.collection(name).insertMany(docs);
    console.log(`${name}: copied ${docs.length}`);
  }

  await src.close();
  await dst.close();
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
