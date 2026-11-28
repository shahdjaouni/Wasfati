import { describe, expect, it } from 'vitest';
import { ImportError, importRecipeFromImage, importRecipeFromUrl } from './fetchRecipe';
import { IMPORT_COPY } from './normalizeImported';

const ARABIC_PAGE = `<script type="application/ld+json">
{"@type":"Recipe","name":"مقلوبة","recipeYield":"4","totalTime":"PT1H","recipeIngredient":["كيلو بطاطا"],"recipeInstructions":["اطبخي 10 دقائق"]}
</script>`;

const ENGLISH_PAGE = `<script type="application/ld+json">
{"@type":"Recipe","name":"Tomato soup","recipeYield":"2 servings","totalTime":"PT20M","recipeIngredient":["2 cups tomatoes"],"recipeInstructions":["Simmer for 10 minutes."]}
</script>`;

const CAPTION_PAGE = `<meta property="og:title" content="مقلوبة على الصينية" />
<meta property="og:description" content="كيلو بطاطا ودجاج" />`;

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('importing a recipe from a link', () => {
  it('fetches an Arabic page and does not call a model without a key', async () => {
    const seen: string[] = [];
    const draft = await importRecipeFromUrl({
      raw: 'شوفي https://shahiya.example/maq.',
      fetchImpl: async (input) => {
        seen.push(String(input));
        return new Response(ARABIC_PAGE, { status: 200 });
      },
    });
    expect(seen).toEqual(['https://shahiya.example/maq']);
    expect(draft.name).toBe('مقلوبة');
    expect(draft.ingredients[0]).toMatchObject({ name: 'بطاطا', amount: '4 حبات' });
    expect(draft.stepSeconds).toEqual([600]);
    expect(draft.english).toBe(false);
  });

  it('keeps English text when there is no key', async () => {
    const draft = await importRecipeFromUrl({
      raw: 'https://recipes.example/soup',
      fetchImpl: async () => new Response(ENGLISH_PAGE, { status: 200 }),
    });
    expect(draft.name).toBe('Tomato soup');
    expect(draft.ingredients[0]?.name).toBe('tomatoes');
    expect(draft.hint).toBe(IMPORT_COPY.englishKept);
  });

  it('asks the saved key to translate an English recipe', async () => {
    const draft = await importRecipeFromUrl({
      raw: 'https://recipes.example/soup',
      apiKey: 'test-key',
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.includes('recipes.example')) return new Response(ENGLISH_PAGE, { status: 200 });
        return jsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  name: 'شوربة بندورة',
                  servings: 2,
                  minutes: 20,
                  ingredients: [{ name: 'بندورة', amount: '2 كوب' }],
                  steps: ['اطبخي 10 دقائق'],
                }),
              },
            },
          ],
        });
      },
    });
    expect(draft.name).toBe('شوربة بندورة');
    expect(draft.hint).toBe(IMPORT_COPY.translated);
    expect(draft.stepSeconds).toEqual([600]);
    expect(draft.sourceUrl).toBe('https://recipes.example/soup');
  });

  it('structures a social caption only when a key is saved', async () => {
    const without = await importRecipeFromUrl({
      raw: 'https://www.youtube.com/watch?v=abc',
      fetchImpl: async () => new Response(CAPTION_PAGE, { status: 200 }),
    });
    expect(without.ingredients).toEqual([]);
    expect(without.hint).toContain('ما في وصفة مرتبة');

    const withKey = await importRecipeFromUrl({
      raw: 'https://www.youtube.com/watch?v=abc',
      apiKey: 'test-key',
      fetchImpl: async (input) => {
        if (String(input).includes('youtube.com')) return new Response(CAPTION_PAGE, { status: 200 });
        return jsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  name: 'مقلوبة',
                  ingredients: [{ name: 'بطاطا', amount: 'كيلو' }],
                  steps: ['اقلبيها'],
                }),
              },
            },
          ],
        });
      },
    });
    expect(withKey.name).toBe('مقلوبة');
    expect(withKey.ingredients[0]).toMatchObject({ name: 'بطاطا', amount: '4 حبات' });
  });

  it('says when the link is unusable, the network fails, or the page has no recipe', async () => {
    await expect(importRecipeFromUrl({ raw: 'مو رابط', fetchImpl: async () => new Response('x') })).rejects.toThrow(IMPORT_COPY.badUrl);
    await expect(
      importRecipeFromUrl({
        raw: 'https://recipes.example/down',
        fetchImpl: async () => {
          throw new Error('offline');
        },
      }),
    ).rejects.toThrow(IMPORT_COPY.offline);
    await expect(
      importRecipeFromUrl({
        raw: 'https://news.example/story',
        fetchImpl: async () => new Response('<html><title>أخبار</title><p>لا وصفة</p></html>', { status: 200 }),
      }),
    ).rejects.toThrow(IMPORT_COPY.empty);
    try {
      await importRecipeFromUrl({ raw: 'مو رابط' });
    } catch (error) {
      expect(error).toBeInstanceOf(ImportError);
    }
  });
});

describe('importing a recipe from a photo', () => {
  it('attaches the photo and leaves the fields empty when nothing can read it', async () => {
    const draft = await importRecipeFromImage({
      uri: 'file://recipe.jpg',
      readText: async () => '',
    });
    expect(draft.photoUri).toBe('file://recipe.jpg');
    expect(draft.name).toBe('');
    expect(draft.ingredients).toEqual([]);
    expect(draft.hint).toBe(IMPORT_COPY.photoEmpty);
    expect(draft.imported).toBe(true);
  });

  it('uses free text when the device could read the card', async () => {
    const draft = await importRecipeFromImage({
      uri: 'file://card.jpg',
      readText: async () => 'مجدرة\nالمكونات\nكوب عدس\nالطريقة\nاطبخي 15 دقائق',
    });
    expect(draft.name).toBe('مجدرة');
    expect(draft.ingredients[0]).toMatchObject({ name: 'عدس', amount: 'كوب' });
    expect(draft.stepSeconds).toEqual([900]);
    expect(draft.hint).toBe(IMPORT_COPY.photoRead);
  });

  it('asks the vision key and translates an English card', async () => {
    const draft = await importRecipeFromImage({
      uri: 'data:image/jpeg;base64,abc',
      apiKey: 'test-key',
      readText: async () => {
        throw new Error('should not be needed');
      },
      fetchImpl: async () =>
        jsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  name: 'شوربة',
                  ingredients: [{ name: 'بندورة', amount: 'كيلو' }],
                  steps: ['اطبخي 10 دقائق'],
                }),
              },
            },
          ],
        }),
    });
    expect(draft.name).toBe('شوربة');
    expect(draft.ingredients[0]).toMatchObject({ name: 'بندورة', amount: '6 حبات' });
    expect(draft.hint).toBe(IMPORT_COPY.photoAi);
    expect(draft.photoUri).toBe('data:image/jpeg;base64,abc');
  });
});
