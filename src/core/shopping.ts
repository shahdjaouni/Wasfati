import { WEEKDAYS, dayKey } from '../home/today';
import type { Ingredient, IngredientCategory, ShoppingItem } from '../types';
import { createId } from '../types';
import { canonicalName, cleanText } from './text';

export type ShoppingLine = Ingredient & { reason?: string };

export const SHOPPING_CHIPS: Record<IngredientCategory, { label: string; background: string; color: string }> = {
  vegetables: { label: 'خضار', background: '#E6EDE2', color: '#1F3F27' },
  staples: { label: 'مونة', background: '#F3E7CF', color: '#5A3F12' },
  liquids: { label: 'سوائل', background: '#E2ECF3', color: '#1E3A52' },
  spices: { label: 'بهارات', background: '#FBE7C2', color: '#5C3D0A' },
};

export const MANUAL_REASON = 'أضفتيه إنتِ';

/** Reason stored when a planned meal needs the ingredient. */
export function mealReason(recipeName: string, dateKeyValue: string, today?: Date): string {
  const name = cleanText(recipeName);
  if (!today) return `ل${name}`;
  if (dateKeyValue === dayKey(today)) return `ل${name} اليوم`;
  const [year, month, day] = dateKeyValue.split('-').map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (date.getTime() > start.getTime()) return `ل${name} ${WEEKDAYS[date.getDay()]} الجاي`;
  return `ل${name}`;
}

export function remainingLabel(count: number): string {
  const tail = ' · لخطة هالأسبوع';
  if (count <= 0) return `ما في أصناف باقية${tail}`;
  if (count === 1) return `صنف واحد باقي${tail}`;
  if (count === 2) return `صنفين باقيين${tail}`;
  return `${count} أصناف باقية${tail}`;
}

export function mergeIntoShopping(
  shopping: ShoppingItem[],
  incoming: ShoppingLine[],
  now: string,
  ids: () => string = createId,
): { items: ShoppingItem[]; added: number } {
  const seen = new Set(shopping.map((item) => canonicalName(item.name)));
  const items = [...shopping];
  let added = 0;

  for (const ingredient of incoming) {
    const name = cleanText(ingredient.name);
    const key = canonicalName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: ids(),
      name,
      category: ingredient.category,
      amount: ingredient.amount ? cleanText(ingredient.amount) : undefined,
      checked: false,
      createdAt: now,
      reason: cleanText(ingredient.reason ?? '') || undefined,
    });
    added += 1;
  }

  return { items, added };
}

export function buildShoppingMessage(items: ShoppingItem[]): string | null {
  const pending = items.filter((item) => !item.checked);
  if (pending.length === 0) return null;

  const lines = pending.map((item) => (item.amount ? `• ${item.name} — ${item.amount}` : `• ${item.name}`));
  return ['مرحبا، بدي لو سمحت:', ...lines, 'شكراً!'].join('\n');
}
