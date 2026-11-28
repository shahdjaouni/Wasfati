import { canonicalName, namesMatch, toWesternDigits } from '../core/text';
import { formatGrams, piecesLabel, planCooking, settleQuantity } from '../fridge/pieces';
import type { CookRating, Ingredient, PantryItem, Recipe } from '../types';

/** Every cook-mode string. The finish button is «مش الآن», never «هلق». */
export const COOK_COPY = {
  awake: 'الشاشة شاعلة',
  close: 'سكّري وضع الطبخ',
  next: 'الخطوة الجاية',
  done: 'خلصت الطبخة',
  previous: 'الخطوة السابقة',
  timer: 'مؤقت الخطوة',
  play: 'شغّلي المؤقت',
  pause: 'وقّفي المؤقت',
  finishTitle: 'صحتين وعافية!',
  deductTitle: 'منشيل المستعمل من ثلاجتك؟',
  updateFridge: 'إيه، حدّثي الثلاجة',
  later: 'مش الآن',
  finishedLabel: 'خلصتي',
  emptyDeduction: 'ما في كمية جاهزة للخصم.',
  timerDone: 'خلّص وقت الخطوة',
} as const;

export const RATING_OPTIONS: { id: CookRating; label: string }[] = [
  { id: 'great', label: 'زاكية كتير' },
  { id: 'ok', label: 'منيحة' },
  { id: 'improve', label: 'بدها تحسين' },
];

/** Added to pantry coverage when ranking. A loved dish rises; one that needs work sinks. */
export function ratingBonus(rating: CookRating | undefined): number {
  if (rating === 'great') return 0.35;
  if (rating === 'ok') return 0.1;
  if (rating === 'improve') return -0.45;
  return 0;
}

export function stepHeading(index: number, total: number, finished: boolean): string {
  if (finished || total === 0) return COOK_COPY.finishedLabel;
  return `الخطوة ${index + 1} من ${total}`;
}

export function dishQuestion(name: string): string {
  const trimmed = name.trim();
  const titled = trimmed.startsWith('ال') ? trimmed : `ال${trimmed}`;
  return `كيف طلعت ${titled}؟ تقييمك بيحسّن الاقتراحات الجاية.`;
}

export function clockLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Drop a stuck conjunction or preposition, so «والكمون» still finds كمون. */
function stepForms(token: string): string[] {
  const peeled = token.replace(/^(?:وال|بال|فال|كال|لل|ال|و|ب|ف|ك|ل)/, '');
  return peeled.length >= 2 && peeled !== token ? [token, peeled] : [token];
}

/** A step mentions an ingredient when its name, or a word of it, is in the sentence. */
export function stepMentions(step: string, name: string): boolean {
  const tokens = canonicalName(step)
    .split(' ')
    .filter((token) => token.length >= 2)
    .flatMap(stepForms);
  if (tokens.length === 0) return false;
  if (namesMatch(name, tokens.join(' '))) return true;
  return tokens.some((token) => namesMatch(name, token));
}

/** Chip text. Piece foods use the حبات count; rice, oil, and spices keep their own unit. */
export function chipLabel(ingredient: Ingredient): string {
  const settled = settleQuantity(ingredient.name, ingredient.amount, { category: ingredient.category });
  if (!settled.amount) return ingredient.name;
  return `${settled.amount} ${ingredient.name}`;
}

export function chipsForStep(step: string, ingredients: readonly Ingredient[]): string[] {
  return ingredients.filter((ingredient) => stepMentions(step, ingredient.name)).map(chipLabel);
}

/**
 * Seconds for one step. A saved timer wins, including an explicit 0.
 * Otherwise a phrase such as «10 دقائق» or «10 minutes» in the step becomes the timer.
 */
export function secondsForStep(step: string, saved: number | undefined): number {
  if (saved != null) {
    if (!Number.isFinite(saved) || saved <= 0) return 0;
    return Math.round(saved);
  }
  const western = toWesternDigits(step);
  const match =
    western.match(/(\d+)\s*(?:دقايق|دقائق|دقيقة)/) ||
    western.match(/(\d+)\s*(?:minutes|minute|mins|min)(?![a-z])/i);
  if (!match) return 0;
  const minutes = Number(match[1]);
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 180) return 0;
  return minutes * 60;
}

/** One line for the finish card: what طبختها will take off, in pieces when that is the unit. */
export function deductionSummary(recipe: Recipe, pantry: readonly PantryItem[], people?: number): string {
  const totals = new Map<string, { name: string; pieces: number; grams: number }>();
  for (const line of planCooking(recipe, pantry, people)) {
    if (!line.pantryId || line.kind === 'note' || line.deduct <= 0) continue;
    const current = totals.get(line.name) ?? { name: line.name, pieces: 0, grams: 0 };
    if (line.kind === 'pieces') current.pieces += Math.round(line.deduct);
    else current.grams += Math.round(line.deduct);
    totals.set(line.name, current);
  }
  const parts = [...totals.values()].map((item) =>
    item.pieces > 0 ? `${item.name} ${piecesLabel(item.pieces)}` : `${item.name} ${formatGrams(item.grams)}`,
  );
  return parts.length > 0 ? parts.join('، ') : COOK_COPY.emptyDeduction;
}
