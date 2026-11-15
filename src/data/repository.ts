import { migrateGuestPlan } from '../guests/guests';
import type {
  AppData,
  DishKind,
  GuestPlan,
  Ingredient,
  IngredientCategory,
  PantryItem,
  PlanSlot,
  Recipe,
  Settings,
} from '../types';
import { createId } from '../types';
import { createSeedData } from '../core/seed';
import { mergeIntoShopping, type ShoppingLine } from '../core/shopping';
import { cleanText, coerceCategory } from '../core/text';
import { dayKey } from '../home/today';
import { migrateApp, optionalCount } from './migrate';
import { sanitizeSettings } from './settings';

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const STORAGE_KEY = 'tabkha.v1';

export class MemoryStorage implements KeyValueStore {
  private map = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }
}

export type RecipeInput = {
  name: string;
  ingredients: Ingredient[];
  steps: string[];
  photoUri?: string | null;
  minutes?: number | null;
  servings?: number | null;
  kind?: DishKind | null;
  vegetarian?: boolean;
  favorite?: boolean;
};

export class Repository {
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private storage: KeyValueStore,
    private ids: () => string = createId,
    private now: () => string = () => new Date().toISOString(),
  ) {}

  async load(): Promise<AppData> {
    const existing = await this.read();
    if (existing) return existing;
    const seeded = createSeedData(this.ids, this.now);
    await this.storage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  }

  async saveRecipe(input: RecipeInput, id?: string): Promise<AppData> {
    return this.update((data) => {
      const recipe = this.normalizeRecipe(input, id, data.recipes.find((item) => item.id === id));
      const exists = data.recipes.some((item) => item.id === recipe.id);
      const recipes = exists
        ? data.recipes.map((item) => (item.id === recipe.id ? recipe : item))
        : [recipe, ...data.recipes];
      return { ...data, recipes };
    });
  }

  async deleteRecipe(id: string): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      recipes: data.recipes.filter((recipe) => recipe.id !== id),
    }));
  }

  async addPantryItem(input: Omit<PantryItem, 'id'>): Promise<AppData> {
    const name = cleanText(input.name);
    if (!name) return this.load();
    return this.update((data) => ({
      ...data,
      pantry: [
        ...data.pantry,
        {
          id: this.ids(),
          name,
          category: coerceCategory(input.category),
          amount: input.amount ? cleanText(input.amount) : undefined,
          addedAt: this.now(),
        },
      ],
    }));
  }

  async deletePantryItem(id: string): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      pantry: data.pantry.filter((item) => item.id !== id),
    }));
  }

  /** Quantity and shelf edits keep the original date, so a use-soon note does not reset. */
  async updatePantryItem(
    id: string,
    patch: { name?: string; amount?: string; category?: IngredientCategory },
  ): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      pantry: data.pantry.map((item) => {
        if (item.id !== id) return item;
        const name = patch.name === undefined ? item.name : cleanText(patch.name) || item.name;
        const amount = patch.amount === undefined ? item.amount : cleanText(patch.amount) || undefined;
        const category = patch.category === undefined ? item.category : coerceCategory(patch.category);
        return { ...item, name, amount, category };
      }),
    }));
  }

  async updateShoppingItem(
    id: string,
    patch: { name?: string; amount?: string; category?: IngredientCategory; reason?: string },
  ): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      shopping: data.shopping.map((item) => {
        if (item.id !== id) return item;
        const name = patch.name === undefined ? item.name : cleanText(patch.name) || item.name;
        const amount = patch.amount === undefined ? item.amount : cleanText(patch.amount) || undefined;
        const category = patch.category === undefined ? item.category : coerceCategory(patch.category);
        const reason = patch.reason === undefined ? item.reason : cleanText(patch.reason) || undefined;
        return { ...item, name, amount, category, reason };
      }),
    }));
  }

  async addShopping(incoming: ShoppingLine[]): Promise<{ data: AppData; added: number }> {
    let added = 0;
    const data = await this.update((current) => {
      const merged = mergeIntoShopping(current.shopping, incoming, this.now(), this.ids);
      added = merged.added;
      return { ...current, shopping: merged.items };
    });
    return { data, added };
  }

  async toggleShopping(id: string): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      shopping: data.shopping.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    }));
  }

  async deleteShopping(id: string): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      shopping: data.shopping.filter((item) => item.id !== id),
    }));
  }

  async clearChecked(): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      shopping: data.shopping.filter((item) => !item.checked),
    }));
  }

  async updateSettings(settings: Settings): Promise<AppData> {
    return this.update((data) => ({ ...data, settings: sanitizeSettings(settings) }));
  }

  /** Records today as cooked. Cooking again the same day keeps a single check. */
  /** Replaces the recipe on one day and keeps assignments from other days. A cook's pick is manual. */
  async assignPlan(date: string, recipeId: string, manual = true): Promise<AppData> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !recipeId) return this.load();
    return this.setWeekPlan([date], [{ date, recipeId, manual }]);
  }

  /** Writes the given days and leaves every other stored day alone. */
  async setWeekPlan(dates: string[], slots: PlanSlot[]): Promise<AppData> {
    const replace = new Set(dates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)));
    const next = slots.filter((slot) => replace.has(slot.date) && slot.recipeId);
    return this.update((data) => ({
      ...data,
      plan: [...data.plan.filter((slot) => !replace.has(slot.date)), ...next],
    }));
  }

  async saveGuestPlan(plan: GuestPlan): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      guestPlan: migrateGuestPlan(plan, new Date(this.now())),
    }));
  }

  async markCooked(recipeId: string, recipeName: string): Promise<AppData> {
    const name = cleanText(recipeName);
    if (!recipeId || !name) return this.load();
    const date = dayKey(new Date(this.now()));
    return this.update((data) => {
      const rest = data.cookLog.filter((entry) => entry.date !== date);
      return { ...data, cookLog: [...rest, { date, recipeId, recipeName: name }] };
    });
  }

  async resetSamples(): Promise<AppData> {
    return this.update((data) => {
      const seed = createSeedData(this.ids, this.now);
      return {
        ...data,
        recipes: seed.recipes,
        pantry: seed.pantry,
      };
    });
  }

  async clearContent(): Promise<AppData> {
    return this.update((data) => ({
      ...data,
      recipes: [],
      pantry: [],
      shopping: [],
      cookLog: [],
      plan: [],
      guestPlan: migrateGuestPlan(undefined, new Date(this.now())),
    }));
  }

  private normalizeRecipe(input: RecipeInput, id: string | undefined, previous: Recipe | undefined): Recipe {
    const stamp = this.now();
    const ingredients = input.ingredients
      .map((ingredient) => ({
        name: cleanText(ingredient.name),
        category: coerceCategory(ingredient.category),
        amount: ingredient.amount ? cleanText(ingredient.amount) : undefined,
      }))
      .filter((ingredient) => ingredient.name);
    const steps = input.steps.map((step) => cleanText(step)).filter(Boolean);
    return {
      id: id ?? this.ids(),
      name: cleanText(input.name),
      ingredients,
      steps,
      photoUri: input.photoUri ?? null,
      minutes: optionalCount(input.minutes),
      servings: optionalCount(input.servings),
      kind: input.kind ?? undefined,
      vegetarian: input.vegetarian === true ? true : input.vegetarian === false ? false : undefined,
      favorite: input.favorite === true ? true : undefined,
      createdAt: previous?.createdAt ?? stamp,
      updatedAt: stamp,
    };
  }

  private async read(): Promise<AppData | null> {
    const raw = await this.storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<AppData>;
      if (!parsed || parsed.initialized !== true) return null;
      return migrateApp(parsed);
    } catch {
      return null;
    }
  }

  private async update(change: (data: AppData) => AppData): Promise<AppData> {
    const run = this.queue.then(async () => {
      const current = (await this.read()) ?? createSeedData(this.ids, this.now);
      const next = change(current);
      await this.storage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

export { sanitizeSettings } from './settings';
