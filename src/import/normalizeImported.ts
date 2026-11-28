import { secondsForStep } from '../cook/cookMode';
import { cleanText } from '../core/text';
import { settleQuantity } from '../fridge/pieces';
import { guessShelf } from '../receipt/parseReceipt';
import type { Ingredient } from '../types';
import { looksEnglish, recipeText, splitIngredientLine, type ParsedRecipe } from './parseRecipeHtml';

/** What the recipe editor opens with. She reviews it, then saves. */
export interface ImportedDraft {
  name: string;
  ingredients: Ingredient[];
  steps: string[];
  stepSeconds: number[];
  servings?: number;
  minutes?: number;
  photoUri?: string | null;
  sourceUrl?: string;
  imported: true;
  hint: string;
  english: boolean;
}

export const IMPORT_COPY = {
  badUrl: 'الرابط مش واضح. الصقيه كامل، ويبلّش بـ http.',
  offline: 'ما في إنترنت، أو الموقع ما رد. جربي بعد شوي.',
  empty: 'ما لقينا وصفة بهالصفحة. جرّبي رابط الوصفة نفسه، أو صورة منها.',
  review: 'راجعي الوصفة قبل الحفظ. عدّلنا الكميات للحبات حيث لزمت.',
  englishKept: 'الوصفة بالإنجليزي. حطي مفتاحك في الإعدادات إذا بدك نترجمها.',
  translated: 'ترجمناها للعربية. راجعيها قبل الحفظ.',
  caption: 'ما في وصفة مرتبة بالصفحة. أخذنا العنوان والوصف.',
  photoEmpty: 'ما في مفتاح ذكاء اصطناعي. الصورة انحفظت بالوصفة. أضيفي المفتاح من الإعدادات لنقرأها، أو اكتبيها إنتِ.',
  photoRead: 'قرأنا اللي قدرنا من الصورة. راجعيها قبل الحفظ.',
  photoAi: 'رتّبناها من الصورة. راجعيها قبل الحفظ.',
  photoFail: 'ما قدرنا نقرأ الصورة. اكتبيها، أو تأكدي من المفتاح.',
};

/**
 * Turn a parsed page into editor fields.
 * Piece foods use the 1.1.8 table. A step that says «10 دقائق» or «10 minutes» gets a timer.
 */
export function draftFromParsed(
  parsed: ParsedRecipe,
  sourceUrl: string | undefined,
  photo: string | undefined,
  hint: string,
): ImportedDraft {
  const ingredients: Ingredient[] = [];
  for (const item of parsed.ingredients.slice(0, 40)) {
    const split = item.amount ? { name: item.name, amount: item.amount } : splitIngredientLine(item.name);
    const name = cleanText(split.name);
    if (!name) continue;
    const category = guessShelf(name);
    const settled = settleQuantity(name, split.amount, { category });
    ingredients.push({ name, category, amount: settled.amount });
  }
  const steps = parsed.steps
    .slice(0, 30)
    .map((step) => cleanText(step))
    .filter(Boolean);
  const stepSeconds = steps.map((step) => secondsForStep(step, undefined));
  const english = looksEnglish(recipeText(parsed));
  return {
    name: cleanText(parsed.name).slice(0, 80),
    ingredients,
    steps,
    stepSeconds,
    servings: parsed.servings,
    minutes: parsed.minutes,
    photoUri: photo || null,
    sourceUrl: sourceUrl ? cleanText(sourceUrl) : undefined,
    imported: true,
    hint,
    english,
  };
}

export function hintForParsed(parsed: ParsedRecipe): string {
  const english = looksEnglish(recipeText(parsed));
  if (parsed.source === 'caption') {
    return english ? `${IMPORT_COPY.caption} ${IMPORT_COPY.englishKept}` : IMPORT_COPY.caption;
  }
  if (english) return IMPORT_COPY.englishKept;
  return IMPORT_COPY.review;
}
