import type { IngredientCategory, PantryItem, Recipe } from '../types';
import { canonicalName, cleanText, namesMatch, toWesternDigits } from '../core/text';

/**
 * Medium Levantine pieces in one kilogram.
 * Keys are canonical names. بطاطا is the cook's example: 1 كيلو = 4 حبات وسط.
 * ثوم is a head (راس), still shown as حبات. بيض is a whole egg, about 16 in a kilo.
 */
export const PIECES_PER_KILO: Record<string, number> = {
  بطاطا: 4,
  بندورة: 6,
  بصل: 5,
  خيار: 5,
  باذنجان: 4,
  كوسا: 5,
  جزر: 8,
  فلفل: 6,
  'فلفل حار': 20,
  ليمون: 8,
  تفاح: 6,
  بيض: 16,
  ثوم: 15,
  برتقال: 5,
  موز: 6,
  مانجا: 3,
  فجل: 8,
  خس: 2,
  ملفوف: 1,
  قرنبيط: 1,
};

/** Staples, spices, and liquids that stay in their own unit even when a token looks like produce. */
const NON_PIECE = new Set([
  'رز',
  'برغل',
  'عدس',
  'حمص',
  'سكر',
  'طحين',
  'سميد',
  'مكرونه',
  'معكرونه',
  'خبز',
  'شعيريه',
  'فريكه',
  'دجاج',
  'لحم',
  'تمر',
  'جبنه',
  'لبنه',
  'كمون',
  'قرفه',
  'بهارات مشكله',
  'فلفل اسود',
  'ملح',
  'كركم',
  'هيل',
  'زنجبيل',
  'بابريكا',
  'سماق',
  'زيت زيتون',
  'زيت',
  'حليب',
  'ماء',
  'خل',
  'دبس',
  'طحينه',
  'لبن',
]);

const NUMBER = String.raw`(?:\d+(?:[.,]\d+)?|نصف|نص|ربع)`;

export interface SettledQuantity {
  amount?: string;
  pieces?: number;
}

export interface CookLine {
  key: string;
  name: string;
  category: IngredientCategory;
  pantryId?: string;
  kind: 'pieces' | 'grams' | 'note';
  before: number;
  /** How many pieces, or grams, to take off. The cook can change this before confirming. */
  deduct: number;
  missing: boolean;
  note?: string;
  shoppingAmount?: string;
  /** This pile hit zero while the same food is still on another row. */
  covered?: boolean;
  /** Set when another line already asks to buy this ingredient. */
  offerShopping?: boolean;
}

export interface PantryWrite {
  id: string;
  amount?: string;
  pieces?: number;
  clearPieces?: boolean;
}

export interface CookCommit {
  writes: PantryWrite[];
  shopping: { name: string; category: IngredientCategory; amount?: string }[];
}

type Measure =
  | { kind: 'pieces'; count: number }
  | { kind: 'grams'; grams: number }
  | { kind: 'count'; count: number }
  | { kind: 'text'; text: string };

function numberValue(token: string | undefined, fallback: number): number {
  if (!token) return fallback;
  if (token === 'نصف' || token === 'نص') return 0.5;
  if (token === 'ربع') return 0.25;
  const value = Number(token.replace(',', '.'));
  return Number.isFinite(value) ? value : fallback;
}

/** A positive rate, or nothing. Junk and zero do not become a conversion. */
export function sanitizeRate(value: unknown): number | undefined {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(number) || number <= 0 || number > 500) return undefined;
  return Math.round(number * 10) / 10;
}

export function piecesLabel(count: number): string {
  const n = Math.max(0, Math.round(count));
  if (n === 0) return '0 حبات';
  if (n === 1) return 'حبة';
  if (n === 2) return 'حبتان';
  return `${n} حبات`;
}

export function formatGrams(grams: number): string {
  if (grams <= 0) return '0 غرام';
  if (grams >= 1000) {
    const kilos = Math.round((grams / 1000) * 10) / 10;
    const text = Number.isInteger(kilos) ? String(kilos) : String(kilos);
    return `${text} كيلو`;
  }
  return `${Math.round(grams)} غرام`;
}

function wholePieces(value: number): number | undefined {
  if (!(value > 0)) return undefined;
  const rounded = Math.round(value);
  if (rounded < 1) return undefined;
  return rounded;
}

export function parseMeasure(amount: string | undefined): Measure | null {
  const text = cleanText(toWesternDigits(amount ?? ''));
  if (!text) return null;
  if (/^(حبتان|حبتين)(?:\s+.+)?$/.test(text)) return { kind: 'pieces', count: 2 };
  const pieces = text.match(new RegExp(`^(?:(${NUMBER})\\s+)?(حبات|حبة|حبه|رؤوس|رأس|راس|بيضة|بيضات)(?:\\s+.+)?$`));
  if (pieces) return { kind: 'pieces', count: numberValue(pieces[1], 1) };
  const grams = text.match(new RegExp(`^(?:(${NUMBER})\\s+)?(غرامات|جرامات|غرام|جرام|غم)$`));
  if (grams) return { kind: 'grams', grams: numberValue(grams[1], 1) };
  const kilos = text.match(new RegExp(`^(?:(${NUMBER})\\s+)?(كيلو غرام|كيلوغرام|كيلو)$`));
  if (kilos) return { kind: 'grams', grams: numberValue(kilos[1], 1) * 1000 };
  const bare = text.match(new RegExp(`^(${NUMBER})$`));
  if (bare) return { kind: 'count', count: numberValue(bare[1], 0) };
  return { kind: 'text', text };
}

function isNonPieceName(name: string): boolean {
  const full = canonicalName(name);
  if (!full) return false;
  if (NON_PIECE.has(full)) return true;
  return full.split(' ').some((token) => NON_PIECE.has(canonicalName(token)));
}

/** Built-in rate for a produce name. Spices and liquids never get one. An override wins. */
export function defaultPiecesPerKilo(
  name: string,
  category?: IngredientCategory,
  override?: number,
): number | undefined {
  const custom = sanitizeRate(override);
  if (custom) return custom;
  if (category === 'spices' || category === 'liquids') return undefined;
  if (isNonPieceName(name)) return undefined;
  const full = canonicalName(name);
  if (PIECES_PER_KILO[full] != null) return PIECES_PER_KILO[full];
  for (const token of full.split(' ')) {
    const key = canonicalName(token);
    if (PIECES_PER_KILO[key] != null) return PIECES_PER_KILO[key];
  }
  return undefined;
}

/**
 * Turn a typed quantity into pieces when the food has a sensible piece.
 * 2 كيلو بطاطا → 8 حبات. 2 كيلو رز stays 2 كيلو. Already-piece text stays a count.
 * A fraction that rounds to zero stays in its own unit, so 100 غرام is not invented into a potato.
 */
export function settleQuantity(
  name: string,
  amount: string | undefined,
  options?: { category?: IngredientCategory; piecesPerKilo?: number },
): SettledQuantity {
  const cleaned = amount ? cleanText(toWesternDigits(amount)) : '';
  if (!cleaned) return {};
  const measure = parseMeasure(cleaned);
  const blocked = options?.category === 'spices' || options?.category === 'liquids' || isNonPieceName(name);
  const rate = defaultPiecesPerKilo(name, options?.category, options?.piecesPerKilo);

  if (!measure || measure.kind === 'text') return { amount: cleaned };
  if (measure.kind === 'pieces') {
    if (blocked) return { amount: cleaned };
    if (measure.count === 0) return { amount: piecesLabel(0), pieces: 0 };
    const pieces = wholePieces(measure.count);
    if (pieces == null) return { amount: cleaned };
    return { amount: piecesLabel(pieces), pieces };
  }
  if (measure.kind === 'grams') {
    if (!rate) return { amount: cleaned };
    const pieces = wholePieces((measure.grams / 1000) * rate);
    if (pieces == null) return { amount: cleaned };
    return { amount: piecesLabel(pieces), pieces };
  }
  if (!rate || blocked) return { amount: cleaned };
  const pieces = wholePieces(measure.count);
  if (pieces == null) return { amount: cleaned };
  return { amount: piecesLabel(pieces), pieces };
}

export function scalePieces(count: number, baseServings: number | undefined, targetServings: number | undefined): number {
  if (!baseServings || !targetServings || baseServings === targetServings || count <= 0) return count;
  return Math.max(1, Math.round((count * targetServings) / baseServings));
}

function scaleGrams(grams: number, baseServings: number | undefined, targetServings: number | undefined): number {
  if (!baseServings || !targetServings || baseServings === targetServings || grams <= 0) return grams;
  return Math.max(1, Math.round((grams * targetServings) / baseServings));
}

function pieceStock(item: PantryItem): number | undefined {
  if (typeof item.pieces === 'number' && item.pieces >= 0) return Math.round(item.pieces);
  const settled = settleQuantity(item.name, item.amount, {
    category: item.category,
    piecesPerKilo: item.piecesPerKilo,
  });
  return settled.pieces;
}

export function wantsShopping(line: CookLine): boolean {
  if (line.offerShopping === false) return false;
  const status = describeCookLine(line).status;
  return status === 'missing' || status === 'out' || status === 'low';
}

export function describeCookLine(line: CookLine): {
  status: 'missing' | 'same' | 'out' | 'low' | 'ok';
  before: string;
  after: string;
  hint: string;
} {
  if (line.missing) {
    return { status: 'missing', before: 'مو بالثلاجة', after: '', hint: 'أضيفيها للمشتريات' };
  }
  if (line.kind === 'note') {
    return { status: 'same', before: line.note ?? 'بتضل كما هي', after: '', hint: '' };
  }
  const deduct = Math.max(0, Math.round(line.deduct));
  const after = Math.max(0, line.before - deduct);
  const before = line.kind === 'pieces' ? piecesLabel(line.before) : formatGrams(line.before);
  const afterText = line.kind === 'pieces' ? piecesLabel(after) : formatGrams(after);
  if (line.covered) return { status: 'ok', before, after: afterText, hint: '' };
  if (after <= 0) return { status: 'out', before, after: afterText, hint: 'خلصت' };
  const low = deduct > 0 && (after <= 1 || after < deduct);
  if (low) return { status: 'low', before, after: afterText, hint: 'قربت تخلص' };
  return { status: 'ok', before, after: afterText, hint: '' };
}

/** What طبختها will take off the shelf, scaled to the number of people she is cooking for. */
export function planCooking(recipe: Recipe, pantry: readonly PantryItem[], people?: number): CookLine[] {
  const target = people && people > 0 ? people : recipe.servings;
  const piecesLeft = new Map<string, number>();
  const gramsLeft = new Map<string, number>();
  for (const item of pantry) {
    const pieces = pieceStock(item);
    if (pieces != null) {
      piecesLeft.set(item.id, pieces);
      continue;
    }
    const measure = parseMeasure(item.amount);
    if (measure?.kind === 'grams') gramsLeft.set(item.id, measure.grams);
  }

  return recipe.ingredients.flatMap((ingredient, index): CookLine[] => {
    const key = `${index}:${ingredient.name}`;
    const match = pantry.find((item) => namesMatch(item.name, ingredient.name));
    const settled = settleQuantity(ingredient.name, ingredient.amount, {
      category: ingredient.category,
      piecesPerKilo: match?.piecesPerKilo,
    });
    const base: CookLine = {
      key,
      name: ingredient.name,
      category: ingredient.category,
      before: 0,
      deduct: 0,
      missing: false,
      kind: 'note',
    };

    if (settled.pieces != null && settled.pieces > 0) {
      const needed = scalePieces(settled.pieces, recipe.servings, target);
      const shoppingAmount = piecesLabel(needed);
      const rows = pantry.filter((item) => namesMatch(item.name, ingredient.name) && piecesLeft.has(item.id));
      if (!match) return [{ ...base, missing: true, kind: 'pieces', deduct: needed, shoppingAmount }];
      if (rows.length === 0) return [{ ...base, pantryId: match.id, note: 'موجودة وما إلها عدد حبات' }];
      let remaining = needed;
      const taken: CookLine[] = [];
      for (const row of rows) {
        if (remaining <= 0) break;
        const before = piecesLeft.get(row.id) ?? 0;
        const deduct = Math.min(before, remaining);
        if (deduct <= 0) continue;
        piecesLeft.set(row.id, before - deduct);
        remaining -= deduct;
        taken.push({
          ...base,
          key: `${key}:${row.id}`,
          kind: 'pieces',
          pantryId: row.id,
          before,
          deduct,
          shoppingAmount,
          offerShopping: false,
        });
      }
      if (remaining > 0) {
        taken.push({
          ...base,
          key: `${key}:short`,
          missing: true,
          kind: 'pieces',
          deduct: remaining,
          shoppingAmount: piecesLabel(remaining),
        });
      }
      const left = rows.reduce((sum, row) => sum + (piecesLeft.get(row.id) ?? 0), 0);
      const scarce = left <= 1 || (needed > 0 && left < needed);
      const finished = taken.map((line, index) => {
        const rowAfter = line.missing ? left : Math.max(0, line.before - line.deduct);
        const last = index === taken.length - 1;
        return {
          ...line,
          covered: !line.missing && rowAfter <= 0 && left > 0 ? true : undefined,
          offerShopping: line.missing || (last && scarce) ? undefined : false,
        };
      });
      if (finished.length === 1 && finished[0] && !finished[0].missing) return [{ ...finished[0], key }];
      return finished;
    }

    const measure = parseMeasure(ingredient.amount);
    if (measure?.kind === 'grams' && match && gramsLeft.has(match.id)) {
      const needed = scaleGrams(measure.grams, recipe.servings, target);
      const before = gramsLeft.get(match.id) ?? 0;
      gramsLeft.set(match.id, Math.max(0, before - needed));
      return [
        {
          ...base,
          kind: 'grams',
          pantryId: match.id,
          before,
          deduct: needed,
          shoppingAmount: formatGrams(needed),
        },
      ];
    }

    if (!match) {
      return [
        {
          ...base,
          missing: true,
          shoppingAmount: ingredient.amount ? cleanText(ingredient.amount) : undefined,
        },
      ];
    }
    return [{ ...base, pantryId: match.id, note: 'بتضل كما هي' }];
  });
}

export function commitCooking(lines: readonly CookLine[], shopKeys: readonly string[]): CookCommit {
  const wanted = new Set(shopKeys);
  const writes: PantryWrite[] = [];
  const shopping: CookCommit['shopping'] = [];
  for (const line of lines) {
    if (line.pantryId && line.kind !== 'note' && line.deduct > 0) {
      const after = Math.max(0, Math.round(line.before) - Math.round(line.deduct));
      if (line.kind === 'pieces') {
        writes.push({ id: line.pantryId, pieces: after, amount: piecesLabel(after) });
      } else {
        writes.push({ id: line.pantryId, clearPieces: true, amount: formatGrams(after) });
      }
    }
    if (!wanted.has(line.key)) continue;
    const amount =
      line.kind === 'pieces' && line.deduct > 0 ? piecesLabel(Math.round(line.deduct)) : line.shoppingAmount;
    shopping.push({ name: line.name, category: line.category, amount });
  }
  return { writes, shopping };
}
