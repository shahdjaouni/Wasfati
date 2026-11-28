import { linkRecipeToPantry } from '../core/match';
import { canonicalName, namesMatch } from '../core/text';
import type { Allergen, PantryItem, Recipe, Settings } from '../types';

export interface Taste {
  vegetarian: boolean;
  light: boolean;
  allergens: readonly Allergen[];
  dislikes: readonly string[];
  onHandOnly: boolean;
}

const MEAT = ['دجاج', 'لحمة', 'لحم', 'غنم', 'خروف', 'بقر', 'عجل', 'سمك', 'تونة', 'جمبري', 'روبيان', 'كفتة', 'كبدة', 'كبد', 'سجق', 'مرتديلا', 'حبش', 'ديك رومي'];
const HEAVY = ['مقلي', 'مقلية', 'مقالي', 'قلي', 'محمر', 'محمّر', 'سمنة', 'تحمير'];
const ALLERGEN_WORDS: Record<Allergen, readonly string[]> = {
  nuts: ['مكسرات', 'جوز', 'لوز', 'فستق', 'كاجو', 'صنوبر', 'بندق', 'عين جمل'],
  dairy: ['حليب', 'لبن', 'جبن', 'جبنة', 'زبدة', 'لبنة', 'قشطة', 'كريمة'],
  gluten: ['طحين', 'خبز', 'برغل', 'فريكة', 'سميد', 'قمح', 'معكرونة', 'شعيرية'],
  eggs: ['بيض'],
  sesame: ['سمسم', 'طحينة', 'طحينية'],
};

export function tasteFromSettings(settings: Settings): Taste {
  return {
    vegetarian: settings.vegetarian,
    light: settings.lightMeals,
    allergens: settings.allergens,
    dislikes: settings.dislikes,
    onHandOnly: settings.onHandOnly,
  };
}

function blob(recipe: Recipe): string {
  return canonicalName([recipe.name, ...recipe.ingredients.map((item) => item.name), ...recipe.steps].join(' '));
}

function hits(recipe: Recipe, words: readonly string[]): boolean {
  const text = blob(recipe);
  return words.some((word) => {
    const needle = canonicalName(word);
    return needle.length > 0 && (text.split(' ').includes(needle) || namesMatch(recipe.name, word) || recipe.ingredients.some((item) => namesMatch(item.name, word)));
  });
}

export function isVegetarianDish(recipe: Recipe): boolean {
  if (recipe.vegetarian === true) return true;
  if (recipe.vegetarian === false) return false;
  return !hits(recipe, MEAT);
}

export function isHeavyDish(recipe: Recipe): boolean {
  return hits(recipe, HEAVY);
}

export function mentionsAllergen(recipe: Recipe, allergen: Allergen): boolean {
  return hits(recipe, ALLERGEN_WORDS[allergen]);
}

export function mentionsDislike(recipe: Recipe, dislike: string): boolean {
  const needle = canonicalName(dislike);
  if (!needle) return false;
  if (namesMatch(recipe.name, dislike) || recipe.ingredients.some((item) => namesMatch(item.name, dislike))) return true;
  return blob(recipe).includes(needle);
}

/** Hard exclusions. A light meal or a dislike only changes the score. */
export function recipeBlocked(recipe: Recipe, pantry: readonly PantryItem[], taste: Taste | undefined): boolean {
  if (!taste) return false;
  if (taste.vegetarian && !isVegetarianDish(recipe)) return true;
  if (taste.allergens.some((allergen) => mentionsAllergen(recipe, allergen))) return true;
  if (taste.onHandOnly) {
    const link = linkRecipeToPantry(recipe, [...pantry]);
    if (link.missing.length > 0) return true;
  }
  return false;
}

/** Subtracted from pantry coverage. Fried food and disliked names sink, they are not deleted. */
export function tasteAdjust(recipe: Recipe, taste: Taste | undefined): number {
  if (!taste) return 0;
  let score = 0;
  if (taste.light && isHeavyDish(recipe)) score -= 0.45;
  if (taste.dislikes.some((dislike) => mentionsDislike(recipe, dislike))) score -= 0.8;
  return score;
}
