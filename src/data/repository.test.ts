import { describe, expect, it } from 'vitest';
import { formatProgress, linkRecipeToPantry } from '../core/match';
import { MemoryStorage, Repository } from './repository';

describe('local repository', () => {
  it('seeds once, remembers edits, and does not resurrect samples after a wipe', async () => {
    const ids = sequentialIds();
    const repo = new Repository(new MemoryStorage(), ids, () => '2026-04-01T00:00:00.000Z');
    const seeded = await repo.load();
    expect(seeded.recipes.length).toBeGreaterThan(0);
    expect(seeded.initialized).toBe(true);
    expect(seeded.settings.welcomeSeen).toBe(false);

    const again = await repo.load();
    expect(again.recipes.map((recipe) => recipe.id)).toEqual(seeded.recipes.map((recipe) => recipe.id));

    const saved = await repo.saveRecipe({
      name: '  فتوش  ',
      ingredients: [{ name: ' خس ', category: 'vegetables', amount: 'رأس' }],
      steps: ['  يُقطع الخس  ', ' '],
      photoUri: null,
    });
    expect(saved.recipes[0]?.name).toBe('فتوش');
    expect(saved.recipes[0]?.steps).toEqual(['يُقطع الخس']);

    const wiped = await repo.clearContent();
    expect(wiped.recipes).toEqual([]);
    expect(wiped.pantry).toEqual([]);
    const stayedEmpty = await repo.load();
    expect(stayedEmpty.recipes).toEqual([]);
    expect(stayedEmpty.cookLog).toEqual([]);
    expect(stayedEmpty.plan).toEqual([]);
  });

  it('keeps older recipes and pantry items, and records one cook per day', async () => {
    const storage = new MemoryStorage();
    await storage.setItem(
      'tabkha.v1',
      JSON.stringify({
        initialized: true,
        recipes: [
          {
            id: 'old',
            name: 'مقلوبة خضار',
            ingredients: [{ name: 'بطاطا', category: 'vegetables' }],
            steps: ['تُطهى.'],
            minutes: '60',
            servings: 0,
            kind: 'main',
            vegetarian: true,
            favorite: true,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            photoUri: null,
          },
          {
            id: 'junk',
            name: 'ناقصة',
            ingredients: [],
            steps: ['خطوة'],
            minutes: 'كثيرة',
            kind: 'dessert',
            favorite: 'yes',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        pantry: [
          { id: 'dated', name: 'قرنبيط', category: 'vegetables', addedAt: '2026-11-01T00:00:00.000Z' },
          { id: 'plain', name: 'بصل', category: 'vegetables' },
        ],
        shopping: [
          {
            id: 'milk',
            name: ' لبن ',
            category: 'liquids',
            amount: 'كيلو',
            checked: false,
            createdAt: '2026-11-01T00:00:00.000Z',
            reason: ' لمقلوبة اليوم ',
          },
        ],
        settings: { whatsappNumber: '', reminderEnabled: false, reminderHour: 18, reminderMinute: 0 },
        cookLog: [
          { date: '2026-11-07', recipeId: 'old', recipeName: 'مقلوبة خضار' },
          { date: 'not-a-day', recipeId: 'old', recipeName: 'مقلوبة خضار' },
        ],
        plan: [
          { date: '2026-11-08', recipeId: 'old' },
          { date: '2026-11-10', recipeId: 'old', manual: false },
          { date: 'bad', recipeId: 'old' },
        ],
      }),
    );

    const repo = new Repository(storage, sequentialIds(), () => '2026-11-10T12:00:00.000Z');
    const loaded = await repo.load();
    expect(loaded.recipes.map((recipe) => recipe.name)).toEqual(['مقلوبة خضار', 'ناقصة']);
    expect(loaded.recipes[0]?.minutes).toBe(60);
    expect(loaded.recipes[0]?.servings).toBeUndefined();
    expect(loaded.recipes[0]?.kind).toBe('main');
    expect(loaded.recipes[0]?.vegetarian).toBe(true);
    expect(loaded.recipes[0]?.favorite).toBe(true);
    expect(loaded.settings.welcomeSeen).toBe(true);
    expect(loaded.recipes[1]?.favorite).toBeUndefined();
    expect(loaded.recipes[1]?.minutes).toBeUndefined();
    expect(loaded.recipes[1]?.kind).toBeUndefined();
    expect(loaded.pantry.find((item) => item.id === 'dated')?.addedAt).toBe('2026-11-01T00:00:00.000Z');
    expect(loaded.pantry.find((item) => item.id === 'plain')?.addedAt).toBeUndefined();
    expect(loaded.settings.weeklyGoal).toBe(3);
    expect(loaded.settings.planDays).toEqual([1, 3, 6]);
    expect(loaded.settings.planPeople).toBe(4);
    expect(loaded.settings.planDouble).toBe(false);
    expect(loaded.settings.reminderWeekday).toBe(4);
    expect(loaded.shopping).toEqual([
      {
        id: 'milk',
        name: 'لبن',
        category: 'liquids',
        amount: 'كيلو',
        checked: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        reason: 'لمقلوبة اليوم',
      },
    ]);
    expect(loaded.plan).toEqual([
      { date: '2026-11-08', recipeId: 'old', manual: true },
      { date: '2026-11-10', recipeId: 'old', manual: false },
    ]);
    expect(loaded.cookLog).toEqual([{ date: '2026-11-07', recipeId: 'old', recipeName: 'مقلوبة خضار' }]);

    const once = await repo.markCooked('old', 'مقلوبة خضار');
    const twice = await repo.markCooked('old', 'مقلوبة خضار');
    const sameDay = twice.cookLog.filter((entry) => entry.date === once.cookLog.at(-1)?.date);
    expect(sameDay).toHaveLength(1);
    expect(twice.cookLog).toHaveLength(2);
  });

  it('persists a one-tap transfer of missing ingredients', async () => {
    const repo = new Repository(new MemoryStorage(), sequentialIds(), () => '2026-04-01T00:00:00.000Z');
    const data = await repo.load();
    const link = linkRecipeToPantry(data.recipes[0], data.pantry);
    expect(formatProgress(link)).toBe('عندك 7 من 8');

    const first = await repo.addShopping(link.missing);
    expect(first.added).toBe(1);
    expect(first.data.shopping[0]?.name).toBe('باذنجان');

    const duplicate = await repo.addShopping(link.missing);
    expect(duplicate.added).toBe(0);
    expect(duplicate.data.shopping).toHaveLength(1);

    const reloaded = await repo.load();
    expect(reloaded.shopping).toHaveLength(1);
  });

  it('edits a pantry item without resetting the day it was added', async () => {
    let stamp = '2026-11-01T00:00:00.000Z';
    const repo = new Repository(new MemoryStorage(), sequentialIds(), () => stamp);
    await repo.clearContent();
    const added = await repo.addPantryItem({ name: 'بندورة', category: 'vegetables', amount: '1 كيلو' });
    const id = added.pantry[0]?.id ?? '';
    expect(added.pantry[0]).toMatchObject({ amount: '6 حبات', pieces: 6, addedAt: '2026-11-01T00:00:00.000Z' });
    stamp = '2026-11-10T00:00:00.000Z';
    const updated = await repo.updatePantryItem(id, { name: 'طماطم بلدية', amount: '2 كيلو', category: 'staples' });
    expect(updated.pantry[0]).toMatchObject({
      id,
      name: 'طماطم بلدية',
      amount: '12 حبات',
      pieces: 12,
      category: 'staples',
      addedAt: '2026-11-01T00:00:00.000Z',
    });
    const rated = await repo.updatePantryItem(id, { amount: '1 كيلو', piecesPerKilo: 4 });
    expect(rated.pantry[0]).toMatchObject({ amount: '4 حبات', pieces: 4, piecesPerKilo: 4 });
    const listed = await repo.addShopping([{ name: 'حليب', category: 'liquids', amount: 'كيلو', reason: 'أضفتيه إنتِ' }]);
    const shopId = listed.data.shopping[0]?.id ?? '';
    const renamed = await repo.updateShoppingItem(shopId, { name: 'حليب طازج', amount: '2 كيلو' });
    expect(renamed.shopping[0]).toMatchObject({
      id: shopId,
      name: 'حليب طازج',
      amount: '2 كيلو',
      reason: 'أضفتيه إنتِ',
      checked: false,
    });
    const cleared = await repo.updatePantryItem(id, { amount: '  ' });
    expect(cleared.pantry[0]?.amount).toBeUndefined();
    expect(cleared.pantry[0]?.pieces).toBeUndefined();
    expect(cleared.pantry[0]?.addedAt).toBe('2026-11-01T00:00:00.000Z');
  });

  it('deducts pieces, keeps the original day, and records one cook', async () => {
    const repo = new Repository(new MemoryStorage(), sequentialIds(), () => '2026-11-21T12:00:00.000Z');
    await repo.clearContent();
    const added = await repo.addPantryItem({ name: 'بطاطا', category: 'vegetables', amount: '2 كيلو' });
    const id = added.pantry[0]?.id ?? '';
    const cooked = await repo.applyCooking({
      recipeId: 'z',
      recipeName: 'زربيان',
      writes: [{ id, pieces: 5, amount: '5 حبات' }],
      shopping: [{ name: 'باذنجان', category: 'vegetables', amount: 'حبة', reason: 'لزربيان' }],
    });
    expect(cooked.data.pantry[0]).toMatchObject({
      id,
      amount: '5 حبات',
      pieces: 5,
      addedAt: '2026-11-21T12:00:00.000Z',
    });
    expect(cooked.added).toBe(1);
    expect(cooked.data.shopping[0]?.name).toBe('باذنجان');
    expect(cooked.data.cookLog).toEqual([{ date: '2026-11-21', recipeId: 'z', recipeName: 'زربيان' }]);
    const again = await repo.applyCooking({
      recipeId: 'z',
      recipeName: 'زربيان',
      writes: [],
      shopping: [{ name: 'باذنجان', category: 'vegetables', amount: 'حبة' }],
    });
    expect(again.added).toBe(0);
    expect(again.data.cookLog).toHaveLength(1);

    const emptied = await repo.applyCooking({
      recipeId: 'z',
      recipeName: 'زربيان',
      writes: [{ id, pieces: 0, amount: '0 حبات' }],
      shopping: [],
    });
    expect(emptied.data.pantry.find((item) => item.id === id)).toBeUndefined();
  });

  it('adds a scanned receipt in pieces and drops the matching shopping row', async () => {
    const repo = new Repository(new MemoryStorage(), sequentialIds(), () => '2026-11-28T12:00:00.000Z');
    await repo.clearContent();
    await repo.addShopping([{ name: 'بندورة', category: 'vegetables', amount: 'كيلو', reason: 'أضفتيه إنتِ' }]);
    const before = await repo.load();
    const shoppingId = before.shopping[0]?.id ?? '';
    const saved = await repo.applyReceipt(
      [
        { name: 'بطاطا', amount: 'كيلو', category: 'vegetables' },
        { name: 'بندورة', amount: 'كيلو', category: 'vegetables' },
      ],
      [shoppingId],
    );
    expect(saved.pantry.map((item) => item.amount)).toEqual(['4 حبات', '6 حبات']);
    expect(saved.shopping).toEqual([]);
  });

  it('keeps an imported recipe, its source, and a step timer', async () => {
    const repo = new Repository(new MemoryStorage(), sequentialIds(), () => '2026-11-28T12:00:00.000Z');
    await repo.clearContent();
    const saved = await repo.saveRecipe({
      name: 'مقلوبة',
      ingredients: [{ name: 'بطاطا', category: 'vegetables', amount: 'كيلو' }],
      steps: ['اطبخي 10 دقائق'],
      stepSeconds: [600],
      sourceUrl: 'https://shahiya.example/maq',
      imported: true,
      photoUri: null,
    });
    expect(saved.recipes[0]).toMatchObject({
      name: 'مقلوبة',
      imported: true,
      sourceUrl: 'https://shahiya.example/maq',
      stepSeconds: [600],
    });
    expect(saved.recipes[0]?.ingredients[0]?.amount).toBe('4 حبات');
    const edited = await repo.saveRecipe(
      {
        name: 'مقلوبة',
        ingredients: [{ name: 'بطاطا', category: 'vegetables', amount: '4 حبات' }],
        steps: ['اطبخي 10 دقائق'],
        photoUri: null,
      },
      saved.recipes[0]?.id,
    );
    expect(edited.recipes[0]?.imported).toBe(true);
    expect(edited.recipes[0]?.sourceUrl).toBe('https://shahiya.example/maq');
    expect(edited.recipes[0]?.stepSeconds).toEqual([600]);
  });
});

function sequentialIds(): () => string {
  let n = 0;
  return () => `id-${++n}`;
}
