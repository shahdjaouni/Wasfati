import { describe, expect, it } from 'vitest';
import { buildWhatsAppUrl, normalizePhone } from './phone';
import { MANUAL_REASON, buildShoppingMessage, mealReason, mergeIntoShopping, remainingLabel } from './shopping';
import { expoWeekday, reminderPhrase, reminderRequest } from './reminder';
import type { ShoppingItem } from '../types';

describe('shopping list', () => {
  it('adds missing ingredients once, even across synonyms', () => {
    let n = 0;
    const existing: ShoppingItem[] = [
      {
        id: 's1',
        name: 'بندورة',
        category: 'vegetables',
        checked: false,
        createdAt: 't',
      },
    ];
    const first = mergeIntoShopping(
      existing,
      [
        { name: 'طماطم', category: 'vegetables' },
        { name: 'حليب', category: 'liquids', amount: 'لتر' },
      ],
      '2026-04-01T00:00:00.000Z',
      () => `new-${++n}`,
    );
    expect(first.added).toBe(1);
    expect(first.items.map((item) => item.name)).toEqual(['بندورة', 'حليب']);

    const second = mergeIntoShopping(first.items, [{ name: 'حليب', category: 'liquids' }], 't', () => 'x');
    expect(second.added).toBe(0);
  });

  it('writes a neat Arabic message and a wa.me link, skipping checked rows', () => {
    const items: ShoppingItem[] = [
      { id: '1', name: 'باذنجان', category: 'vegetables', amount: 'حبة', checked: false, createdAt: 't' },
      { id: '2', name: 'خبز', category: 'staples', checked: true, createdAt: 't' },
    ];
    const message = buildShoppingMessage(items);
    expect(message).toBe('مرحبا، بدي لو سمحت:\n• باذنجان — حبة\nشكراً!');
    expect(message).not.toContain('خبز');

    expect(buildWhatsAppUrl('+966 55 111 2233', message!)).toBe(
      `https://wa.me/966551112233?text=${encodeURIComponent(message!)}`,
    );
    expect(normalizePhone('٠٥٥١١١٢٢٣٣')).toBeNull();
    expect(normalizePhone('+٩٦٦٥٠٠٠٠٠٠٠٠')).toBe('966500000000');
    expect(buildShoppingMessage(items.map((item) => ({ ...item, checked: true })))).toBeNull();
  });

  it('schedules the shopping reminder only when the user asks for it', () => {
    expect(
      reminderRequest({
        whatsappNumber: '',
        reminderEnabled: false,
        reminderHour: 18,
        reminderMinute: 0,
        aiBaseUrl: 'https://api.openai.com/v1',
        aiModel: 'gpt-4o-mini',
        weeklyGoal: 3,
        planDays: [1, 3, 6],
        planPeople: 4,
        planDouble: false,
        reminderWeekday: 4,
      }),
    ).toBeNull();

    expect(
      reminderRequest({
        whatsappNumber: '',
        reminderEnabled: true,
        reminderHour: 26,
        reminderMinute: -4,
        aiBaseUrl: 'https://api.openai.com/v1',
        aiModel: 'gpt-4o-mini',
        weeklyGoal: 3,
        planDays: [1, 3, 6],
        planPeople: 4,
        planDouble: false,
        reminderWeekday: 9,
      }),
    ).toMatchObject({
      hour: 23,
      minute: 0,
      weekday: 4,
      title: 'سُفرة',
      body: 'راجع قائمة المشتريات وأرسلها إلى السوبرماركت',
    });
    expect(expoWeekday(4)).toBe(5);
    expect(reminderPhrase(4, 18, 0)).toBe('ذكّريني الخميس 6:00 م أراجع وأبعت');
  });

  it('names the meal that needs an item, and counts what is still open', () => {
    const today = new Date(2026, 10, 15);
    expect(mealReason('مقلوبة', '2026-11-15', today)).toBe('لمقلوبة اليوم');
    expect(mealReason('كبسة', '2026-11-19', today)).toBe('لكبسة الخميس الجاي');
    expect(remainingLabel(5)).toBe('5 أصناف باقية · لخطة هالأسبوع');
    expect(remainingLabel(1)).toBe('صنف واحد باقي · لخطة هالأسبوع');
    expect(MANUAL_REASON).toBe('أضفتيه إنتِ');
  });
});
