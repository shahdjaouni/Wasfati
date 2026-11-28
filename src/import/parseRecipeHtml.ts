import { cleanText, toWesternDigits } from '../core/text';

/** A recipe lifted from a page, before piece conversion and timer detection. */
export interface ParsedRecipe {
  name: string;
  ingredients: Array<{ name: string; amount: string }>;
  steps: string[];
  servings?: number;
  minutes?: number;
  image?: string;
  description?: string;
  source: 'jsonld' | 'microdata' | 'heuristic' | 'caption' | 'text';
}

const SOCIAL_HOSTS = [
  'youtube.com',
  'youtu.be',
  'instagram.com',
  'tiktok.com',
  'facebook.com',
  'fb.watch',
  'twitter.com',
  'x.com',
];

const AMOUNT =
  /(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?\s*(?:كيلو\s*غرام|كيلوغرام|كيلو|كغ|كجم|غرام|لتر|ليتر|ملعقة\s*صغيرة|ملعقة\s*كبيرة|ملعقة|حبات|حبة|علبة|علبه|علب|كوب|اكواب|أكواب|cups|cup|tablespoons|tablespoon|tbsp|teaspoons|teaspoon|tsp|kg|grams|gram|ml|oz|lb|cloves|clove|slices|slice|pieces|piece)?|ربع\s*كيلو|نص\s*كيلو|نصف\s*كيلو|كيلو|علبتين|علبة|حبتين|حبتان|كوب(?![\u0600-\u06FF])|ملعقة\s*صغيرة|ملعقة\s*كبيرة|ملعقة)/i;

/**
 * First http(s) URL in a share sentence. Trailing punctuation is dropped
 * so «شوفي https://example.com/r.» still fetches the recipe.
 */
export function extractUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  const trimmed = match[0].replace(/[)\].,،؛:!?]+$/g, '');
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function isSocialUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    return SOCIAL_HOSTS.some((item) => host === item || host.endsWith(`.${item}`));
  } catch {
    return false;
  }
}

/** Latin text that should stay as written unless a key can translate it. */
export function looksEnglish(text: string): boolean {
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > 12 && latin > arabic * 1.5;
}

export function recipeText(parsed: ParsedRecipe): string {
  return [
    parsed.name,
    parsed.description ?? '',
    ...parsed.ingredients.map((item) => `${item.amount} ${item.name}`),
    ...parsed.steps,
  ].join('\n');
}

/**
 * Split «كيلو بطاطا» or «2 cups tomatoes» into a name and an amount.
 * A line with no quantity stays a name, so «ملح» is not given a fake amount.
 */
export function splitIngredientLine(line: string): { name: string; amount: string } {
  const cleaned = cleanText(toWesternDigits(line));
  if (!cleaned) return { name: '', amount: '' };
  const match = cleaned.match(AMOUNT);
  if (!match || match.index == null) return { name: cleaned, amount: '' };
  const amount = match[0].replace(/\s+/g, ' ').trim();
  const name = cleanText(`${cleaned.slice(0, match.index)} ${cleaned.slice(match.index + match[0].length)}`);
  if (!name || name.length < 2) return { name: cleaned, amount: '' };
  return { name, amount };
}

/**
 * schema.org Recipe first (JSON-LD, then microdata), then ingredient and
 * step lists, then a social caption. A page that is none of these is null.
 */
export function parseRecipeHtml(html: string, pageUrl?: string): ParsedRecipe | null {
  const fromJson = parseJsonLd(html, pageUrl);
  if (fromJson?.name) return fromJson;
  const fromMicro = parseMicrodata(html, pageUrl);
  if (fromMicro?.name && (fromMicro.ingredients.length > 0 || fromMicro.steps.length > 0)) return fromMicro;
  const fromLists = parseHeuristic(html, pageUrl);
  if (fromLists && fromLists.name && (fromLists.ingredients.length > 0 || fromLists.steps.length > 0)) return fromLists;
  if (pageUrl && isSocialUrl(pageUrl)) return parseCaption(html, pageUrl);
  return null;
}

/** Lines from a photo or a caption, when there is no HTML to walk. */
export function parseRecipeText(text: string): ParsedRecipe | null {
  const lines = text
    .split(/\n+/)
    .map((line) => cleanText(line))
    .filter((line) => line.length > 1 && line.length < 220);
  if (lines.length === 0) return null;

  let name = '';
  const ingredients: Array<{ name: string; amount: string }> = [];
  const steps: string[] = [];
  let mode: 'any' | 'ingredients' | 'steps' = 'any';

  for (const line of lines) {
    if (isHeading(line, ['المكونات', 'المقادير'], ['ingredients'])) {
      mode = 'ingredients';
      continue;
    }
    if (isHeading(line, ['الطريقة', 'الخطوات', 'طريقة التحضير'], ['instructions', 'directions', 'method'])) {
      mode = 'steps';
      continue;
    }
    if (mode === 'steps') {
      steps.push(line);
      continue;
    }
    if (mode === 'ingredients') {
      const split = splitIngredientLine(line);
      if (split.name) ingredients.push(split);
      continue;
    }
    const split = splitIngredientLine(line);
    if (!name && !split.amount && line.length <= 60) {
      name = line;
      continue;
    }
    if (split.amount) ingredients.push(split);
    else if (/(?:\d+)\s*(?:دقايق|دقائق|دقيقة|minutes|minute|mins)/i.test(line)) steps.push(line);
  }

  if (!name && ingredients.length === 0 && steps.length === 0) return null;
  return { name, ingredients: ingredients.slice(0, 40), steps: steps.slice(0, 30), source: 'text' };
}

function isHeading(line: string, arabic: string[], english: string[]): boolean {
  const trimmed = line.replace(/\s*[:：]\s*$/, '').trim();
  if (arabic.includes(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return english.includes(lower);
}

/** The JSON object a model returns when it structures or translates a recipe. */
export function parseStructuredRecipe(content: string): ParsedRecipe | null {
  const jsonText = extractJson(content);
  if (!jsonText) return null;
  let value: unknown;
  try {
    value = JSON.parse(jsonText);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const name = typeof record.name === 'string' ? cleanText(record.name) : '';
  const ingredients = readIngredients(record.ingredients);
  const steps = readInstructions(record.steps);
  if (!name && ingredients.length === 0 && steps.length === 0) return null;
  const servings = readServings(record.servings ?? record.recipeYield);
  const minutes = readMinutes(record.minutes ?? record.totalTime);
  return {
    name,
    ingredients,
    steps,
    servings,
    minutes,
    source: 'text',
  };
}

function parseJsonLd(html: string, pageUrl?: string): ParsedRecipe | null {
  const found: ParsedRecipe[] = [];
  for (const block of jsonLdBlocks(html)) walkJson(block, found, pageUrl);
  return bestRecipe(found);
}

function jsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const pattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(pattern)) {
    const raw = match[1].trim().replace(/^\uFEFF/, '');
    const parsed = parseLooseJson(raw) ?? parseLooseJson(decode(raw));
    if (parsed != null) blocks.push(parsed);
  }
  return blocks;
}

function parseLooseJson(raw: string): unknown | null {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function walkJson(node: unknown, found: ParsedRecipe[], pageUrl?: string): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((item) => walkJson(item, found, pageUrl));
    return;
  }
  const record = node as Record<string, unknown>;
  if (isRecipeType(record['@type'])) found.push(readRecipeNode(record, pageUrl));
  if (record['@graph']) walkJson(record['@graph'], found, pageUrl);
}

function isRecipeType(value: unknown): boolean {
  const list = Array.isArray(value) ? value : [value];
  return list.some((item) => typeof item === 'string' && /(^|\/)Recipe$/i.test(item.trim()));
}

function readRecipeNode(record: Record<string, unknown>, pageUrl?: string): ParsedRecipe {
  const name = typeof record.name === 'string' ? cleanText(decode(record.name)) : '';
  const ingredients = readIngredients(record.recipeIngredient);
  const steps = readInstructions(record.recipeInstructions);
  const image = readImage(record.image, pageUrl);
  const description = typeof record.description === 'string' ? cleanText(decode(record.description)) : undefined;
  return {
    name,
    ingredients,
    steps,
    servings: readServings(record.recipeYield),
    minutes: readMinutes(record.totalTime) ?? addMinutes(record.cookTime, record.prepTime),
    image,
    description,
    source: 'jsonld',
  };
}

function readIngredients(value: unknown): Array<{ name: string; amount: string }> {
  if (typeof value === 'string') {
    return value
      .split(/\n+/)
      .map((line) => cleanText(decode(stripTags(line))))
      .filter(Boolean)
      .map((name) => ({ name, amount: '' }));
  }
  if (Array.isArray(value)) return value.flatMap((item) => readIngredients(item));
  if (!value || typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  const name = typeof record.name === 'string' ? cleanText(decode(record.name)) : '';
  if (!name) return [];
  const amount = [record.amount, record.unitText]
    .filter((part): part is string => typeof part === 'string')
    .map((part) => cleanText(part))
    .filter(Boolean)
    .join(' ');
  return [{ name, amount }];
}

function readInstructions(value: unknown): string[] {
  if (typeof value === 'string') return textSteps(value);
  if (Array.isArray(value)) return value.flatMap((item) => readInstructions(item));
  if (!value || typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  if (record.itemListElement) return readInstructions(record.itemListElement);
  const text = record.text ?? record.name;
  if (typeof text === 'string') return textSteps(text);
  return [];
}

function textSteps(value: string): string[] {
  if (/<li[\s>]/i.test(value)) {
    return [...value.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
      .map((match) => stripTags(match[1]))
      .filter((step) => step.length > 1);
  }
  const lines = value
    .split(/\n+/)
    .map((line) => cleanText(decode(stripTags(line))))
    .filter((line) => line.length > 1);
  if (lines.length > 1) return lines;
  const cleaned = cleanText(decode(stripTags(value)));
  return cleaned ? [cleaned] : [];
}

function readImage(value: unknown, pageUrl?: string): string | undefined {
  if (typeof value === 'string') return absoluteUrl(decode(value), pageUrl);
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = readImage(item, pageUrl);
      if (url) return url;
    }
    return undefined;
  }
  if (value && typeof value === 'object') {
    const url = (value as { url?: unknown }).url;
    if (typeof url === 'string') return absoluteUrl(decode(url), pageUrl);
  }
  return undefined;
}

function readServings(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) return bounded(value, 1, 40);
  const text = Array.isArray(value) ? value.map(String).join(' ') : typeof value === 'string' ? value : '';
  if (!text) return undefined;
  const match = toWesternDigits(text).match(/(\d+)/);
  return match ? bounded(Number(match[1]), 1, 40) : undefined;
}

function readMinutes(value: unknown): number | undefined {
  if (typeof value === 'number') return bounded(Math.round(value), 1, 600);
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const iso = value.trim().match(/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (iso) {
    const minutes = Number(iso[1] ?? 0) * 24 * 60 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0);
    return bounded(minutes, 1, 600);
  }
  return plainMinutes(value);
}

function addMinutes(cook: unknown, prep: unknown): number | undefined {
  const first = readMinutes(cook);
  const second = readMinutes(prep);
  if (first == null && second == null) return undefined;
  return bounded((first ?? 0) + (second ?? 0), 1, 600);
}

function plainMinutes(value: string): number | undefined {
  const western = toWesternDigits(value);
  const hours = western.match(/(\d+)\s*(?:hours|hour|ساعة|ساعات)/i);
  const mins = western.match(/(\d+)\s*(?:minutes|minute|mins|دقايق|دقائق|دقيقة)/i);
  let total = 0;
  if (hours) total += Number(hours[1]) * 60;
  if (mins) total += Number(mins[1]);
  if (!hours && !mins) {
    const bare = western.match(/^\s*(\d+)\s*$/);
    if (bare) total = Number(bare[1]);
  }
  return bounded(total, 1, 600);
}

function bounded(value: number, min: number, max: number): number | undefined {
  if (!Number.isFinite(value) || value < min || value > max) return undefined;
  return Math.round(value);
}

function parseMicrodata(html: string, pageUrl?: string): ParsedRecipe | null {
  if (!/itemtype=["'][^"']*schema\.org\/Recipe/i.test(html)) return null;
  const name = itempropText(html, 'name') || meta(html, 'og:title');
  const ingredients = itempropAll(html, 'recipeIngredient');
  const steps = itempropAll(html, 'recipeInstructions').flatMap((step) => textSteps(step));
  const yieldText = itempropContent(html, 'recipeYield') || itempropText(html, 'recipeYield');
  const time =
    itempropContent(html, 'totalTime') ||
    itempropContent(html, 'cookTime') ||
    itempropText(html, 'totalTime') ||
    itempropText(html, 'cookTime');
  if (!name && ingredients.length === 0) return null;
  return {
    name,
    ingredients: ingredients.map((line) => ({ name: line, amount: '' })),
    steps,
    servings: readServings(yieldText),
    minutes: readMinutes(time),
    image: absoluteUrl(itempropContent(html, 'image'), pageUrl) || absoluteUrl(meta(html, 'og:image'), pageUrl),
    source: 'microdata',
  };
}

function itempropContent(html: string, prop: string): string {
  const patterns = [
    new RegExp(`<meta[^>]*itemprop=["']${prop}["'][^>]*content=["']([^"']*)["'][^>]*>`, 'i'),
    new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*itemprop=["']${prop}["'][^>]*>`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return decode(match[1]);
  }
  return '';
}

function itempropText(html: string, prop: string): string {
  const content = itempropContent(html, prop);
  if (content) return content;
  const match = html.match(new RegExp(`itemprop=["']${prop}["'][^>]*>([\\s\\S]*?)</`, 'i'));
  return match ? stripTags(match[1]) : '';
}

function itempropAll(html: string, prop: string): string[] {
  const pattern = new RegExp(`itemprop=["']${prop}["'][^>]*>([\\s\\S]*?)</`, 'gi');
  return [...html.matchAll(pattern)].map((match) => stripTags(match[1])).filter((line) => line.length > 1);
}

function parseHeuristic(html: string, pageUrl?: string): ParsedRecipe | null {
  const body = withoutScripts(html);
  const ingredientLines = sectionItems(body, /المكونات|المقادير|ingredients/i);
  const stepLines = sectionItems(body, /طريقة التحضير|الطريقة|الخطوات|instructions|directions|method/i);
  if (ingredientLines.length === 0 && stepLines.length === 0) return null;
  const name = firstHeading(body) || meta(html, 'og:title');
  return {
    name,
    ingredients: ingredientLines.map((line) => ({ name: line, amount: '' })),
    steps: stepLines,
    servings: servingsNear(body),
    minutes: minutesNear(body),
    image: absoluteUrl(meta(html, 'og:image'), pageUrl),
    source: 'heuristic',
  };
}

function sectionItems(html: string, heading: RegExp): string[] {
  const pattern = new RegExp(
    `<h[1-3][^>]*>[^<]{0,80}(?:${heading.source})[^<]{0,80}</h[1-3]>\\s*([\\s\\S]{0,8000}?)(?=<h[1-3]|$)`,
    'i',
  );
  const match = html.match(pattern);
  if (!match) return [];
  return [...match[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((item) => stripTags(item[1]))
    .filter((item) => item.length > 1);
}

function servingsNear(html: string): number | undefined {
  const text = stripTags(html).slice(0, 2500);
  const western = toWesternDigits(text);
  const match =
    western.match(/(?:تكفي|serves|yield)\s*[:：]?\s*(\d+)/i) ||
    western.match(/(\d+)\s*(?:أشخاص|حصص|servings|serving)/i);
  return match ? bounded(Number(match[1]), 1, 40) : undefined;
}

function minutesNear(html: string): number | undefined {
  const text = stripTags(html).slice(0, 2500);
  const match = toWesternDigits(text).match(
    /(?:وقت التحضير|مدة الطبخ|الوقت|prep time|cook time|total time)\s*[:：]?\s*(\d+)\s*(?:دقيقة|دقائق|دقايق|minutes|minute)/i,
  );
  return match ? bounded(Number(match[1]), 1, 600) : undefined;
}

const SITE_NAMES = /^(?:instagram|tiktok|youtube|facebook|twitter|x)$/i;

function parseCaption(html: string, pageUrl?: string): ParsedRecipe | null {
  const title = meta(html, 'og:title') || firstHeading(html);
  const description = meta(html, 'og:description') || meta(html, 'description');
  const shortTitle = title.replace(/\s*[|·–-].*$/, '').trim();
  const loginWall = /log in|sign up|تسجيل الدخول/i.test(`${title} ${description}`) && description.length < 120;
  if (loginWall) return null;
  if (!description && (!shortTitle || SITE_NAMES.test(shortTitle))) return null;
  const name = !shortTitle || SITE_NAMES.test(shortTitle) ? cleanText(description).slice(0, 80) : shortTitle;
  if (!name) return null;
  return {
    name,
    ingredients: [],
    steps: description ? [cleanText(description)] : [],
    image: absoluteUrl(meta(html, 'og:image'), pageUrl),
    description: description || undefined,
    source: 'caption',
  };
}

function bestRecipe(found: ParsedRecipe[]): ParsedRecipe | null {
  const named = found.filter((item) => item.name);
  if (named.length === 0) return null;
  return [...named].sort((a, b) => b.ingredients.length - a.ingredients.length)[0];
}

function firstHeading(html: string): string {
  const match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  return match ? stripTags(match[1]) : '';
}

function meta(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return cleanText(decode(match[1]));
  }
  return '';
}

function absoluteUrl(value: string | undefined, pageUrl?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (pageUrl && trimmed.startsWith('/')) {
    try {
      return new URL(trimmed, pageUrl).toString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function withoutScripts(html: string): string {
  return html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
}

function stripTags(html: string): string {
  return cleanText(decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')));
}

function decode(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_match, digits: string) => {
      const code = Number(digits);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
}

function extractJson(content: string): string | null {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  return candidate.slice(start, end + 1);
}
