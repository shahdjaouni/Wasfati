import { describe, expect, it } from 'vitest';
import { migratePantryItem, migrateRecipe } from '../data/migrate';
import type { PantryItem, Recipe } from '../types';
import {
  commitCooking,
  defaultPiecesPerKilo,
  describeCookLine,
  planCooking,
  piecesLabel,
  scalePieces,
  settleQuantity,
  wantsShopping,
} from './pieces';

function recipe(ingredients: Recipe['ingredients'], servings?: number): Recipe {
  return {
    id: 'r',
    name: 'زربيان',
    ingredients,
    steps: ['تُطهى.'],
    createdAt: 't',
    updatedAt: 't',
    servings,
  };
}

function pantry(partial: Partial<PantryItem> & Pick<PantryItem, 'id' | 'name'>): PantryItem {
  return { category: 'vegetables', ...partial };
}

describe('piece quantities', () => {
  it('turns a kilo of potatoes into medium pieces and leaves rice alone', () => {
    expect(settleQuantity('بطاطا', '2 كيلو', { category: 'vegetables' })).toEqual({ amount: '8 حبات', pieces: 8 });
    expect(settleQuantity('بطاطا', '1 كيلو')).toEqual({ amount: '4 حبات', pieces: 4 });
    expect(settleQuantity('بطاطا', 'نص كيلو')).toEqual({ amount: 'حبتان', pieces: 2 });
    expect(settleQuantity('أرز', '2 كيلو', { category: 'staples' })).toEqual({ amount: '2 كيلو' });
    expect(settleQuantity('زيت زيتون', '3 ملاعق', { category: 'staples' })).toEqual({ amount: '3 ملاعق' });
    expect(settleQuantity('حليب', 'كيلو', { category: 'liquids' })).toEqual({ amount: 'كيلو' });
    expect(settleQuantity('كمون', 'ملعقة صغيرة', { category: 'spices' })).toEqual({ amount: 'ملعقة صغيرة' });
    expect(settleQuantity('فلفل أسود', 'رشة', { category: 'spices' })).toEqual({ amount: 'رشة' });
  });

  it('keeps an explicit piece count and uses a custom rate for the next kilo', () => {
    expect(settleQuantity('بصل', '3 حبات')).toEqual({ amount: '3 حبات', pieces: 3 });
    expect(settleQuantity('بصل', 'حبتان')).toEqual({ amount: 'حبتان', pieces: 2 });
    expect(settleQuantity('بيض', '6', { category: 'staples' })).toEqual({ amount: '6 حبات', pieces: 6 });
    expect(settleQuantity('بيض', 'كيلو', { category: 'staples' })).toEqual({ amount: '16 حبات', pieces: 16 });
    expect(settleQuantity('بطاطا', '2 كيلو', { piecesPerKilo: 5 })).toEqual({ amount: '10 حبات', pieces: 10 });
    expect(settleQuantity('بطاطا', '8 حبات', { piecesPerKilo: 5 })).toEqual({ amount: '8 حبات', pieces: 8 });
    expect(settleQuantity('طماطم بلدية', '2 كيلو', { category: 'staples' })).toEqual({ amount: '12 حبات', pieces: 12 });
    expect(defaultPiecesPerKilo('ثوم')).toBe(15);
    expect(defaultPiecesPerKilo('فلفل أخضر')).toBe(6);
    expect(defaultPiecesPerKilo('فلفل أسود', 'spices')).toBeUndefined();
    expect(piecesLabel(1)).toBe('حبة');
  });

  it('scales a written piece count with the number of people', () => {
    expect(scalePieces(3, 4, 8)).toBe(6);
    expect(scalePieces(3, 4, 2)).toBe(2);
    expect(scalePieces(3, 4, 4)).toBe(3);
    expect(scalePieces(3, undefined, 8)).toBe(3);
  });
});

describe('cooking deduction', () => {
  const potatoes = pantry({ id: 'p', name: 'بطاطا', amount: '8 حبات', pieces: 8 });
  const rice = pantry({ id: 'rice', name: 'أرز', category: 'staples', amount: '2 كيلو' });
  const dish = recipe(
    [
      { name: 'بطاطا', category: 'vegetables', amount: '3 حبات' },
      { name: 'أرز', category: 'staples', amount: 'نصف كيلو' },
      { name: 'باذنجان', category: 'vegetables', amount: 'حبة' },
      { name: 'ملح', category: 'spices', amount: 'رشة' },
    ],
    4,
  );

  it('plans 8 حبات down to 5, leaves rice in kilos, and flags what is missing', () => {
    const lines = planCooking(dish, [potatoes, rice], 4);
    const potato = lines[0];
    const riceLine = lines[1];
    const eggplant = lines[2];
    const salt = lines[3];
    expect(potato && describeCookLine(potato)).toMatchObject({ status: 'ok', before: '8 حبات', after: '5 حبات' });
    expect(riceLine && describeCookLine(riceLine)).toMatchObject({ status: 'ok', before: '2 كيلو', after: '1.5 كيلو' });
    expect(eggplant && describeCookLine(eggplant).status).toBe('missing');
    expect(salt && describeCookLine(salt)).toMatchObject({ status: 'missing', before: 'مو بالثلاجة' });

    const doubled = planCooking(dish, [potatoes, rice], 8);
    expect(doubled[0] && describeCookLine(doubled[0])).toMatchObject({ before: '8 حبات', after: 'حبتان', hint: 'قربت تخلص' });
  });

  it('uses the row rate when the recipe is written in kilos', () => {
    const custom = pantry({ id: 'p', name: 'بطاطا', amount: '8 حبات', pieces: 8, piecesPerKilo: 5 });
    const lines = planCooking(
      recipe([{ name: 'بطاطا', category: 'vegetables', amount: '1 كيلو' }], 4),
      [custom],
      4,
    );
    expect(lines[0]?.deduct).toBe(5);
    expect(lines[0] && describeCookLine(lines[0]).after).toBe('3 حبات');
  });

  it('finishes an older row before touching a newer pile of the same food', () => {
    const lines = planCooking(recipe([{ name: 'بطاطا', category: 'vegetables', amount: 'حبتان' }], 4), [
      pantry({ id: 'old', name: 'بطاطا', amount: 'حبتان', pieces: 2 }),
      pantry({ id: 'new', name: 'بطاطا', amount: '8 حبات', pieces: 8 }),
    ]);
    expect(lines.map((line) => ({ id: line.pantryId, before: line.before, deduct: line.deduct }))).toEqual([
      { id: 'old', before: 2, deduct: 2 },
    ]);
    expect(lines[0] && describeCookLine(lines[0])).toMatchObject({ status: 'ok', before: 'حبتان', after: '0 حبات', hint: '' });
    expect(lines.every((line) => !wantsShopping(line))).toBe(true);
    expect(commitCooking(lines, []).writes).toEqual([{ id: 'old', pieces: 0, amount: '0 حبات' }]);

    const only = planCooking(recipe([{ name: 'بطاطا', category: 'vegetables', amount: 'حبتان' }], 4), [
      pantry({ id: 'old', name: 'بطاطا', amount: 'حبتان', pieces: 2 }),
    ]);
    expect(only[0] && describeCookLine(only[0]).status).toBe('out');
    expect(only[0] && wantsShopping(only[0])).toBe(true);
  });

  it('writes the edited deduction and the shopping rows she kept', () => {
    const lines = planCooking(dish, [potatoes, rice], 4);
    const potato = lines[0];
    if (!potato) throw new Error('missing potato line');
    const edited = lines.map((line) => (line.key === potato.key ? { ...line, deduct: 2 } : line));
    const commit = commitCooking(
      edited,
      edited.filter((line) => describeCookLine(line).status === 'missing').map((line) => line.key),
    );
    expect(commit.writes).toEqual([
      { id: 'p', pieces: 6, amount: '6 حبات' },
      { id: 'rice', clearPieces: true, amount: '1.5 كيلو' },
    ]);
    expect(commit.shopping.map((item) => item.name)).toEqual(['باذنجان', 'ملح']);
  });
});

describe('upgrade', () => {
  it('converts saved kilos once and keeps the day the item was added', () => {
    const once = migratePantryItem({
      id: 'old',
      name: 'بطاطا',
      category: 'vegetables',
      amount: '2 كيلو',
      addedAt: '2026-11-01T00:00:00.000Z',
    });
    expect(once).toMatchObject({
      id: 'old',
      amount: '8 حبات',
      pieces: 8,
      addedAt: '2026-11-01T00:00:00.000Z',
    });
    const twice = migratePantryItem(once);
    expect(twice).toMatchObject({ amount: '8 حبات', pieces: 8, addedAt: '2026-11-01T00:00:00.000Z' });

    expect(
      migratePantryItem({ id: 'rice', name: 'أرز', category: 'staples', amount: 'كيلو' }),
    ).toMatchObject({ amount: 'كيلو', pieces: undefined });
  });

  it('rewrites a recipe kilo as pieces without dropping the other ingredients', () => {
    const migrated = migrateRecipe({
      id: 'z',
      name: 'زربيان',
      ingredients: [
        { name: 'بطاطا', category: 'vegetables', amount: '1 كيلو' },
        { name: 'أرز', category: 'staples', amount: 'كوبان' },
      ],
      steps: ['يُطبخ.'],
      servings: 6,
      createdAt: 't',
      updatedAt: 't',
    });
    expect(migrated?.ingredients).toEqual([
      { name: 'بطاطا', category: 'vegetables', amount: '4 حبات' },
      { name: 'أرز', category: 'staples', amount: 'كوبان' },
    ]);
    expect(migrated?.servings).toBe(6);
  });
});
