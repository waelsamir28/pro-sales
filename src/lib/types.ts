export type Screen = "home" | "sale" | "purchase" | "sale-return" | "purchase-return" | "inventory" | "customers" | "suppliers" | "installments" | "treasury" | "reports" | "users" | "settings" | "orders";
export type ModalKind = "product" | "party" | "search" | "statement" | "expense" | "barcode" | "database" | "license" | "user" | "stocktake" | "payment" | "plan" | "receipt" | "overpayment" | "shift" | "invoice" | "confirm" | "batch" | "purchaseOrder" | "quotation" | "reservation" | "cameraScan" | "notifications" | "unit" | "stocktakeSession" | "importProducts" | null;
export interface Product { id: number; sku: string; name: string; category: string; unit: string; cost: number; price: number; wholesalePrice: number; stock: number; minStock: number; expiry: string | null; warehouse: string; active: boolean }
export interface ProductUnit { id: number; productId: number; name: string; factor: number; barcode: string; price: number | null }
export interface Batch { id: number; productId: number; batchNumber: string; expiryDate: string | null; quantity: number; receivedAt: string; invoiceId: number | null }
export interface PurchaseOrder { id: number; number: number; supplierPartyId: number | null; supplierName: string; status: string; total: number; note: string; createdBy: string; createdAt: string; receivedAt: string | null }
export interface PurchaseOrderItem { id: number; orderId: number; productId: number; name: string; sku: string; quantity: number; price: number; receivedQty: number }
export interface Quotation { id: number; number: number; partyId: number | null; partyName: string; status: string; total: number; validUntil: string | null; note: string; createdBy: string; convertedInvoiceId: number | null; createdAt: string }
export interface QuotationItem { id: number; quotationId: number; productId: number; name: string; sku: string; quantity: number; price: number; unit: string }
export interface Reservation { id: number; productId: number; partyId: number | null; partyName: string; quantity: number; status: string; invoiceId: number | null; createdAt: string; expiresAt: string | null }
export interface NotificationRow { id: number; channel: string; recipient: string; message: string; status: string; providerRef: string; error: string; relatedType: string; relatedId: number | null; createdAt: string; sentAt: string | null }
export interface BackupRun { id: number; status: string; sizeBytes: number; checksum: string; encrypted: boolean; storage: string; error: string; createdAt: string }
export interface Party { id: number; name: string; type: string; phone: string; address: string; notes?: string; openingBalance: number; balance: number; creditLimit: number; active: boolean; nextDueDate?: string; nextDueAmount?: number; addresses?: string[]; points?: number; publicToken?: string }
export interface Invoice { id: number; number: number; type: string; partyId: number | null; partyName: string; total: number; paid: number; cost: number; paymentMethod: string; paymentRef?: string; discount?: number; loyaltyEarned?: number; loyaltyRedeemed?: number; originalInvoiceId?: number | null; userName: string; note: string; createdAt: string }
export interface InvoiceItem { id: number; invoiceId: number; productId: number; name: string; sku: string; quantity: number; price: number; cost: number; unit: string }
export interface CartItem { productId: number; name: string; sku: string; quantity: number; price: number; cost: number; unit: string; unitFactor?: number; unitId?: number | null }
export interface LedgerEntry { id: number; partyId: number; invoiceId: number | null; description: string; debit: number; credit: number; createdAt: string }
export interface Installment { id: number; invoiceId: number; partyId: number; amount: number; paid: number; dueDate: string }
export interface CashEntry { id: number; type: string; category: string; description: string; amount: number; paymentMethod: string; invoiceId: number | null; userName: string; createdAt: string }
export interface User { id: number; username: string; name: string; role: string; permissions: string[]; active: boolean; hasPin?: boolean }
export interface Shift { id: number; userName: string; opening: number; closing: number | null; openedAt: string; closedAt: string | null }
export interface MoneyBox { background: string; color: string }
export interface Settings {
  storeName: string; phone: string; address: string; taxNumber: string; crNumber: string; logo: string; theme: string; primary: string; hover: string; pressed: string; textColor: string;
  fontScale: number; loginEnabled: boolean; sound: boolean; receiptTemplate: string; menuBackground: string; menuText: string; menuOpacity: number;
  hiddenModules: string[]; moduleOrder: string[]; displayPromos: string; screenAnimation: string; menuAnimation: string; cardAnimation: string;
  boxWidth: number; boxHeight: number; boxAlignment: string; moneyBoxes: MoneyBox[]; showStats: boolean; showChart: boolean; showTransactions: boolean; showStock: boolean; license: string; licensePlan: string; licenseExpires?: string; licenseDevice?: string; licenseActivatedAt?: string;
  // اقتراح 12: الطباعة الصامتة ودرج الكاش
  printAgentUrl: string; cashDrawerEnabled: boolean;
  // اقتراح 13: الإشعارات
  whatsappEnabled: boolean; smsEnabled: boolean; autoReminders: boolean;
  // اقتراح 4: النسخ الاحتياطي التلقائي
  autoBackupEnabled: boolean;
  // الخط والمظهر: نوع الخط، السُمك، تباعد الحروف، خلفية البطاقات، حجم البطاقات والبانر
  fontFamily: string; fontWeight: number; textSpacing: number; cardBackground: string; cardSize: number; bannerSize: number;
  // ميزات الإدارة الجديدة (اختيارية، لها قيم افتراضية)
  salesGoalDaily?: number; salesGoalMonthly?: number; expenseBudgets?: Record<string, number>; lockMinutes?: number; lateFeePercent?: number; terminalKey?: string; terminalKeySet?: boolean;
  earlyDiscountPercent?: number; vipThreshold?: number; customerInactiveDays?: number; returnDays?: number; loyaltyEarnPer100?: number; loyaltyPointValue?: number; invoiceTerms?: string; publicBaseUrl?: string;
  trainingMode?: boolean; statementDay?: number; lastStatementMonth?: string;
}
export interface AppData { historyFrom?: string; lastInvoiceNumber?: number; products: Product[]; parties: Party[]; invoices: Invoice[]; invoiceItems: InvoiceItem[]; ledger: LedgerEntry[]; installments: Installment[]; cashEntries: CashEntry[]; users: User[]; shifts: Shift[]; settings: Settings; currentUser: User; productUnits: ProductUnit[]; batches: Batch[]; purchaseOrders: PurchaseOrder[]; purchaseOrderItems: PurchaseOrderItem[]; quotations: Quotation[]; quotationItems: QuotationItem[]; reservations: Reservation[]; notifications: NotificationRow[]; backupRuns: BackupRun[] }
export const themeIds = ["light", "sand", "dark", "blue", "cyan", "gray", "emerald", "violet"] as const;
export const defaultSettings: Settings = {
  storeName: "متجر الخير", phone: "01222355769", address: "القاهرة، جمهورية مصر العربية", taxNumber: "", crNumber: "", logo: "", theme: "light", primary: "#0f766e", hover: "#115e59", pressed: "#134e4a", textColor: "#233443", fontScale: 1,
  loginEnabled: false, sound: true, receiptTemplate: "thermal", menuBackground: "#ffffff", menuText: "#334155", menuOpacity: 100, hiddenModules: [], moduleOrder: [], displayPromos: "",
  screenAnimation: "fade", menuAnimation: "slide", cardAnimation: "lift", boxWidth: 100, boxHeight: 82, boxAlignment: "center",
  moneyBoxes: [{ background: "#1e3a8a", color: "#ffffff" }, { background: "#fef08a", color: "#166534" }, { background: "#dcfce7", color: "#15803d" }, { background: "#e0f2fe", color: "#0369a1" }, { background: "#ede9fe", color: "#5b21b6" }],
  showStats: true, showChart: true, showTransactions: true, showStock: true, license: "", licensePlan: "",
  printAgentUrl: "http://127.0.0.1:9100", cashDrawerEnabled: false,
  fontFamily: "cairo", fontWeight: 400, textSpacing: 0, cardBackground: "dark", cardSize: 100, bannerSize: 100,
  whatsappEnabled: false, smsEnabled: false, autoReminders: false,
  autoBackupEnabled: false,
  salesGoalDaily: 0, salesGoalMonthly: 0, expenseBudgets: {}, lockMinutes: 0, lateFeePercent: 0, earlyDiscountPercent: 0, vipThreshold: 10000, customerInactiveDays: 90, returnDays: 14, terminalKey: "", loyaltyEarnPer100: 0, loyaltyPointValue: 1, invoiceTerms: "", publicBaseUrl: "", trainingMode: false, statementDay: 0, lastStatementMonth: "",
};
// إعدادات تقنية (الطابعة والنقاط والإشعارات والنسخ): لا يغيّرها إلا الدعم الفني بكود موقّع
export const SUPPORT_SETTING_KEYS = ["printAgentUrl", "publicBaseUrl", "cashDrawerEnabled", "whatsappEnabled", "smsEnabled", "autoBackupEnabled"] as const;
export const invoiceLabels: Record<string, string> = { sale: "فاتورة بيع", purchase: "فاتورة مشتريات", "sale-return": "مرتجع مبيعات", "purchase-return": "مرتجع مشتريات" };
export const formatMoney = (value: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value || 0);
export const formatNumber = (value: number) => new Intl.NumberFormat("en-US").format(value || 0);
export const dateLabel = (value: string) => new Date(value).toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" });
export const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
