import { coerceCategory, cleanText } from '../core/text';
import { sanitizeRate, settleQuantity } from '../fridge/pieces';
import { migrateGuestPlan } from '../guests/guests';
import {
  COOK_RATINGS,
  DISH_KINDS,
  type AppData,
  type CookEntry,
  type CookRating,
  type DishKind,
  type Ingredient,
  type IngredientCategory,
  type PantryItem,
  type PlanSlot,
  type Recipe,
  type Settings,
  type ShoppingItem,
} from '../types';
import { defaultSettings } from '../types';
import { sanitizeSettings } from './settings';

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** A positive whole number, or nothing. Strings and junk do not become a guess. */
export function optionalCount(value: unknown): number | undefined {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isInteger(number) || number <= 0 || number > 999) return undefined;
  return number;
}

function optionalKind(value: unknown): DishKind | undefined {
  return DISH_KINDS.includes(value as DishKind) ? (value as DishKind) : undefined;
}

function migrateRating(value: unknown): CookRating | undefined {
  return COOK_RATINGS.includes(value as CookRating) ? (value as CookRating) : undefined;
}

/** Keep real timers. Junk, zero, and an all-zero list become nothing so old saves stay unchanged. */
export function migrateStepSeconds(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seconds = value.map((item) => {
    const number = typeof item === 'number' ? item : typeof item === 'string' && item.trim() ? Number(item) : NaN;
    if (!Number.isFinite(number) || number <= 0 || number > 3 * 60 * 60) return 0;
    return Math.round(number);
  });
  return seconds.some((item) => item > 0) ? seconds : undefined;
}

function migrateIngredient(value: unknown): Ingredient | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Ingredient;
  if (typeof raw.name !== 'string' || !cleanText(raw.name)) return null;
  const name = cleanText(raw.name);
  const category = coerceCategory(raw.category) as IngredientCategory;
  const amount = typeof raw.amount === 'string' ? cleanText(raw.amount) : '';
  const settled = settleQuantity(name, amount, { category });
  return { name, category, amount: settled.amount };
}

export function migrateRecipe(value: unknown): Recipe | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Recipe;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
  return {
    ...raw,
    ingredients: Array.isArray(raw.ingredients)
      ? raw.ingredients.map(migrateIngredient).filter((item): item is Ingredient => item !== null)
      : [],
    steps: Array.isArray(raw.steps) ? raw.steps : [],
    stepSeconds: migrateStepSeconds(raw.stepSeconds),
    minutes: optionalCount(raw.minutes),
    servings: optionalCount(raw.servings),
    kind: optionalKind(raw.kind),
    vegetarian: raw.vegetarian === true ? true : raw.vegetarian === false ? false : undefined,
    favorite: raw.favorite === true ? true : undefined,
    rating: migrateRating(raw.rating),
    imported: raw.imported === true ? true : undefined,
    sourceUrl: typeof raw.sourceUrl === 'string' && cleanText(raw.sourceUrl) ? cleanText(raw.sourceUrl) : undefined,
  };
}

export function migratePantryItem(value: unknown): PantryItem | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as PantryItem;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
  const addedAt = typeof raw.addedAt === 'string' && !Number.isNaN(Date.parse(raw.addedAt)) ? raw.addedAt : undefined;
  const name = cleanText(raw.name);
  const category = coerceCategory(raw.category);
  const piecesPerKilo = sanitizeRate(raw.piecesPerKilo);
  const amount = typeof raw.amount === 'string' ? cleanText(raw.amount) : '';
  const settled = settleQuantity(name, amount, { category, piecesPerKilo });
  return {
    id: raw.id,
    name,
    category,
    amount: settled.amount,
    pieces: settled.pieces,
    piecesPerKilo,
    addedAt,
  };
}

export function migrateCookLog(value: unknown): CookEntry[] {
  if (!Array.isArray(value)) return [];
  const byDate = new Map<string, CookEntry>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as CookEntry;
    if (typeof raw.date !== 'string' || !DAY_KEY.test(raw.date)) continue;
    if (typeof raw.recipeId !== 'string' || !raw.recipeId) continue;
    if (typeof raw.recipeName !== 'string' || !raw.recipeName.trim()) continue;
    byDate.set(raw.date, { date: raw.date, recipeId: raw.recipeId, recipeName: raw.recipeName.trim() });
  }
  return [...byDate.values()];
}

export function migratePlan(value: unknown): PlanSlot[] {
  if (!Array.isArray(value)) return [];
  const byDate = new Map<string, PlanSlot>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as PlanSlot;
    if (typeof raw.date !== 'string' || !DAY_KEY.test(raw.date)) continue;
    if (typeof raw.recipeId !== 'string' || !raw.recipeId) continue;
    byDate.set(raw.date, { date: raw.date, recipeId: raw.recipeId, manual: raw.manual === false ? false : true });
  }
  return [...byDate.values()];
}

export function migrateShoppingItem(value: unknown): ShoppingItem | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as ShoppingItem;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || !cleanText(raw.name)) return null;
  const reason = typeof raw.reason === 'string' ? cleanText(raw.reason) : '';
  const name = cleanText(raw.name);
  const category = coerceCategory(raw.category);
  const amount = typeof raw.amount === 'string' ? cleanText(raw.amount) : '';
  const settled = settleQuantity(name, amount, { category });
  return {
    id: raw.id,
    name,
    category,
    amount: settled.amount,
    checked: raw.checked === true,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : '1970-01-01T00:00:00.000Z',
    reason: reason || undefined,
  };
}

export function migrateApp(parsed: Partial<AppData>): AppData {
  return {
    recipes: Array.isArray(parsed.recipes)
      ? parsed.recipes.map(migrateRecipe).filter((recipe): recipe is Recipe => recipe !== null)
      : [],
    pantry: Array.isArray(parsed.pantry)
      ? parsed.pantry.map(migratePantryItem).filter((item): item is PantryItem => item !== null)
      : [],
    shopping: Array.isArray(parsed.shopping)
      ? parsed.shopping.map(migrateShoppingItem).filter((item): item is ShoppingItem => item !== null)
      : [],
    settings: sanitizeSettings(parsed.settings ?? defaultSettings()),
    cookLog: migrateCookLog(parsed.cookLog),
    plan: migratePlan(parsed.plan),
    guestPlan: migrateGuestPlan(parsed.guestPlan, new Date()),
    initialized: true,
  };
}

export function weeklyGoalOf(settings: Pick<Settings, 'weeklyGoal'> | undefined): number {
  return sanitizeSettings({ ...defaultSettings(), ...settings }).weeklyGoal;
}
