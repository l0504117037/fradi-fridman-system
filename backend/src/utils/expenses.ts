import Expense, { RecurringExpense } from "../models/Expense";
import { addMonthsClamped, israelDateKey } from "./date";

const isDuplicate = (err: unknown): boolean => (err as { code?: number })?.code === 11000;

// רושם את המועדים של ההוצאות הקבועות עד סוף החודש הנוכחי. אפשר לקרוא שוב ושוב בלי כפילויות
export const recordDueExpenses = async (): Promise<void> => {
  const monthEnd = `${israelDateKey().slice(0, 7)}-31`;
  const operations = [];
  for (const r of await RecurringExpense.find()) {
    const last = r.endDate && r.endDate < monthEnd ? r.endDate : monthEnd;
    for (let i = 0; ; i++) {
      const dueKey = addMonthsClamped(r.startDate, i * r.everyMonths);
      if (dueKey > last) break;
      const date = new Date(`${dueKey}T00:00:00Z`);
      operations.push({
        updateOne: {
          filter: { recurring: r._id, dueKey },
          update: {
            $setOnInsert: {
              name: r.name, amount: r.amount, date,
              payments: [{ amount: r.amount, date, method: r.method }],
            },
          },
          upsert: true,
        },
      });
    }
  }
  if (!operations.length) return;
  try {
    await Expense.bulkWrite(operations as any, { ordered: false });
  } catch (err) {
    // שתי בקשות במקביל: השנייה מגלה שהמועד כבר נרשם
    if (!isDuplicate(err)) throw err;
  }
};
