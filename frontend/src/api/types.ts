export type PaymentMethod = "credit" | "cheque" | "cash" | "transfer" | "bit";

// עסקה בתשלומים נשמרת כשורה נפרדת לכל חודש
export interface Payment {
  amount: number;
  date: string;
  method?: PaymentMethod; // חסר בתשלומים ישנים
  installment?: number;
  installments?: number;
  chequeNumber?: string;
  returned?: boolean; // לא התקבל בפועל
}

export interface PaymentInput {
  method: PaymentMethod;
  amount: number;
  date: string;
  installments?: number;
  rows?: { amount: number; date: string; chequeNumber?: string }[];
}

export interface PaymentPatch {
  expected: { amount: number; date: string };
  amount?: number;
  date?: string;
  method?: PaymentMethod;
  chequeNumber?: string;
  returned?: boolean;
}

export interface MethodAmount {
  method: PaymentMethod | "none";
  received: number;
  upcoming: number;
}

export interface Product {
  _id: string;
  type: string;
  price: number;
  quantity: number;
  warrantyTime: number;
}

export interface Wig {
  _id: string;
  code?: string;
  name: string;
  color?: string;
  size?: string;
  price: number;
  cost?: number;
  quantity: number; // 1 = אצלי, 0 = לא אצלי
  warrantyTime: number;
  supplier?: Pick<Supplier, "_id" | "name"> | string;
  category: "boutique" | "standard";
  // רק למנהלת
  location?: "studio" | "hairdresser" | "sold" | "supplier";
  holder?: { _id: string; name: string };
}

export interface WigInput {
  code?: string;
  name: string;
  color?: string;
  size?: string;
  price: number;
  cost?: number;
  warrantyTime: number;
  supplier?: string;
  category: "boutique" | "standard";
}

// שורה בקנייה מספק או במכירה לפאנית
export type LineKind = "Wig" | "Product" | "hair" | "skin" | "other";

export interface LineItem {
  kind: LineKind;
  refs: string[];
  description: string;
  quantity: number;
  unitPrice: number;
  noStock?: boolean; // נקנה או הוחזר בלי לשנות את המלאי
  warrantyEnd?: string;
  loan?: string;
}

// מכירה ממסך המוצרים
export interface ProductSale {
  _id: string;
  customer?: Pick<Customer, "_id" | "firstname" | "lastname"> | null;
  buyerName?: string;
  items: LineItem[];
  totalPrice: number;
  date: string;
  payments: Payment[];
  note?: string;
}

// כמה נקנה וכמה נמכר ממוצר בחודש אחד
export interface ProductStat {
  product: string;
  month: string; // YYYY-MM
  bought: number;
  boughtAmount: number;
  sold: number;
  soldAmount: number;
}

// שיער שנלקח מספק בקומיסיון
export interface Consignment {
  _id: string;
  description: string;
  grams: number;
  price: number;
  per: 1 | 100 | 1000; // המחיר הוא לכמה גרם
  takenAt: string;
  status: "out" | "closed";
  returnedGrams?: number;
  closedAt?: string;
  purchase?: string;
}

export interface Expense {
  _id: string;
  name: string;
  amount: number;
  date: string;
  note?: string;
  payments: Payment[];
  recurring?: string;
  skipped?: boolean;
}

export interface RecurringExpense {
  _id: string;
  name: string;
  amount: number;
  everyMonths: number;
  startDate: string; // YYYY-MM-DD
  endDate?: string;
  method: PaymentMethod;
}

export interface Hairdresser {
  _id: string;
  firstName: string;
  lastName: string;
  phone?: string;
  email?: string;
  // רק ברשימה
  heldCount?: number;
  balance?: number;
}

export interface HairdresserLoan {
  _id: string;
  wig: Wig | null;
  price: number;
  takenAt: string;
  status: "out" | "sold" | "returned";
  closedAt?: string;
}

export interface HairdresserSale {
  _id: string;
  hairdresser: string;
  wig?: Wig; // רק במכירות ישנות
  items: LineItem[];
  totalPrice: number;
  date: string;
  payments: Payment[];
  note?: string;
}

export interface HairdresserDetail {
  hairdresser: Hairdresser;
  sales: HairdresserSale[];
  loans: HairdresserLoan[];
}

export interface ServiceItem {
  _id: string;
  name: string;
  price: number;
  duration?: number;
  description?: string;
}

export interface SupplierTransaction {
  _id: string;
  type: "purchase" | "return" | "payment";
  amount: number;
  items: LineItem[]; // ריק בתנועות ישנות
  payments: Payment[];
  date: string;
  note?: string;
}

export interface SupplierSummary {
  totalPurchased: number;
  totalReturned: number;
  totalPaid: number;
  upcoming: number;
  balance: number;
}

export interface Supplier {
  _id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  transactions: SupplierTransaction[];
  summary?: SupplierSummary;
}

export interface Customer {
  _id: string;
  firstname: string;
  lastname: string;
  phone?: string;
  mail?: string;
}

export interface HistoryItem {
  kind: "purchase" | "service" | "sale"; // sale = מכירה ממסך המוצרים
  _id: string;
  date: string;
  paid: number; // נכנס עד היום
  upcoming: number; // תשלומים עתידיים
  balance: number; // לא הוסדר
  payments: Payment[];
  // purchase-only fields
  itemType?: "Product" | "Wig";
  item?: Product | Wig;
  totalPrice?: number;
  warrantyEnd?: string;
  // sale-only fields
  items?: LineItem[];
  // service-only fields
  service?: ServiceItem;
  price?: number;
  note?: string;
}

export interface CustomerHistory {
  customer: Customer;
  history: HistoryItem[];
}

export type AppointmentStatus = "scheduled" | "done" | "cancelled" | "no-show";
export type ActionKind = "purchase" | "service";

export interface Appointment {
  _id: string;
  customer: Customer;
  date: string;
  time: string;
  status: AppointmentStatus;
  note?: string;
  actionKind: ActionKind;
  actionId: string;
  actionLabel: string;
  actionPrice: number;
  // הפריט/השירות המקושר בפועל (מוצר/פאה/שירות) - משמש לעדכון התור
  refItemType?: "Product" | "Wig" | "Service";
  refItemId?: string;
}

// סיכום חודשי (לפי לוח שנה לועזי): לכל פריט - מה נמכר בחודש, ומה עבר בו בפועל לפי תאריך התשלום
export interface MonthlySummaryEntry {
  month: string; // YYYY-MM
  itemName: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
  received: number;
  previous: number; // מתוך received: על חודשים קודמים
  advance: number; // מתוך received: מקדמות על חודשים הבאים
  upcoming: number;
  unsettled: number; // רק על המכירות של החודש עצמו
  methods: MethodAmount[];
}

export interface MonthlySummaryReport {
  products: MonthlySummaryEntry[];
  customerWigs: MonthlySummaryEntry[];
  hairdresserWigs: MonthlySummaryEntry[];
  hairdressersByCategory: MonthlySummaryEntry[];
  services: MonthlySummaryEntry[];
  suppliers: MonthlySummaryEntry[];
  employees: MonthlySummaryEntry[];
}

// סיכום שנתי: הכנסות / הוצאות / רווח לפי חודש
export interface CategoryAmount {
  label: string;
  amount: number;
  type: "income" | "expense";
}

export interface PeriodSummary {
  incomeCommitted: number; // כמה עשיתי
  incomeReceived: number; // כמה נכנס פיזית
  receivedFrom: { current: number; previous: number; advance: number };
  expected: number;
  salesStatus: { received: number; upcoming: number; unsettled: number };
  methods: MethodAmount[];
  expenses: number;
  expectedExpenses: number;
  profit: number;
  categories: CategoryAmount[];
}

export interface YearlySummaryResponse {
  today: string; // YYYY-MM-DD
  months: (PeriodSummary & { month: string })[]; // YYYY-MM
  years: (PeriodSummary & { year: string })[]; // YYYY
}

export interface Employee {
  _id: string;
  firstName: string;
  lastName: string;
  phone?: string;
  email?: string;
  hourlyRate: number; // שכר לשעה - סטודיו
  handworkRate?: number; // שכר לשעה - עבודות יד
  clockCode?: string;
}

export interface EmployeeMonthly {
  _id: string;
  employee: string;
  date: string;
  hoursWorked: number;
  studioHours: number;
  handworkHours: number;
  salaryDue: number;
  salaryPaid: number;
  payments?: Payment[];
  fromClock?: boolean; // השעות נלקחו משעון הנוכחות
}

// שעון נוכחות
export type WorkType = "studio" | "handwork";

export interface AttendanceEntry {
  _id: string;
  employee: string;
  date: string; // YYYY-MM-DD
  source: "clock" | "manual";
  workType: WorkType;
  clockIn: string | null;
  clockOut: string | null;
  hours: number;
  isOpen: boolean;
  note: string;
}

// שעות שעובדת רשמה לעצמה, ומחכות לאישור המנהלת
export interface HoursRequest {
  _id: string;
  employee: string;
  date: string;
  hours: number;
  note: string;
}

// תיקון החתמה שעובדת ביקשה, ומחכה לאישור המנהלת
export interface PunchRequest {
  _id: string;
  employee: string;
  date: string;
  clockIn: string;
  clockOut: string;
  attendance?: string; // הכניסה שחסרה לה יציאה. ריק = יום שלא הוחתם
  note: string;
}

export interface PunchInput {
  date: string;
  clockIn?: string; // HH:MM. ריק כשיש כבר כניסה בלי יציאה
  clockOut: string;
  note: string;
}

export interface AttendanceInput {
  employee: string;
  date: string;
  workType: WorkType;
  note: string;
  hours?: number;
  clockIn?: string; // HH:MM
  clockOut?: string;
}

export interface ClockStatus {
  name: string;
  today: string;
  month: string; // החודש שמוצג
  openSince: string | null;
  openEntries: { _id: string; date: string; clockIn: string }[]; // כניסות בלי יציאה
  summary: { studioHours: number; handworkHours: number };
  email: string | null; // כתובת מוסתרת חלקית, או null אם לא רשומה
  requests: HoursRequest[];
  punchRequests: PunchRequest[];
  entries: AttendanceEntry[];
}

export interface AttendanceSummary {
  employee: string;
  name: string;
  studioHours: number;
  handworkHours: number;
  due: number; // לפי שעות, רק להשוואה לתלוש
  paid: number;
  recordId: string | null; // הרשומה החודשית, לתיקון תשלומים
  payments: Payment[];
  openCount: number;
  missingHandworkRate: boolean;
  cardHours: number | null; // שעות שהוקלדו בכרטיס ושונות מהשעון
}

export interface SalaryInput {
  employee: string;
  amount: number;
  method: PaymentMethod | "";
  date: string;
  expectedPaid: number; // כמה היה רשום ששולם כשהמסך נפתח
}

export interface AttendanceMonth {
  today: string;
  entries: AttendanceEntry[];
  summaries: AttendanceSummary[];
  requests: HoursRequest[];
  punchRequests: PunchRequest[];
  insideNow: { employee: string; since: string }[];
}

// בקשה ליצירת תור + פעולה (רכישה/שירות) חדשה ללקוחה
export interface CreateAppointmentInput {
  customer: string;
  date: string;
  time: string;
  note?: string;
  status?: AppointmentStatus;
  actionKind: ActionKind;
  // לפעולת רכישה
  itemType?: "Product" | "Wig";
  itemId?: string;
  totalPrice?: number;
  // לפעולת שירות
  serviceId?: string;
  price?: number;
  // משותף
  payments?: PaymentInput[];
}

// בקשה לעדכון תור קיים - כל השדות אופציונליים
export interface UpdateAppointmentInput {
  date?: string;
  time?: string;
  note?: string;
  status?: AppointmentStatus;
  actionKind?: ActionKind;
  itemType?: "Product" | "Wig";
  itemId?: string;
  totalPrice?: number;
  serviceId?: string;
  price?: number;
}
