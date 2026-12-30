import mongoose, { Schema, Document, Types } from "mongoose";
import { IPayment, PAYMENT_METHODS, PaymentMethod, PaymentSchema } from "./Payment";

// הוצאה קבועה, לדוגמה ארנונה כל חודשיים. כל מועד שלה נרשם כ-Expense
export interface IRecurringExpense extends Document {
  name: string;
  amount: number;
  everyMonths: number;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // נקבע כשמפסיקים
  method: PaymentMethod;
}

const RecurringExpenseSchema: Schema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0.01 },
    everyMonths: { type: Number, required: true, min: 1, max: 60 },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
  },
  { timestamps: true }
);

export const RecurringExpense = mongoose.model<IRecurringExpense>("RecurringExpense", RecurringExpenseSchema);

export interface IExpense extends Document {
  name: string;
  amount: number; // סכום כל התשלומים
  date: Date; // תאריך התשלום הראשון
  note?: string;
  payments: IPayment[];
  recurring?: Types.ObjectId;
  dueKey?: string; // המועד המקורי של ההוצאה הקבועה, לא משתנה גם אם התאריך תוקן
  skipped?: boolean;
}

const ExpenseSchema: Schema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
    date: { type: Date, required: true },
    note: { type: String },
    payments: [PaymentSchema],
    recurring: { type: Schema.Types.ObjectId, ref: "RecurringExpense" },
    dueKey: { type: String },
    skipped: { type: Boolean },
  },
  { timestamps: true }
);

// כל מועד של הוצאה קבועה נרשם פעם אחת בלבד
ExpenseSchema.index(
  { recurring: 1, dueKey: 1 },
  { unique: true, partialFilterExpression: { dueKey: { $type: "string" } } }
);

const Expense = mongoose.model<IExpense>("Expense", ExpenseSchema);
export default Expense;
