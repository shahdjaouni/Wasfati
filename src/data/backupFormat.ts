import type { Recipe } from '../types';
import { migrateRecipe } from './migrate';

export const BACKUP_KIND = 'sufra-recipes';

export function recipesBackup(recipes: readonly Recipe[]): string {
  return JSON.stringify({ kind: BACKUP_KIND, version: 1, recipes }, null, 2);
}

export function parseRecipesBackup(text: string): Recipe[] | null {
  try {
    const parsed = JSON.parse(text) as { kind?: unknown; recipes?: unknown };
    if (!parsed || parsed.kind !== BACKUP_KIND || !Array.isArray(parsed.recipes)) return null;
    return parsed.recipes.map((item) => migrateRecipe(item)).filter((item): item is Recipe => item !== null);
  } catch {
    return null;
  }
}
