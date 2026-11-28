import { ALLERGENS, defaultSettings, type Allergen, type Settings } from '../types';
import { clampClock, clampWeekday } from '../core/reminder';
import { presetDays } from '../plan/plan';

export function sanitizeSettings(settings: Partial<Settings> | undefined): Settings {
  const source = settings ?? {};
  const clock = clampClock(Number(source.reminderHour), Number(source.reminderMinute));
  const reminderWeekday = clampWeekday(Number(source.reminderWeekday));
  const base = typeof source.aiBaseUrl === 'string' && source.aiBaseUrl.trim()
    ? source.aiBaseUrl.trim()
    : defaultSettings().aiBaseUrl;
  const model = typeof source.aiModel === 'string' && source.aiModel.trim()
    ? source.aiModel.trim()
    : defaultSettings().aiModel;
  const goal = Number(source.weeklyGoal);
  const weeklyGoal = Number.isInteger(goal) && goal >= 1 && goal <= 7 ? goal : 3;
  const rawDays = Array.isArray(source.planDays) ? source.planDays : [];
  const planDays = [...new Set(rawDays.map(Number))]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b);
  const people = Number(source.planPeople);
  const weekStartsOn = Number(source.weekStartsOn);
  const allergens = Array.isArray(source.allergens)
    ? [...new Set(source.allergens.filter((item): item is Allergen => ALLERGENS.includes(item as Allergen)))]
    : [];
  const dislikes = Array.isArray(source.dislikes)
    ? [...new Set(source.dislikes.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean))].slice(0, 20)
    : [];
  return {
    whatsappNumber: typeof source.whatsappNumber === 'string' ? source.whatsappNumber.trim() : '',
    reminderEnabled: Boolean(source.reminderEnabled),
    reminderHour: clock.hour,
    reminderMinute: clock.minute,
    reminderWeekday,
    aiBaseUrl: base,
    aiModel: model,
    weeklyGoal,
    planDays: planDays.length === weeklyGoal ? planDays : presetDays(weeklyGoal),
    planPeople: Number.isInteger(people) && people >= 1 && people <= 12 ? people : 4,
    planDouble: source.planDouble === true,
    weekStartsOn: Number.isInteger(weekStartsOn) && weekStartsOn >= 0 && weekStartsOn <= 6 ? weekStartsOn : 0,
    vegetarian: source.vegetarian === true,
    lightMeals: source.lightMeals === true,
    allergens,
    dislikes,
    onHandOnly: source.onHandOnly === true,
    welcomeSeen: source.welcomeSeen === false ? false : true,
  };
}
