import { Platform } from 'react-native';
import { chatCompletionsUrl } from '../ai/client';
import { readOnDevice } from './onDevice';

/**
 * Read a receipt photo.
 * Arabic is not in Google ML Kit's on-device models, so the phone uses the
 * cook's own vision-capable key when she saved one. The browser uses
 * Tesseract (Arabic + English) loaded on demand. Either path can return
 * an empty string; the review screen still lets her add the lines by hand.
 */
export async function recognizeReceipt(options: {
  uri: string;
  apiKey?: string | null;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ text: string; engine: 'ai' | 'tesseract' | 'none' }> {
  if (options.apiKey?.trim()) {
    try {
      const text = await recognizeWithKey(options);
      if (text.trim()) return { text, engine: 'ai' };
    } catch {
      // Fall through to the on-device reader.
    }
  }
  if (Platform.OS === 'web') {
    try {
      const text = await readOnDevice(options.uri);
      if (text.trim()) return { text, engine: 'tesseract' };
    } catch {
      return { text: '', engine: 'none' };
    }
  }
  return { text: '', engine: 'none' };
}

async function recognizeWithKey(options: {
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
        {
          role: 'system',
          content:
            'اقرئي فاتورة المشتريات. أعيدي كل صنف في سطر: الاسم ثم الكمية والوحدة. تجاهلي الأسعار والمجموع والأكياس والمنظفات. لا تضيفي شرحاً.',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'أصناف الفاتورة، سطر لكل صنف.' },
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
