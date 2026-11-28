import { chatCompletionsUrl, completeChatFlexible } from '../ai/client';
import { draftFromParsed, hintForParsed, IMPORT_COPY, type ImportedDraft } from './normalizeImported';
import {
  extractUrl,
  parseRecipeHtml,
  parseRecipeText,
  parseStructuredRecipe,
  recipeText,
  looksEnglish,
  type ParsedRecipe,
} from './parseRecipeHtml';

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

const STRUCTURE_PROMPT = `استخرجي وصفة واحدة من النص. إذا كان النص بالإنجليزي فاكتبي الاسم والمكونات والخطوات بالعربية. إذا كان عربي فاتركيه بالعربية ولا تترجميه.
JSON فقط بهذا الشكل:
{"name":"","servings":4,"minutes":30,"ingredients":[{"name":"","amount":""}],"steps":[""]}
لا تضيفي شرحاً خارج JSON.`;

const VISION_PROMPT = `اقرئي الوصفة من الصورة: بطاقة أو صفحة كتاب أو ورقة مكتوبة أو لقطة شاشة. إذا كانت بالإنجليزي فاكتبيها بالعربية. إذا كانت بالعربية فاتركيها بالعربية.
JSON فقط:
{"name":"","servings":4,"minutes":30,"ingredients":[{"name":"","amount":""}],"steps":[""]}
لا تضيفي شرحاً خارج JSON.`;

export async function importRecipeFromUrl(options: {
  raw: string;
  apiKey?: string | null;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}): Promise<ImportedDraft> {
  const url = resolveUrl(options.raw);
  if (!url) throw new ImportError(IMPORT_COPY.badUrl);

  let html: string;
  try {
    html = await fetchPage(url, options.fetchImpl);
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError(IMPORT_COPY.offline);
  }

  const parsed = parseRecipeHtml(html, url);
  if (!parsed) throw new ImportError(IMPORT_COPY.empty);

  const key = options.apiKey?.trim();
  const english = looksEnglish(recipeText(parsed));
  if (key && (parsed.source === 'caption' || english)) {
    try {
      const structured = await structureWithKey({
        text: recipeText(parsed),
        apiKey: key,
        baseUrl: options.baseUrl,
        model: options.model,
        fetchImpl: options.fetchImpl,
      });
      if (structured && (structured.name || structured.ingredients.length > 0 || structured.steps.length > 0)) {
        const hint = english ? IMPORT_COPY.translated : IMPORT_COPY.review;
        return draftFromParsed(structured, url, structured.image || parsed.image, hint);
      }
    } catch {
      // Keep the original text. Translation is optional.
    }
  }

  return draftFromParsed(parsed, url, parsed.image, hintForParsed(parsed));
}

/**
 * A recipe card, cookbook page, note, or screenshot.
 * A saved vision key is asked first. Otherwise the on-device reader runs
 * where it can (the browser). With neither, the photo is attached and the
 * fields stay empty so she can type, with a hint toward الإعدادات.
 */
export async function importRecipeFromImage(options: {
  uri: string;
  apiKey?: string | null;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  /** Free text already read from the photo. Empty on the phone, where Arabic OCR is not on device. */
  readText?: () => Promise<string>;
}): Promise<ImportedDraft> {
  const key = options.apiKey?.trim();
  if (key) {
    try {
      const content = await readRecipeImageWithKey(options);
      const parsed = parseStructuredRecipe(content) ?? parseRecipeText(content);
      if (parsed && (parsed.name || parsed.ingredients.length > 0 || parsed.steps.length > 0)) {
        return draftFromParsed(
          { ...parsed, name: parsed.name || 'وصفة من صورة' },
          undefined,
          options.uri,
          IMPORT_COPY.photoAi,
        );
      }
    } catch {
      // Try the free reader, then an empty form.
    }
  }

  let text = '';
  if (options.readText) {
    try {
      text = await withTimeout(options.readText(), 20000);
    } catch {
      text = '';
    }
  }
  const fromText = text.trim() ? parseRecipeText(text) : null;
  if (fromText && (fromText.ingredients.length > 0 || fromText.steps.length > 0 || fromText.name)) {
    return draftFromParsed(
      { ...fromText, name: fromText.name || 'وصفة من صورة' },
      undefined,
      options.uri,
      IMPORT_COPY.photoRead,
    );
  }

  return {
    name: '',
    ingredients: [],
    steps: [],
    stepSeconds: [],
    photoUri: options.uri,
    imported: true,
    hint: key ? IMPORT_COPY.photoFail : IMPORT_COPY.photoEmpty,
    english: false,
  };
}

function resolveUrl(raw: string): string | null {
  const trimmed = raw.trim();
  const found = extractUrl(trimmed);
  if (found) return found;
  if (/^[\w.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(trimmed)) return extractUrl(`https://${trimmed}`);
  return null;
}

async function fetchPage(url: string, fetchImpl?: typeof fetch): Promise<string> {
  const fetchFn = fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const headers: Record<string, string> = { Accept: 'text/html,application/xhtml+xml' };
    // Browsers already send a user agent and refuse a custom one. The phone fetch does not.
    if (typeof document === 'undefined') {
      headers['User-Agent'] =
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
    }
    const response = await fetchFn(url, {
      signal: controller.signal,
      headers,
    });
    if (!response.ok) throw new ImportError(IMPORT_COPY.offline);
    const text = await response.text();
    if (!text.trim()) throw new ImportError(IMPORT_COPY.empty);
    return text;
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError(IMPORT_COPY.offline);
  } finally {
    clearTimeout(timer);
  }
}

async function structureWithKey(options: {
  text: string;
  apiKey: string;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}): Promise<ParsedRecipe | null> {
  const content = await completeChatFlexible({
    apiKey: options.apiKey,
    baseUrl: options.baseUrl?.trim() || 'https://api.openai.com/v1',
    model: options.model?.trim() || 'gpt-4o-mini',
    messages: [
      { role: 'system', content: STRUCTURE_PROMPT },
      { role: 'user', content: options.text.slice(0, 6000) },
    ],
    fetchImpl: options.fetchImpl,
  });
  return parseStructuredRecipe(content);
}

async function readRecipeImageWithKey(options: {
  uri: string;
  apiKey?: string | null;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const dataUrl = await imageDataUrl(options.uri);
  const fetchFn = options.fetchImpl ?? fetch;
  const response = await fetchFn(chatCompletionsUrl(options.baseUrl?.trim() || 'https://api.openai.com/v1'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${options.apiKey?.trim()}`,
    },
    body: JSON.stringify({
      model: options.model?.trim() || 'gpt-4o-mini',
      temperature: 0,
      messages: [
        { role: 'system', content: VISION_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'الوصفة في الصورة.' },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });
  if (!response.ok) throw new Error(`status ${response.status}`);
  const json = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = json.choices?.[0]?.message?.content;
  return typeof content === 'string' ? content : '';
}

async function imageDataUrl(uri: string): Promise<string> {
  if (uri.startsWith('data:')) return uri;
  const { Platform } = await import('react-native');
  if (Platform.OS !== 'web') {
    const { readAsStringAsync } = await import('expo-file-system/legacy');
    const base64 = await readAsStringAsync(uri, { encoding: 'base64' });
    return `data:image/jpeg;base64,${base64}`;
  }
  const response = await fetch(uri);
  const blob = await response.blob();
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('image'));
    reader.readAsDataURL(blob);
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
