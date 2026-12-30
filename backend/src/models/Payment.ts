import { Schema } from "mongoose";

export const PAYMENT_METHODS = ["credit", "cheque", "cash", "transfer", "bit"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// תשלום בודד. עסקה בתשלומים נשמרת כשורה נפרדת לכל חודש, עם התאריך שבו הכסף נכנס
export interface IPayment {
  amount: number;
  date: Date;
  method?: PaymentMethod; // חסר בתשלומים שנרשמו לפני שנוסף אופן תשלום
  installment?: number; // תשלום 3...
  installments?: number; // ...מתוך 12
  chequeNumber?: string;
  returned?: boolean; // לא התקבל בפועל (צ'ק שחזר, חיוב שלא עבר)
}

export const PaymentSchema: Schema = new Schema(
  {
    amount: { type: Number, required: true },
    date: { type: Date, default: Date.now },
    method: { type: String, enum: PAYMENT_METHODS },
    installment: { type: Number },
    installments: { type: Number },
    chequeNumber: { type: String },
    returned: { type: Boolean },
  },
  { _id: false }
);
