import { MethodAmount, Payment, PaymentInput, PaymentMethod } from "../api/types";
import { formatDateISO } from "./date";

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "credit", label: "אשראי" },
  { value: "cheque", label: "צ'קים" },
  { value: "cash", label: "מזומן" },
  { value: "transfer", label: "העברה בנקאית" },
  { value: "bit", label: "ביט" },
];

export const methodLabel = (method?: PaymentMethod | "none"): string =>
  PAYMENT_METHODS.find((m) => m.value === method)?.label ?? "לא צוין";

export const MAX_INSTALLMENTS = 36;

// ה-+ 0 הופך מינוס אפס לאפס רגיל
export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100 + 0;
export const money = (n: number): string => `₪${n.toLocaleString("he-IL")}`;
export const todayKey = (): string => formatDateISO(new Date());

// ---- טופס ----

export interface ChequeRow {
  amount: number | "";
  date: string;
  chequeNumber: string;
}

export interface PaymentLine {
  id: number;
  method: PaymentMethod | "";
  amount: number | "";
  date: string;
  installments: number | "";
  cheques: ChequeRow[];
}

let nextId = 1;
export const newPaymentLine = (): PaymentLine => ({
  id: nextId++,
  method: "",
  amount: "",
  date: todayKey(),
  installments: 1,
  cheques: [],
});

// אותה חלוקה כמו בשרת: באגורות, והשארית בתשלום הראשון
export const splitAmount = (total: number, count: number): number[] => {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => (i === 0 ? cents - base * (count - 1) : base) / 100);
};

const addMonthsClamped = (dateKey: string, months: number): string => {
  const [y, m, d] = dateKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
};

// ממלא מחדש את רשימת הצ'קים לפי הסכום, הכמות והתאריך. מספרי צ'קים שכבר הוקלדו נשמרים
export const withCheques = (line: PaymentLine): PaymentLine => {
  const count = Number(line.installments);
  const valid =
    line.method === "cheque" && Number(line.amount) > 0 && line.date &&
    Number.isInteger(count) && count >= 1 && count <= MAX_INSTALLMENTS;
  if (!valid) return { ...line, cheques: [] };
  return {
    ...line,
    cheques: splitAmount(Number(line.amount), count).map((amount, i) => ({
      amount,
      date: addMonthsClamped(line.date, i),
      chequeNumber: line.cheques[i]?.chequeNumber ?? "",
    })),
  };
};

export const linesTotal = (lines: PaymentLine[]): number =>
  round2(lines.reduce((s, l) => s + Number(l.amount || 0), 0));

// בודק את הטופס ומחזיר את מה ששולחים לשרת. שורה בלי סכום ובלי אופן נחשבת ריקה
export const toPaymentInputs = (lines: PaymentLine[], due: number | null): PaymentInput[] => {
  const filled = lines.filter((l) => l.amount !== "" || l.method !== "");
  const inputs = filled.map((l): PaymentInput => {
    if (!(Number(l.amount) > 0)) throw new Error("יש להזין סכום תשלום");
    if (!l.method) throw new Error("יש לבחור אופן תשלום");
    if (!l.date) throw new Error("יש להזין תאריך תשלום");
    const input: PaymentInput = { method: l.method, amount: Number(l.amount), date: l.date };
    if (l.method === "credit" || l.method === "cheque") {
      const count = Number(l.installments);
      if (!Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS) {
        throw new Error(`מספר התשלומים צריך להיות בין 1 ל-${MAX_INSTALLMENTS}`);
      }
      input.installments = count;
    }
    if (l.method === "cheque") {
      if (l.cheques.some((c) => !(Number(c.amount) > 0) || !c.date)) {
        throw new Error("יש להשלים סכום ותאריך לכל צ'ק");
      }
      input.rows = l.cheques.map((c) => ({ ...c, amount: Number(c.amount) }));
    }
    return input;
  });
  if (due !== null && linesTotal(filled) > round2(due)) {
    throw new Error("סכום התשלומים גבוה ממה שנשאר לשלם");
  }
  return inputs;
};

// הופך תשלומים קיימים בחזרה לטופס. תשלומים של אותה עסקה (1 מתוך 3, 2 מתוך 3...) חוזרים לשורה אחת
export const toPaymentLines = (payments: Payment[]): PaymentLine[] => {
  const groups: Payment[][] = [];
  for (const p of payments) {
    if ((p.installment ?? 1) > 1 && groups.length) groups[groups.length - 1].push(p);
    else groups.push([p]);
  }
  return groups.map((group) => ({
    ...newPaymentLine(),
    method: group[0].method ?? "",
    amount: round2(group.reduce((s, p) => s + p.amount, 0)),
    date: group[0].date.slice(0, 10),
    installments: group.length,
    cheques: group[0].method === "cheque"
      ? group.map((p) => ({ amount: p.amount, date: p.date.slice(0, 10), chequeNumber: p.chequeNumber ?? "" }))
      : [],
  }));
};

// איך שילמו, במשפט קצר: "אשראי (3 תשלומים), מזומן"
export const describePayments = (payments: Payment[]): string => {
  if (!payments.length) return "-";
  const active = payments.filter((p) => !p.returned);
  if (!active.length) return "התשלום לא עבר";
  const parts = toPaymentLines(active)
    .map((l) => methodLabel(l.method || "none") + (Number(l.installments) > 1 ? ` (${l.installments} ${l.method === "cheque" ? "צ'קים" : "תשלומים"})` : ""));
  return Array.from(new Set(parts)).join(", ");
};

// ---- סיכום ----

export const isUpcoming = (p: Payment): boolean => p.date.slice(0, 10) > todayKey();

export const summarizePayments = (payments: Payment[], total: number) => {
  const sum = (list: Payment[]) => round2(list.reduce((s, p) => s + (p.returned ? 0 : p.amount), 0));
  const received = sum(payments.filter((p) => !isUpcoming(p)));
  const upcoming = sum(payments.filter(isUpcoming));
  return { received, upcoming, unsettled: round2(total - received - upcoming) };
};

export const addToMethods = (list: MethodAmount[], items: MethodAmount[]): MethodAmount[] => {
  const result = list.map((m) => ({ ...m }));
  for (const item of items) {
    const existing = result.find((m) => m.method === item.method);
    if (existing) {
      existing.received = round2(existing.received + item.received);
      existing.upcoming = round2(existing.upcoming + item.upcoming);
    } else result.push({ ...item });
  }
  return result;
};

export const methodsOf = (payments: Payment[]): MethodAmount[] =>
  payments
    .filter((p) => !p.returned)
    .reduce<MethodAmount[]>(
      (list, p) =>
        addToMethods(list, [{
          method: p.method ?? "none",
          received: isUpcoming(p) ? 0 : p.amount,
          upcoming: isUpcoming(p) ? p.amount : 0,
        }]),
      []
    );
