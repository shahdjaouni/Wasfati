import { canonicalName, cleanText, toWesternDigits } from '../core/text';
import { fridgeAgeDays, USE_SOON_AFTER_DAYS } from '../home/today';
import { CATEGORIES, CATEGORY_LABELS, type IngredientCategory, type PantryItem } from '../types';

/** Tabs on ثلاجتي. الكل shows every shelf that has something on it. */
export type FridgeTab = 'all' | IngredientCategory;

export interface ParsedPantryLine {
  name: string;
  amount?: string;
}

export interface FridgeGroup {
  category: IngredientCategory;
  label: string;
  items: PantryItem[];
}

/** Longest first so "ملعقة كبيرة" wins over "ملعقة". */
const UNITS = [
  'ملاعق كبيرة',
  'ملاعق صغيرة',
  'ملعقة كبيرة',
  'ملعقة صغيرة',
  'كيلو غرام',
  'كيلوغرام',
  'ملليلتر',
  'غرامات',
  'جرامات',
  'قنينات',
  'زجاجات',
  'كيلو',
  'غرام',
  'جرام',
  'لترات',
  'لتر',
  'ملل',
  'حبات',
  'حبة',
  'حبه',
  'أكواب',
  'كوب',
  'كاسات',
  'كاس',
  'ملاعق',
  'ملعقة',
  'ملعقه',
  'ربطات',
  'ربطة',
  'رؤوس',
  'رأس',
  'علب',
  'علبة',
  'علبه',
  'أكياس',
  'كيس',
  'حزم',
  'حزمة',
  'قطع',
  'قطعة',
  'شرائح',
  'شريحة',
  'فصوص',
  'فص',
  'ضمات',
  'ضمة',
  'حفنات',
  'حفنة',
  'باكيت',
  'غم',
  'مل',
];

const NUMBER = String.raw`(?:\d+(?:[.,]\d+)?|نصف|نص)`;
const UNIT = `(?:${UNITS.map((unit) => unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`;

/**
 * "2 كيلو بندورة" → amount 2 كيلو, name بندورة.
 * A bare name stays a name. A number or a unit with no name is not an item.
 */
export function parsePantryLine(input: string): ParsedPantryLine | null {
  const text = cleanText(toWesternDigits(input));
  if (!text) return null;

  const measured = text.match(new RegExp(`^(${NUMBER})\\s+(${UNIT})(?:\\s+(.+))?$`));
  if (measured) {
    const name = cleanText(measured[3] ?? '');
    if (!name) return null;
    return { name, amount: `${measured[1]} ${measured[2]}` };
  }

  const unitFirst = text.match(new RegExp(`^(${UNIT})(?:\\s+(.+))?$`));
  if (unitFirst) {
    const name = cleanText(unitFirst[2] ?? '');
    if (!name) return null;
    return { name, amount: unitFirst[1] };
  }

  const counted = text.match(new RegExp(`^(${NUMBER})\\s+(.+)$`));
  if (counted) {
    const name = cleanText(counted[2]);
    if (!name) return null;
    return { name, amount: counted[1] };
  }

  if (new RegExp(`^${NUMBER}$`).test(text)) return null;
  return { name: text };
}

/** Familiar names land on the right shelf. Anything else uses the shelf the cook is looking at. */
const GUESSED: Record<string, IngredientCategory> = {
  بندورة: 'vegetables',
  بطاطا: 'vegetables',
  بصل: 'vegetables',
  جزر: 'vegetables',
  قرنبيط: 'vegetables',
  باذنجان: 'vegetables',
  خيار: 'vegetables',
  كوسا: 'vegetables',
  فلفل: 'vegetables',
  ملفوف: 'vegetables',
  خس: 'vegetables',
  ثوم: 'vegetables',
  ليمون: 'vegetables',
  نعناع: 'vegetables',
  بقدونس: 'vegetables',
  كزبرة: 'vegetables',
  سبانخ: 'vegetables',
  فجل: 'vegetables',
  فطر: 'vegetables',
  بامية: 'vegetables',
  رز: 'staples',
  برغل: 'staples',
  عدس: 'staples',
  حمص: 'staples',
  سكر: 'staples',
  طحين: 'staples',
  سميد: 'staples',
  مكرونة: 'staples',
  معكرونة: 'staples',
  خبز: 'staples',
  شعيرية: 'staples',
  فريكة: 'staples',
  بيض: 'staples',
  دجاج: 'staples',
  لحم: 'staples',
  تمر: 'staples',
  جبنة: 'staples',
  لبنة: 'staples',
  كمون: 'spices',
  قرفه: 'spices',
  'بهارات مشكله': 'spices',
  'فلفل اسود': 'spices',
  ملح: 'spices',
  كركم: 'spices',
  هيل: 'spices',
  زنجبيل: 'spices',
  بابريكا: 'spices',
  سماق: 'spices',
  'زيت زيتون': 'liquids',
  زيت: 'liquids',
  حليب: 'liquids',
  ماء: 'liquids',
  خل: 'liquids',
  دبس: 'liquids',
  طحينة: 'liquids',
  لبن: 'liquids',
};

export function categoryForName(name: string, fallback: IngredientCategory): IngredientCategory {
  return GUESSED[canonicalName(name)] ?? fallback;
}

export function useSoonNote(addedAt: string | undefined, today: Date = new Date()): string | null {
  const days = fridgeAgeDays(addedAt, today);
  if (days == null || days < USE_SOON_AFTER_DAYS) return null;
  return `استعمليه قريباً · ${days} أيام`;
}

function sortSoonFirst(items: readonly PantryItem[], today: Date): PantryItem[] {
  return items
    .map((item, index) => ({ item, index, days: fridgeAgeDays(item.addedAt, today) }))
    .sort((a, b) => {
      const aSoon = a.days != null && a.days >= USE_SOON_AFTER_DAYS;
      const bSoon = b.days != null && b.days >= USE_SOON_AFTER_DAYS;
      if (aSoon !== bSoon) return aSoon ? -1 : 1;
      if (aSoon && bSoon && a.days !== b.days) return (b.days ?? 0) - (a.days ?? 0);
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

/** Grouped shelves. An empty shelf stays visible only when that tab is selected. */
export function fridgeGroups(pantry: readonly PantryItem[], tab: FridgeTab, today: Date = new Date()): FridgeGroup[] {
  const categories = tab === 'all' ? [...CATEGORIES] : [tab];
  return categories
    .map((category) => {
      const items = sortSoonFirst(
        pantry.filter((item) => item.category === category),
        today,
      );
      return {
        category,
        label: `${CATEGORY_LABELS[category]} · ${items.length}`,
        items,
      };
    })
    .filter((group) => tab !== 'all' || group.items.length > 0);
}
