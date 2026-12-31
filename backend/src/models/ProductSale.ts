import mongoose, { Schema, Document, Types } from "mongoose";
import { ILineItem, LineItemSchema } from "./LineItem";
import { IPayment, PaymentSchema } from "./Payment";

// מכירת מוצרים ממסך המוצרים, בלי תור: ללקוחה, או לקונה בלי כרטיס
export interface IProductSale extends Document {
  customer?: Types.ObjectId;
  buyerName?: string; // רק בלי כרטיס
  items: ILineItem[];
  totalPrice: number;
  date: Date;
  payments: IPayment[];
  note?: string;
}

const ProductSaleSchema: Schema = new Schema(
  {
    customer: { type: Schema.Types.ObjectId, ref: "Customer", index: true },
    buyerName: { type: String, trim: true },
    items: [LineItemSchema],
    totalPrice: { type: Number, required: true },
    date: { type: Date, required: true },
    payments: [PaymentSchema],
    note: { type: String, trim: true },
  },
  { timestamps: true }
);

const ProductSale = mongoose.model<IProductSale>("ProductSale", ProductSaleSchema);
export default ProductSale;
