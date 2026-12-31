import { Schema, Types } from "mongoose";

// פאה ומוצר מנוהלים במלאי. שיער, סקין ואחר נרשמים רק ככסף
export const LINE_KINDS = ["Wig", "Product", "hair", "skin", "other"] as const;
export type LineKind = (typeof LINE_KINDS)[number];

// שורה בקנייה מספק או במכירה לפאנית
export interface ILineItem {
  kind: LineKind;
  refs: Types.ObjectId[]; // הפאות עצמן (אחת לכל יחידה), או המוצר
  description: string;
  quantity: number;
  unitPrice: number;
  noStock?: boolean; // מוצר שנקנה או הוחזר בלי לשנות את המלאי
  warrantyEnd?: Date;
  loan?: Types.ObjectId; // פאה שהייתה אצל הפאנית לניסיון לפני שנמכרה
}

export const LineItemSchema: Schema = new Schema(
  {
    kind: { type: String, enum: LINE_KINDS, required: true },
    refs: [{ type: Schema.Types.ObjectId }],
    description: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    noStock: { type: Boolean },
    warrantyEnd: { type: Date },
    loan: { type: Schema.Types.ObjectId, ref: "HairdresserLoan" },
  },
  { _id: false }
);
