import { describe, expect, it } from 'vitest';
import { rankRecipes } from '../core/suggest';
import { migrateRecipe, migrateStepSeconds } from '../data/migrate';
import type { PantryItem, Recipe } from '../types';
import {
  COOK_COPY,
  chipLabel,
  chipsForStep,
  clockLabel,
  deductionSummary,
  dishQuestion,
  secondsForStep,
  stepHeading,
} from './cookMode';

function recipe(partial: Partial<Recipe> & Pick<Recipe, 'id' | 'name'>): Recipe {
  return {
    ingredients: [],
    steps: ['تُطهى.'],
    createdAt: 't',
    updatedAt: 't',
    ...partial,
  };
}

describe('cook mode copy', () => {
  it('uses الآن and never هلق', () => {
    const text = Object.values(COOK_COPY).join(' ');
    expect(text).toContain('مش الآن');
    expect(text).not.toMatch(/هل[اّ]?ق/);
    expect(dishQuestion('مقلوبة خضار')).toBe('كيف طلعت المقلوبة خضار؟ تقييمك بيحسّن الاقتراحات الجاية.');
    expect(stepHeading(1, 6, false)).toBe('الخطوة 2 من 6');
    expect(stepHeading(5, 6, true)).toBe('خلصتي');
    expect(clockLabel(600)).toBe('10:00');
    expect(clockLabel(65)).toBe('01:05');
  });

  it('puts the ingredients named in the step on chips, in pieces when that fits', () => {
    const ingredients = [
      { name: 'بطاطا', category: 'vegetables' as const, amount: '2 كيلو' },
      { name: 'أرز', category: 'staples' as const, amount: '2 كوب' },
      { name: 'زيت زيتون', category: 'staples' as const, amount: '3 ملاعق' },
      { name: 'ملح', category: 'spices' as const, amount: 'رشة' },
    ];
    expect(chipLabel(ingredients[0])).toBe('8 حبات بطاطا');
    expect(chipLabel(ingredients[1])).toBe('2 كوب أرز');
    expect(chipsForStep('اغسلي الأرز ونقّعيه.', ingredients)).toEqual(['2 كوب أرز']);
    expect(chipsForStep('اقليها بزيت الزيتون مع الملح.', ingredients)).toEqual(['3 ملاعق زيت زيتون', 'رشة ملح']);
    expect(chipsForStep('يُوزع الأرز مع الملح والكمون.', ingredients.concat({ name: 'كمون', category: 'spices', amount: 'ملعقة صغيرة' }))).toEqual([
      '2 كوب أرز',
      'رشة ملح',
      'ملعقة صغيرة كمون',
    ]);
    expect(chipsForStep('اقلبيها على الصدر.', ingredients)).toEqual([]);
  });

  it('reads a saved timer first and a minute phrase otherwise', () => {
    expect(secondsForStep('اتركيها على نار هادية.', 600)).toBe(600);
    expect(secondsForStep('اتركيها 10 دقائق.', 0)).toBe(0);
    expect(secondsForStep('اتركيها 10 دقائق.', undefined)).toBe(600);
    expect(secondsForStep('Simmer for 10 minutes.', undefined)).toBe(600);
    expect(secondsForStep('Add a mineral.', undefined)).toBe(0);
    expect(secondsForStep('اقلبيها.', undefined)).toBe(0);
    expect(migrateStepSeconds([0, '900', -1, 99999])).toEqual([0, 900, 0, 0]);
    expect(migrateStepSeconds([0, 0])).toBeUndefined();
    expect(migrateRecipe({ id: 'r', name: 'مقلوبة', ingredients: [], steps: ['خطوة'], rating: 'great', stepSeconds: [600] })?.rating).toBe(
      'great',
    );
  });

  it('lists the fridge deduction in pieces and lets a loved dish rise', () => {
    const dish = recipe({
      id: 'maq',
      name: 'مقلوبة',
      servings: 4,
      ingredients: [
        { name: 'بطاطا', category: 'vegetables', amount: '3 حبات' },
        { name: 'أرز', category: 'staples', amount: 'كوبان' },
      ],
    });
    const pantry: PantryItem[] = [
      { id: 'p', name: 'بطاطا', category: 'vegetables', amount: '8 حبات', pieces: 8 },
      { id: 'r', name: 'أرز', category: 'staples', amount: '2 كيلو' },
    ];
    expect(deductionSummary(dish, pantry)).toBe('بطاطا 3 حبات');

    const loved = recipe({
      id: 'loved',
      name: 'مجدرة',
      rating: 'great',
      ingredients: [
        { name: 'عدس', category: 'staples' },
        { name: 'أرز', category: 'staples' },
        { name: 'بصل', category: 'vegetables' },
        { name: 'كمون', category: 'spices' },
      ],
    });
    const plain = recipe({
      id: 'plain',
      name: 'شوربة',
      ingredients: [{ name: 'عدس', category: 'staples' }],
    });
    const shelf: PantryItem[] = [
      { id: 'l', name: 'عدس', category: 'staples' },
      { id: 'o', name: 'بصل', category: 'vegetables' },
      { id: 'k', name: 'كمون', category: 'spices' },
    ];
    expect(rankRecipes([plain, loved], shelf).map((item) => item.name)).toEqual(['مجدرة', 'شوربة']);

    const tired = recipe({
      id: 'tired',
      name: 'ملوخية',
      rating: 'improve',
      ingredients: [{ name: 'عدس', category: 'staples' }],
    });
    expect(rankRecipes([tired, plain], shelf)[0]?.name).toBe('شوربة');
  });
});
