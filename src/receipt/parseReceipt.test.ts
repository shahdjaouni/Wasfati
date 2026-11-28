import { describe, expect, it } from 'vitest';
import { parseRecipesBackup, recipesBackup } from '../data/backupFormat';
import { sanitizeSettings } from '../data/settings';
import { weekStartingSaturday, weekWindow } from '../home/today';
import { selectedDates } from '../plan/plan';
import { rankRecipes } from '../core/suggest';
import type { Recipe } from '../types';
import { defaultSettings } from '../types';
import { addCountLabel, parseReceiptText, readCountLabel, shoppingBanner } from './parseReceipt';

const SAMPLE = `لبن كيلو
صنوبر 100 غ
دجاج 1.2 كيلو
حمص علبتين
بندورة كيلو
خيار نص كيلو
جبنة ع ربع كيلو
كيس نايلون
منظف أرضيات
المجموع 42.00
`;

describe('receipt lines', () => {
  it('keeps food, drops bags and cleaners, and flags a clipped name', () => {
    const parsed = parseReceiptText(SAMPLE);
    expect(parsed.ignoredNonFood).toBe(true);
    expect(parsed.items.map((item) => [item.name, item.amount, item.category, item.unsure])).toEqual([
      ['لبن', 'كيلو', 'liquids', false],
      ['صنوبر', '100 غ', 'staples', false],
      ['دجاج', '1.2 كيلو', 'staples', false],
      ['حمص', 'علبتين', 'staples', false],
      ['بندورة', 'كيلو', 'vegetables', false],
      ['خيار', 'نص كيلو', 'vegetables', false],
      ['جبنة ع', 'ربع كيلو', 'staples', true],
    ]);
    expect(readCountLabel(7)).toBe('قرأنا 7 أصناف');
    expect(addCountLabel(7)).toBe('أضيفي 7 أصناف للثلاجة');
    expect(shoppingBanner(4)).toBe('4 منهم كانوا بقائمة المشتريات، ومنشيلهم منها.');
  });
});

describe('taste and week start', () => {
  const chicken: Recipe = {
    id: 'c',
    name: 'دجاج مقلي',
    ingredients: [{ name: 'دجاج', category: 'staples' }],
    steps: ['يُقلى.'],
    photoUri: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const rice: Recipe = {
    id: 'r',
    name: 'أرز',
    ingredients: [{ name: 'رز', category: 'staples' }],
    steps: ['يُسلق.'],
    photoUri: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('hides meat and nuts, and sinks a fried or disliked dish', () => {
    const vegetarian = rankRecipes([chicken, rice], [], [], { vegetarian: true, light: false, allergens: [], dislikes: [], onHandOnly: false });
    expect(vegetarian.map((item) => item.id)).toEqual(['r']);
    const nuts = rankRecipes([rice], [], [], { vegetarian: false, light: false, allergens: ['nuts'], dislikes: [], onHandOnly: false });
    expect(nuts).toHaveLength(1);
    const pine = { ...rice, id: 'p', ingredients: [{ name: 'صنوبر', category: 'staples' as const }] };
    expect(rankRecipes([pine], [], [], { vegetarian: false, light: false, allergens: ['nuts'], dislikes: [], onHandOnly: false })).toEqual([]);
    const light = rankRecipes([chicken, rice], [], [], { vegetarian: false, light: true, allergens: [], dislikes: [], onHandOnly: false });
    expect(light[0]?.id).toBe('r');
    const disliked = rankRecipes([rice], [], [], { vegetarian: false, light: false, allergens: [], dislikes: ['أرز'], onHandOnly: false });
    expect(disliked[0]?.id).toBe('r');
  });

  it('keeps Saturday as the default week and hides welcome only for a new install', () => {
    const today = new Date(2026, 10, 28);
    expect(weekWindow(today, 0).map((day) => day.key)).toEqual(weekStartingSaturday(today).map((day) => day.key));
    expect(selectedDates(today, [1, 3, 6], 0)).toEqual(selectedDates(today, [1, 3, 6]));
    expect(sanitizeSettings({ weeklyGoal: 3 }).welcomeSeen).toBe(true);
    expect(sanitizeSettings(defaultSettings()).welcomeSeen).toBe(false);
    const backup = recipesBackup([rice]);
    expect(parseRecipesBackup(backup)?.map((item) => item.name)).toEqual(['أرز']);
    expect(parseRecipesBackup('{"kind":"other","recipes":[]}')).toBeNull();
  });
});
