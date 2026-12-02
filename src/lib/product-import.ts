// اقتراح 28: استيراد الأصناف من CSV أو Excel — تحليل وتحقق خالص مع معاينة قبل الحفظ
export const MAX_IMPORT_ROWS = 2000;

export const IMPORT_FIELDS = ["sku", "name", "category", "unit", "cost", "price", "wholesalePrice", "stock", "minStock", "warehouse"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

const ALIASES: Record<ImportField, string[]> = {
  sku: ["sku", "الكود", "كود", "الباركود", "barcode", "code"],
  name: ["name", "اسم الصنف", "الاسم", "الصنف"],
  category: ["category", "التصنيف", "الفئة"],
  unit: ["unit", "الوحدة"],
  cost: ["cost", "التكلفة", "سعر الشراء"],
  price: ["price", "سعر البيع", "السعر"],
  wholesalePrice: ["wholesaleprice", "سعر الجملة", "جملة"],
  stock: ["stock", "المخزون", "الكمية", "الرصيد"],
  minStock: ["minstock", "حد الطلب", "حد التنبيه"],
  warehouse: ["warehouse", "المخزن"],
};
export const REQUIRED_IMPORT_FIELDS: ImportField[] = ["sku", "name", "price"];

const normalizeHeader = (value: string) => value.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[\s_-]+/g, "");

/** يحلل CSV مع الاقتباس، ويكشف الفاصلة أو الفاصلة المنقوطة (شائعة في Excel العربي). */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/)[0] || "";
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ""));
}

/** يحوّل الصفوف إلى كائنات حسب رؤوس الأعمدة، ويعيد الحقول الإلزامية الناقصة. */
export function mapRows(table: string[][]): { rows: { line: number; values: Partial<Record<ImportField, string>> }[]; missing: ImportField[] } {
  if (table.length < 2) return { rows: [], missing: REQUIRED_IMPORT_FIELDS };
  const headers = table[0].map(h => normalizeHeader(String(h)));
  const columnOf = new Map<ImportField, number>();
  for (const field of IMPORT_FIELDS) {
    const index = headers.findIndex(h => ALIASES[field].map(normalizeHeader).includes(h));
    if (index >= 0) columnOf.set(field, index);
  }
  const missing = REQUIRED_IMPORT_FIELDS.filter(f => !columnOf.has(f));
  const rows = table.slice(1).map((cells, i) => {
    const values: Partial<Record<ImportField, string>> = {};
    for (const [field, index] of columnOf) values[field] = String(cells[index] ?? "").trim();
    return { line: i + 2, values };
  });
  return { rows, missing };
}

/** أرقام عربية-هندية وفاصلة عشرية عربية ↔ أرقام لاتينية. */
export function toLatinNumber(value: string): string {
  return value.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/٫/g, ".").replace(/٬/g, "").replace(/,/g, ".").trim();
}

export interface ProductImportRow {
  line: number; sku: string; name: string; category: string; unit: string;
  cost: number; price: number; wholesalePrice: number; stock: number | null; minStock: number; warehouse: string;
}
export interface ImportError { line: number; message: string }
export interface ImportReport { rows: ProductImportRow[]; errors: ImportError[]; creates: number; updates: number }

function parseNumber(raw: string | undefined, fallback: number | null, min: number, label: string, line: number, errors: ImportError[]): number | null {
  if (raw === undefined || raw === "") return fallback;
  const cleaned = toLatinNumber(raw);
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < min) { errors.push({ line, message: `${label}: قيمة غير صالحة (${raw})` }); return fallback; }
  return value;
}

/** يتحقق من كل صف ويكتشف التكرار داخل الملف، ويحدد الإنشاء مقابل التحديث. */
export function validateImportRows(rows: { line: number; values: Partial<Record<ImportField, string>> }[], existingSkus: Set<string>): ImportReport {
  const errors: ImportError[] = [];
  const out: ProductImportRow[] = [];
  const seen = new Set<string>();
  let creates = 0; let updates = 0;
  if (rows.length > MAX_IMPORT_ROWS) errors.push({ line: 0, message: `الحد الأقصى ${MAX_IMPORT_ROWS} صفاً في الملف الواحد` });
  for (const { line, values } of rows.slice(0, MAX_IMPORT_ROWS)) {
    const before = errors.length;
    const sku = (values.sku || "").slice(0, 40);
    const name = (values.name || "").slice(0, 120);
    if (!sku) errors.push({ line, message: "الكود مطلوب" });
    if (!name) errors.push({ line, message: "اسم الصنف مطلوب" });
    if (sku && seen.has(sku)) errors.push({ line, message: `الكود ${sku} مكرر داخل الملف` });
    if (sku) seen.add(sku);
    const price = parseNumber(values.price, null, 0, "سعر البيع", line, errors);
    if (price === null) errors.push({ line, message: "سعر البيع مطلوب" });
    const cost = parseNumber(values.cost, 0, 0, "التكلفة", line, errors) ?? 0;
    const wholesalePrice = parseNumber(values.wholesalePrice, 0, 0, "سعر الجملة", line, errors) ?? 0;
    const stockRaw = parseNumber(values.stock, null, 0, "المخزون", line, errors);
    const minStock = parseNumber(values.minStock, 10, 0, "حد الطلب", line, errors) ?? 10;
    if (stockRaw !== null && !Number.isInteger(stockRaw)) errors.push({ line, message: "المخزون يجب أن يكون عددًا صحيحًا" });
    if (errors.length !== before) continue;
    if (existingSkus.has(sku)) updates++; else creates++;
    out.push({
      line, sku, name, category: (values.category || "عام").slice(0, 60), unit: (values.unit || "قطعة").slice(0, 30),
      cost, price: price as number, wholesalePrice, stock: stockRaw, minStock, warehouse: (values.warehouse || "المخزن الرئيسي").slice(0, 60),
    });
  }
  return { rows: out, errors, creates, updates };
}

/** قالب فارغ للتنزيل بالعناوين العربية. */
export const IMPORT_TEMPLATE_HEADERS = ["الكود", "اسم الصنف", "التصنيف", "الوحدة", "التكلفة", "سعر البيع", "سعر الجملة", "المخزون", "حد الطلب", "المخزن"];
