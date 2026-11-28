import { canonicalName, cleanText, coerceCategory, namesMatch, toWesternDigits } from '../core/text';
import { settleQuantity } from '../fridge/pieces';
import type { IngredientCategory, PantryItem, ShoppingItem } from '../types';

export interface ParsedReceiptItem {
  name: string;
  /** The quantity as written, before the piece conversion. */
  amount: string;
  category: IngredientCategory;
  /** The line looks abbreviated or unfinished, so she should check it. */
  unsure: boolean;
  /** The original line, kept for the «مكتوب …» question. */
  raw: string;
}

const NON_FOOD = [
  'كيس',
  'اكياس',
  'نايلون',
  'منظف',
  'منظفات',
  'صابون',
  'شامبو',
  'معطر',
  'كلور',
  'جلي',
  'محارم',
  'مناديل',
  'بطاري',
  'كبريت',
  'فحم',
  'مبيد',
  'معجون',
  'اسفنج',
  'إسفنج',
  'فويل',
  'سلوفان',
  'اكياس زباله',
];

const SKIP_LINE = ['المجموع', 'الاجمالي', 'الضريبه', 'ضريبة', 'خصم', 'فاتوره', 'فاتورة', 'شكرا', 'نقد', 'باقي', 'visa', 'cash'];

const VEGETABLES = ['بندورة', 'طماطم', 'خيار', 'بطاطا', 'بصل', 'جزر', 'خس', 'فلفل', 'باذنجان', 'كوسا', 'قرنبيط', 'ملفوف', 'ثوم', 'ليمون', 'نعناع', 'بقدونس', 'سبانخ', 'ملوخية', 'فجل', 'جرجير'];
const LIQUIDS = ['لبن', 'حليب', 'زيت', 'ماء', 'مي', 'خل', 'عصير', 'مرقة'];
const SPICES = ['ملح', 'كمون', 'قرفة', 'هيل', 'كركم', 'فلفل اسود', 'بهار', 'زعتر', 'سماق', 'كزبرة'];

const QTY =
  /(\d+(?:[.,]\d+)?\s*(?:كيلو\s*غرام|كيلوغرام|كيلو|كغ|كجم|غرام|غم|غ|لتر|ليتر|مل|حبات|حبة|علبة|علبه|علب|كوب|اكواب|أكواب)?|ربع\s*كيلو|نص\s*كيلو|نصف\s*كيلو|كيلو|علبتين|علبة|حبتين|حبتان)/;

export function parseReceiptText(text: string): { items: ParsedReceiptItem[]; ignoredNonFood: boolean } {
  const items: ParsedReceiptItem[] = [];
  let ignoredNonFood = false;
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const parsed = parseReceiptLine(line);
    if (parsed === 'skip') continue;
    if (parsed === 'other') {
      ignoredNonFood = true;
      continue;
    }
    const key = canonicalName(parsed.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push(parsed);
  }
  return { items, ignoredNonFood };
}

export function parseReceiptLine(line: string): ParsedReceiptItem | 'skip' | 'other' {
  const western = toWesternDigits(line).replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!western || western.length < 2) return 'skip';
  const folded = canonicalName(western);
  if (!folded) return 'skip';
  if (SKIP_LINE.some((word) => folded.includes(canonicalName(word)))) return 'skip';
  if (NON_FOOD.some((word) => folded.includes(canonicalName(word)))) return 'other';
  if (/^\d+([.,]\d+)?$/.test(western)) return 'skip';

  const amount = takeAmount(western);
  const name = cleanText(western.replace(amount.matched, ' ').replace(/[-–—:]+/g, ' '));
  if (!name || name.length < 2) return 'skip';
  if (NON_FOOD.some((word) => canonicalName(name).includes(canonicalName(word)))) return 'other';
  return {
    name,
    amount: amount.text,
    category: guessShelf(name),
    unsure: isUnsure(name, western),
    raw: cleanText(line),
  };
}

function takeAmount(line: string): { text: string; matched: string } {
  const match = line.match(QTY);
  if (!match || match.index == null) return { text: '', matched: '' };
  return { text: match[0].replace(/\s+/g, ' ').trim(), matched: match[0] };
}

export function guessShelf(name: string): IngredientCategory {
  const folded = canonicalName(name);
  if (VEGETABLES.some((word) => folded.includes(canonicalName(word)))) return 'vegetables';
  if (LIQUIDS.some((word) => namesMatch(name, word) || folded === canonicalName(word))) return 'liquids';
  if (SPICES.some((word) => namesMatch(name, word))) return 'spices';
  return coerceCategory('staples');
}

function isUnsure(name: string, raw: string): boolean {
  if (name.length <= 2) return true;
  if (/؟/.test(raw)) return true;
  const withoutNumbers = raw.replace(/\d+[.,]\d+/g, '');
  if (/[.]/.test(withoutNumbers)) return true;
  const tokens = canonicalName(name).split(' ');
  return tokens.some((token) => token.length === 1);
}

export function readCountLabel(count: number): string {
  if (count <= 0) return 'ما قرأنا أصناف';
  if (count === 1) return 'قرأنا صنف';
  if (count === 2) return 'قرأنا صنفين';
  return `قرأنا ${count} أصناف`;
}

export function addCountLabel(count: number): string {
  if (count === 1) return 'أضيفي صنف للثلاجة';
  if (count === 2) return 'أضيفي صنفين للثلاجة';
  return `أضيفي ${count} أصناف للثلاجة`;
}

export function shoppingBanner(count: number): string | null {
  if (count <= 0) return null;
  if (count === 1) return 'واحد منهم كان بقائمة المشتريات، ومنشيله منها.';
  if (count === 2) return 'اثنين منهم كانوا بقائمة المشتريات، ومنشيلهم منها.';
  return `${count} منهم كانوا بقائمة المشتريات، ومنشيلهم منها.`;
}

export const NON_FOOD_NOTE = 'الأكياس والمنظفات تجاهلناهم لأنهم مش أكل.';

export function matchShopping(name: string, shopping: readonly ShoppingItem[]): ShoppingItem | undefined {
  return shopping.find((item) => !item.checked && namesMatch(item.name, name));
}

/** What the fridge row will show after the same piece rules as a typed item. */
export function fridgeAmount(name: string, amount: string, category: IngredientCategory, pantry: readonly PantryItem[]): string {
  const rate = pantry.find((item) => namesMatch(item.name, name))?.piecesPerKilo;
  return settleQuantity(name, amount, { category, piecesPerKilo: rate }).amount ?? amount;
}
