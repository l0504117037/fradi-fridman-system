// עדכון חד־פעמי של נתונים קיימים:
//   1. מייל לא חובה: מוחק מיילים ריקים ומחליף את האינדקס הייחודי
//   2. כל פאה בנפרד: מפצל פאות שנרשמו בכמות, ונותן קוד זמני למי שאין
// בלי --apply רק מציג מה ישתנה. עם --apply קודם שומר גיבוי מלא לתיקייה backend/backups.
// שימוש: npx ts-node-dev --transpile-only src/scripts/migrateStock.ts [--apply]
import dotenv from "dotenv";
dotenv.config();

import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import Customer from "../models/Customer";
import Employee from "../models/Employee";
import HairdresserSale from "../models/HairdresserSale";
import Wig from "../models/Wig";
import { temporaryCodes } from "../utils/wigs";

const apply = process.argv.includes("--apply");

const backup = async () => {
  const dir = path.join(__dirname, "../../backups", new Date().toISOString().replace(/[:.]/g, "-"));
  fs.mkdirSync(dir, { recursive: true });
  const db = mongoose.connection.db!;
  for (const { name } of await db.listCollections().toArray()) {
    if (name.startsWith("system.")) continue;
    const docs = await db.collection(name).find().toArray();
    fs.writeFileSync(path.join(dir, `${name}.json`), mongoose.mongo.BSON.EJSON.stringify(docs, undefined, 1, { relaxed: false }));
    console.log(`גיבוי ${name}: ${docs.length}`);
  }
  console.log(`הגיבוי נשמר ב-${dir}`);
};

const fixMails = async () => {
  for (const [model, field] of [[Customer, "mail"], [Employee, "email"]] as const) {
    const collection = model.collection;
    const blank = { [field]: { $in: ["", null] }, };
    const count = await collection.countDocuments({ ...blank, [field]: { $exists: true, $in: ["", null] } });
    const indexes = await collection.indexes().catch(() => []);
    const old = indexes.find((i) => i.key[field] === 1 && !i.partialFilterExpression);
    console.log(`${model.modelName}: ${count} מיילים ריקים, אינדקס ישן: ${old ? "יוחלף" : "אין"}`);
    if (!apply) continue;
    await collection.updateMany(blank, { $unset: { [field]: 1 } });
    if (old) await collection.dropIndex(old.name!);
    await model.createIndexes();
  }
};

const splitWigs = async () => {
  const nextCode = await temporaryCodes();
  const used = new Set((await Wig.find().select("code")).map((w) => w.code));
  for (const wig of await Wig.find({ quantity: { $gt: 0 } })) {
    const sold =
      (await Customer.exists({ purchases: { $elemMatch: { itemType: "Wig", item: wig._id } } })) ||
      (await HairdresserSale.exists({ $or: [{ wig: wig._id }, { "items.refs": wig._id }] }));
    // פאה עם מכירות קודמות: הרשומה המקורית נשארת להיסטוריה, והמלאי עובר לרשומות חדשות
    const keep = sold ? 0 : 1;
    const extra = wig.quantity - keep;
    if (!extra && wig.code) continue;

    let n = keep;
    const codeFor = () => {
      if (!wig.code) return nextCode();
      let code;
      do code = `${wig.code}-${++n}`; while (used.has(code));
      used.add(code);
      return code;
    };
    const ownCode = wig.code || nextCode();
    const { _id, code: _code, quantity: _quantity, ...rest } = wig.toObject() as any;
    const copies = Array.from({ length: extra }, () => ({ ...rest, code: codeFor(), quantity: 1 }));
    console.log(`${wig.name} (${wig.code ?? "בלי קוד"}), כמות ${wig.quantity}${sold ? ", עם מכירות קודמות" : ""} -> ` +
      [...(keep ? [ownCode] : []), ...copies.map((c) => c.code)].join(", "));
    if (!apply) continue;
    if (copies.length) await Wig.insertMany(copies);
    await Wig.updateOne({ _id }, { $set: { quantity: keep, ...(keep && { code: ownCode }) } });
  }
};

const main = async () => {
  await mongoose.connect(process.env.MONGO_URI as string, { autoIndex: false });
  console.log(`מסד: ${mongoose.connection.host}/${mongoose.connection.name} | ${apply ? "ביצוע" : "הצגה בלבד, בלי שינוי"}`);
  if (apply) await backup();
  await fixMails();
  await splitWigs();
  await mongoose.disconnect();
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
