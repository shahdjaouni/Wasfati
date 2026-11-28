import { describe, expect, it } from 'vitest';
import { migrateRecipe } from '../data/migrate';
import { draftFromParsed, hintForParsed } from './normalizeImported';
import {
  extractUrl,
  isSocialUrl,
  parseRecipeHtml,
  parseRecipeText,
  parseStructuredRecipe,
  splitIngredientLine,
} from './parseRecipeHtml';

const ARABIC_JSON_LD = `<!doctype html>
<html lang="ar">
<head>
  <meta property="og:title" content="مقلوبة" />
  <meta property="og:image" content="https://cdn.example/maq.jpg" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Recipe",
    "name": "مقلوبة دجاج",
    "image": "https://cdn.example/maq.jpg",
    "recipeYield": "4 أشخاص",
    "totalTime": "PT1H",
    "recipeIngredient": ["كيلو بطاطا", "1 كيلو بندورة", "دجاج 1.2 كيلو", "ملح"],
    "recipeInstructions": [
      {"@type": "HowToStep", "text": "اقلبي الدجاج 20 دقائق."},
      {"@type": "HowToStep", "text": "غطّي القدر."}
    ]
  }
  </script>
</head>
<body><h1>مقلوبة دجاج</h1></body>
</html>`;

const ENGLISH_JSON_LD = `<!doctype html>
<html>
<head><title>Tomato soup</title></head>
<body>
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Recipe",
      "name": "Tomato soup",
      "recipeYield": "2 servings",
      "cookTime": "PT30M",
      "prepTime": "PT10M",
      "image": ["https://cdn.example/soup.jpg"],
      "recipeIngredient": ["2 cups tomatoes", "1 tsp salt"],
      "recipeInstructions": [
        {
          "@type": "HowToSection",
          "name": "Cook",
          "itemListElement": [
            {"@type": "HowToStep", "text": "Simmer for 10 minutes."}
          ]
        }
      ]
    }
  ]
}
</script>
</body>
</html>`;

const MICRODATA = `<div itemscope itemtype="https://schema.org/Recipe">
  <h1 itemprop="name">فتة حمص</h1>
  <span itemprop="recipeYield">6</span>
  <meta itemprop="totalTime" content="PT45M" />
  <ul>
    <li itemprop="recipeIngredient">حمص علبتين</li>
    <li itemprop="recipeIngredient">خبز</li>
  </ul>
  <p itemprop="recipeInstructions">انقعي الخبز 5 دقائق.</p>
</div>`;

const HEURISTIC = `<html>
<head>
  <meta property="og:title" content="شوربة عدس" />
  <meta property="og:image" content="https://cdn.example/lentil.jpg" />
</head>
<body>
  <h1>شوربة عدس</h1>
  <p>تكفي 5 أشخاص. وقت التحضير: 40 دقيقة</p>
  <h2>المكونات</h2>
  <ul><li>كوب عدس</li><li>بصلة</li></ul>
  <h2>الطريقة</h2>
  <ol><li>اغسلي العدس.</li><li>اطبخي 25 دقائق.</li></ol>
</body>
</html>`;

const SOCIAL = `<html>
<head>
  <meta property="og:title" content="مقلوبة على الصينية" />
  <meta property="og:description" content="كيلو بطاطا ودجاج، تقلب بعد 40 دقيقة" />
  <meta property="og:image" content="https://cdn.example/reel.jpg" />
</head>
<body>Log in to Instagram</body>
</html>`;

describe('recipe page parser', () => {
  it('reads an Arabic JSON-LD recipe and converts pieces and timers', () => {
    const parsed = parseRecipeHtml(ARABIC_JSON_LD, 'https://shahiya.example/maq');
    expect(parsed?.source).toBe('jsonld');
    expect(parsed?.name).toBe('مقلوبة دجاج');
    expect(parsed?.servings).toBe(4);
    expect(parsed?.minutes).toBe(60);
    expect(parsed?.image).toBe('https://cdn.example/maq.jpg');
    const draft = draftFromParsed(parsed!, 'https://shahiya.example/maq', parsed?.image, hintForParsed(parsed!));
    expect(draft.imported).toBe(true);
    expect(draft.sourceUrl).toBe('https://shahiya.example/maq');
    expect(draft.english).toBe(false);
    expect(draft.ingredients.find((item) => item.name === 'بطاطا')).toMatchObject({ amount: '4 حبات', category: 'vegetables' });
    expect(draft.ingredients.find((item) => item.name === 'بندورة')?.amount).toBe('6 حبات');
    expect(draft.ingredients.find((item) => item.name === 'دجاج')?.amount).toBe('1.2 كيلو');
    expect(draft.steps[0]).toContain('20 دقائق');
    expect(draft.stepSeconds).toEqual([1200, 0]);
    expect(draft.hint).toContain('راجعي');
  });

  it('keeps an English JSON-LD recipe in English when no key is involved', () => {
    const parsed = parseRecipeHtml(ENGLISH_JSON_LD, 'https://recipes.example/soup');
    expect(parsed?.source).toBe('jsonld');
    expect(parsed?.name).toBe('Tomato soup');
    expect(parsed?.servings).toBe(2);
    expect(parsed?.minutes).toBe(40);
    const draft = draftFromParsed(parsed!, parsed ? 'https://recipes.example/soup' : undefined, parsed?.image, hintForParsed(parsed!));
    expect(draft.name).toBe('Tomato soup');
    expect(draft.english).toBe(true);
    expect(draft.ingredients.map((item) => item.name)).toEqual(['tomatoes', 'salt']);
    expect(draft.ingredients[0]?.amount).toBe('2 cups');
    expect(draft.steps).toEqual(['Simmer for 10 minutes.']);
    expect(draft.stepSeconds).toEqual([600]);
    expect(draft.hint).toContain('الإنجليزي');
  });

  it('reads schema.org microdata', () => {
    const parsed = parseRecipeHtml(MICRODATA);
    expect(parsed?.source).toBe('microdata');
    expect(parsed?.name).toBe('فتة حمص');
    expect(parsed?.servings).toBe(6);
    expect(parsed?.minutes).toBe(45);
    const draft = draftFromParsed(parsed!, undefined, undefined, hintForParsed(parsed!));
    expect(draft.ingredients[0]).toMatchObject({ name: 'حمص', amount: 'علبتين' });
    expect(draft.stepSeconds).toEqual([300]);
  });

  it('falls back to ingredient and step headings', () => {
    const parsed = parseRecipeHtml(HEURISTIC, 'https://fatafeat.example/lentil');
    expect(parsed?.source).toBe('heuristic');
    expect(parsed?.name).toBe('شوربة عدس');
    expect(parsed?.servings).toBe(5);
    expect(parsed?.minutes).toBe(40);
    expect(parsed?.image).toBe('https://cdn.example/lentil.jpg');
    const draft = draftFromParsed(parsed!, 'https://fatafeat.example/lentil', parsed?.image, hintForParsed(parsed!));
    expect(draft.ingredients.map((item) => item.name)).toEqual(['عدس', 'بصلة']);
    expect(draft.ingredients[0]?.amount).toBe('كوب');
    expect(draft.stepSeconds).toEqual([0, 1500]);
  });

  it('uses a social caption when the page has no recipe markup', () => {
    const url = 'https://www.instagram.com/reel/abc';
    expect(isSocialUrl(url)).toBe(true);
    const parsed = parseRecipeHtml(SOCIAL, url);
    expect(parsed?.source).toBe('caption');
    expect(parsed?.name).toBe('مقلوبة على الصينية');
    expect(parsed?.steps[0]).toContain('بطاطا');
    expect(parsed?.image).toBe('https://cdn.example/reel.jpg');
    const draft = draftFromParsed(parsed!, url, parsed?.image, hintForParsed(parsed!));
    expect(draft.ingredients).toEqual([]);
    expect(draft.hint).toContain('ما في وصفة مرتبة');
  });

  it('returns null when the page is not a recipe', () => {
    const html = '<html><title>أخبار</title><p>لا يوجد هنا ما يُطبخ.</p></html>';
    expect(parseRecipeHtml(html, 'https://news.example/story')).toBeNull();
    expect(parseRecipeHtml('<html><title>Login</title><meta property="og:description" content="Log in" /></html>', 'https://www.instagram.com/')).toBeNull();
  });

  it('pulls a URL out of a share sentence', () => {
    expect(extractUrl('شوفي هالوصفة https://www.sayidaty.net/recipe/12.')).toBe('https://www.sayidaty.net/recipe/12');
    expect(extractUrl('مو رابط')).toBeNull();
    expect(splitIngredientLine('2 tbsp olive oil')).toEqual({ name: 'olive oil', amount: '2 tbsp' });
  });

  it('reads a photographed card as lines', () => {
    const parsed = parseRecipeText('مجدرة\nالمكونات\nكوب عدس\nبصلة\nالطريقة\nاطبخي 30 دقائق');
    expect(parsed?.name).toBe('مجدرة');
    expect(parsed?.ingredients.map((item) => item.name)).toEqual(['عدس', 'بصلة']);
    expect(parsed?.steps).toEqual(['اطبخي 30 دقائق']);
  });

  it('reads the JSON a model returns', () => {
    const parsed = parseStructuredRecipe('```json\n{"name":"شوربة","servings":3,"minutes":20,"ingredients":[{"name":"عدس","amount":"كوب"}],"steps":["اطبخي 15 دقائق"]}\n```');
    expect(parsed?.name).toBe('شوربة');
    expect(parsed?.servings).toBe(3);
    expect(parsed?.minutes).toBe(20);
    const draft = draftFromParsed(parsed!, 'https://example.com/r', undefined, 'hint');
    expect(draft.stepSeconds).toEqual([900]);
  });

  it('keeps an imported source on an older save', () => {
    const recipe = migrateRecipe({
      id: 'r',
      name: 'مقلوبة',
      ingredients: [],
      steps: [],
      sourceUrl: ' https://shahiya.example/maq ',
      imported: true,
    });
    expect(recipe?.sourceUrl).toBe('https://shahiya.example/maq');
    expect(recipe?.imported).toBe(true);
    expect(migrateRecipe({ id: 'r', name: 'مقلوبة', ingredients: [], steps: [], imported: 'yes' })?.imported).toBeUndefined();
  });
});
