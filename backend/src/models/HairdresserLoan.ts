import mongoose, { Schema, Document, Types } from "mongoose";

// פאה שפאנית לקחה לניסיון. אין עליה חוב עד שהיא נמכרת
export interface IHairdresserLoan extends Document {
  hairdresser: Types.ObjectId;
  wig: Types.ObjectId;
  price: number; // המחיר שסוכם אם תימכר
  takenAt: Date;
  status: "out" | "sold" | "returned";
  closedAt?: Date;
  sale?: Types.ObjectId;
}

const HairdresserLoanSchema: Schema = new Schema(
  {
    hairdresser: { type: Schema.Types.ObjectId, ref: "Hairdresser", required: true },
    wig: { type: Schema.Types.ObjectId, ref: "Wig", required: true },
    price: { type: Number, required: true, min: 0 },
    takenAt: { type: Date, required: true },
    status: { type: String, enum: ["out", "sold", "returned"], default: "out" },
    closedAt: { type: Date },
    sale: { type: Schema.Types.ObjectId, ref: "HairdresserSale" },
  },
  { timestamps: true }
);

// פאה יכולה להיות אצל פאנית אחת בלבד
HairdresserLoanSchema.index({ wig: 1 }, { unique: true, partialFilterExpression: { status: "out" } });

const HairdresserLoan = mongoose.model<IHairdresserLoan>("HairdresserLoan", HairdresserLoanSchema);
export default HairdresserLoan;
