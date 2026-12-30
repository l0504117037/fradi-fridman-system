import mongoose, { Schema, Document, Types } from "mongoose";
import { IHairdresser } from "./Hairdresser";
import { IWig } from "./Wig";
import { ILineItem, LineItemSchema } from "./LineItem";
import { IPayment, PaymentSchema } from "./Payment";

export interface IHairdresserSale extends Document {
  hairdresser: IHairdresser["_id"];
  wig?: IWig["_id"]; // רק במכירות ישנות, של פאה אחת. מכירות חדשות נשמרות ב-items
  items: ILineItem[];
  totalPrice: number;
  date: Date;
  payments: IPayment[];
  note?: string;
}

const HairdresserSaleSchema: Schema = new Schema(
  {
    hairdresser: { type: Schema.Types.ObjectId, ref: "Hairdresser", required: true },
    wig:         { type: Schema.Types.ObjectId, ref: "Wig" },
    items:       [LineItemSchema],
    totalPrice:  { type: Number, required: true },
    date:        { type: Date, required: true, default: Date.now },
    payments:    [PaymentSchema],
    note:        { type: String },
  },
  { timestamps: true }
);

const HairdresserSale = mongoose.model<IHairdresserSale>("HairdresserSale", HairdresserSaleSchema);
export default HairdresserSale;
