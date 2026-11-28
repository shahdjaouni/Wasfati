import { describe, expect, it } from 'vitest';
import type { PantryItem } from '../types';
import { categoryForName, fridgeGroups, parsePantryLine, useSoonNote } from './pantry';

const today = new Date(2026, 10, 15);

function item(partial: Partial<PantryItem> & Pick<PantryItem, 'id' | 'name' | 'category'>): PantryItem {
  return partial;
}

describe('pantry quick-add', () => {
  it('splits quantity, unit, and name', () => {
    expect(parsePantryLine('2 كيلو بندورة')).toEqual({ name: 'بندورة', amount: '2 كيلو' });
    expect(parsePantryLine('  نص كيلو جزر ')).toEqual({ name: 'جزر', amount: 'نص كيلو' });
    expect(parsePantryLine('كيلو أرز')).toEqual({ name: 'أرز', amount: 'كيلو' });
    expect(parsePantryLine('٣ حبات بصل')).toEqual({ name: 'بصل', amount: '3 حبات' });
    expect(parsePantryLine('2.5 لتر حليب')).toEqual({ name: 'حليب', amount: '2.5 لتر' });
    expect(parsePantryLine('بندورة')).toEqual({ name: 'بندورة' });
  });

  it('refuses a quantity that has no name', () => {
    expect(parsePantryLine('')).toBeNull();
    expect(parsePantryLine('   ')).toBeNull();
    expect(parsePantryLine('2 كيلو')).toBeNull();
    expect(parsePantryLine('كيلو')).toBeNull();
    expect(parsePantryLine('2')).toBeNull();
  });

  it('keeps a known name on its shelf and falls back otherwise', () => {
    expect(categoryForName('طماطم', 'staples')).toBe('vegetables');
    expect(categoryForName('حليب', 'vegetables')).toBe('liquids');
    expect(categoryForName('كمون', 'vegetables')).toBe('spices');
    expect(categoryForName('شيء غريب', 'staples')).toBe('staples');
  });
});

describe('fridge shelves', () => {
  const pantry: PantryItem[] = [
    item({ id: 'old', name: 'قرنبيط', category: 'vegetables', amount: 'رأس', addedAt: '2026-11-10T00:00:00.000Z' }),
    item({ id: 'new', name: 'بطاطا', category: 'vegetables', amount: '2 حبة', addedAt: '2026-11-15T00:00:00.000Z' }),
    item({ id: 'rice', name: 'أرز', category: 'staples', amount: '2 كيلو', addedAt: '2026-11-15T00:00:00.000Z' }),
    item({ id: 'plain', name: 'جزر', category: 'vegetables', amount: 'نص كيلو' }),
  ];

  it('marks only dated items that have waited five days', () => {
    const ago = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - days, 12).toISOString();
    expect(useSoonNote(ago(5), today)).toBe('استعمليه قريباً · 5 أيام');
    expect(useSoonNote(ago(11), today)).toBe('استعمليه قريباً · 11 أيام');
    expect(useSoonNote(ago(2), today)).toBeNull();
    expect(useSoonNote(ago(1), today)).toBeNull();
    expect(useSoonNote(ago(0), today)).toBeNull();
    expect(useSoonNote(undefined, today)).toBeNull();
    expect(useSoonNote('not-a-date', today)).toBeNull();
  });

  it('groups by shelf, hides empty shelves on الكل, and puts the older item first', () => {
    const all = fridgeGroups(pantry, 'all', today);
    expect(all.map((group) => group.label)).toEqual(['خضار · 3', 'مونة · 1']);
    expect(all[0]?.items.map((entry) => entry.id)).toEqual(['old', 'new', 'plain']);

    const spices = fridgeGroups(pantry, 'spices', today);
    expect(spices).toEqual([{ category: 'spices', label: 'بهارات · 0', items: [] }]);
  });
});
