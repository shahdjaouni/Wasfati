import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText, BackButton, Field, Notice, Screen } from '../src/components/ui';
import { pickRecipesBackup, shareRecipesBackup } from '../src/data/backup';
import { normalizePhone } from '../src/core/phone';
import { formatArabicClock } from '../src/core/reminder';
import { SHORT_DAYS, WEEKDAYS } from '../src/home/today';
import { syncShoppingReminder } from '../src/notifications/reminder';
import { FREQUENCY_CHOICES, applyFrequency, togglePlanDay } from '../src/plan/plan';
import { useApp } from '../src/state/AppProvider';
import { ALLERGENS, ALLERGEN_LABELS, type Allergen, type Settings } from '../src/types';
import { colors, fonts, rtl } from '../src/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const { ready, settings, apiKey, recipes, updateSettings, saveSettings, resetSamples, clearContent, replaceRecipes } = useApp();
  const [key, setKey] = useState(apiKey ?? '');
  const [baseUrl, setBaseUrl] = useState(settings.aiBaseUrl);
  const [advanced, setAdvanced] = useState(false);
  const [dislike, setDislike] = useState('');
  const [phone, setPhone] = useState(settings.whatsappNumber);
  const [dayOpen, setDayOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [hour, setHour] = useState(String(settings.reminderHour));
  const [minute, setMinute] = useState(String(settings.reminderMinute));
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'reset' | 'clear' | null>(null);

  useEffect(() => {
    if (!ready) return;
    setKey(apiKey ?? '');
    setBaseUrl(settings.aiBaseUrl);
    setPhone(settings.whatsappNumber);
    setHour(String(settings.reminderHour));
    setMinute(String(settings.reminderMinute));
  }, [ready, apiKey, settings.aiBaseUrl, settings.whatsappNumber, settings.reminderHour, settings.reminderMinute]);

  async function patch(next: Settings) {
    await updateSettings(next);
  }

  async function saveKey() {
    if (baseUrl.trim() && !isHttpUrl(baseUrl)) {
      setNotice('رابط المزود يجب أن يبدأ بـ http أو https');
      return;
    }
    await saveSettings({ ...settings, aiBaseUrl: baseUrl.trim() || settings.aiBaseUrl }, key);
    setNotice('انحفظ المفتاح بمخزن الجهاز الآمن.');
  }

  async function savePhone() {
    if (phone.trim() && !normalizePhone(phone)) {
      setNotice('اكتبي رقم واتساب مع رمز الدولة، مثل +962 7X XXX XXXX');
      return;
    }
    await patch({ ...settings, whatsappNumber: phone.trim() });
    setNotice(null);
  }

  async function toggleReminder() {
    const next = { ...settings, reminderEnabled: !settings.reminderEnabled };
    await patch(next);
    const result = await syncShoppingReminder(next);
    if (result.reason === 'denied') setNotice('ما انفتح إذن التنبيه');
    else if (result.reason === 'web' && next.reminderEnabled) setNotice('التذكير يشتغل على الجوال بعد التثبيت');
    else setNotice(null);
  }

  async function saveClock() {
    const reminderHour = Number(hour);
    const reminderMinute = Number(minute);
    if (!Number.isInteger(reminderHour) || reminderHour < 0 || reminderHour > 23) {
      setNotice('الساعة من 0 إلى 23');
      return;
    }
    if (!Number.isInteger(reminderMinute) || reminderMinute < 0 || reminderMinute > 59) {
      setNotice('الدقائق من 0 إلى 59');
      return;
    }
    const next = { ...settings, reminderHour, reminderMinute };
    await patch(next);
    if (next.reminderEnabled) await syncShoppingReminder(next);
    setTimeOpen(false);
    setNotice(null);
  }

  function addDislike() {
    const name = dislike.trim();
    if (!name || settings.dislikes.includes(name)) {
      setDislike('');
      return;
    }
    void patch({ ...settings, dislikes: [...settings.dislikes, name].slice(0, 20) });
    setDislike('');
  }

  function toggleAllergen(allergen: Allergen) {
    const has = settings.allergens.includes(allergen);
    void patch({
      ...settings,
      allergens: has ? settings.allergens.filter((item) => item !== allergen) : [...settings.allergens, allergen],
    });
  }

  async function exportRecipes() {
    await shareRecipesBackup(recipes);
    setNotice(recipes.length === 0 ? 'الملف فاضي، ما في وصفات محفوظة.' : 'جهّزنا نسخة الوصفات.');
  }

  async function importRecipes() {
    const incoming = await pickRecipesBackup();
    if (incoming === 'cancel') return;
    if (!incoming) {
      setNotice('الملف مش نسخة وصفات من سُفرة.');
      return;
    }
    await replaceRecipes(incoming);
    setNotice(incoming.length === 1 ? 'رجّعنا وصفة واحدة.' : `رجّعنا ${incoming.length} وصفات.`);
  }

  return (
    <Screen>
      <BackButton onPress={() => router.back()} />
      <AppText style={styles.title}>الإعدادات</AppText>

      {notice ? <Notice>{notice}</Notice> : null}

      <View style={styles.card}>
        <AppText style={styles.section}>خطة الطبخ</AppText>
        <AppText style={styles.label}>كم مرة بالأسبوع</AppText>
        <View style={styles.chips}>
          {FREQUENCY_CHOICES.map((choice) => {
            const selected = settings.weeklyGoal === choice.goal;
            return (
              <Pressable
                key={choice.goal}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => void patch({ ...settings, ...applyFrequency(choice.goal) })}
                style={[styles.chip, selected && styles.chipOn]}
              >
                <AppText style={[styles.chipText, selected && styles.chipTextOn]}>{choice.label}</AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText style={styles.label}>أيام الطبخ</AppText>
        <View style={styles.chips}>
          {SHORT_DAYS.map((label, index) => {
            const selected = settings.planDays.includes(index);
            return (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => void patch({ ...settings, ...togglePlanDay(settings.planDays, index) })}
                style={[styles.chip, selected && styles.chipOn]}
              >
                <AppText style={[styles.chipText, selected && styles.chipTextOn]}>{label}</AppText>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.row}>
          <AppText style={styles.label}>عدد الأشخاص</AppText>
          <View style={styles.stepper}>
            <Pressable accessibilityRole="button" accessibilityLabel="أقل" onPress={() => void patch({ ...settings, planPeople: Math.max(1, settings.planPeople - 1) })} style={styles.step}>
              <AppText style={styles.stepText}>−</AppText>
            </Pressable>
            <AppText style={styles.people}>{settings.planPeople}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="أكثر" onPress={() => void patch({ ...settings, planPeople: Math.min(12, settings.planPeople + 1) })} style={styles.step}>
              <AppText style={styles.stepText}>+</AppText>
            </Pressable>
          </View>
        </View>
        <AppText style={styles.label}>الأسبوع بيبلش</AppText>
        <View style={styles.chips}>
          {SHORT_DAYS.map((label, index) => {
            const selected = settings.weekStartsOn === index;
            return (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => void patch({ ...settings, weekStartsOn: index })}
                style={[styles.chip, selected && styles.chipOn]}
              >
                <AppText style={[styles.chipText, selected && styles.chipTextOn]}>{label}</AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <AppText style={styles.section}>أكلنا</AppText>
        <Toggle
          title="نباتي"
          hint="بدون لحمة ولا دجاج"
          on={settings.vegetarian}
          onPress={() => void patch({ ...settings, vegetarian: !settings.vegetarian })}
        />
        <Toggle
          title="أكل خفيف"
          hint="قلي أقل، دهون أقل"
          on={settings.lightMeals}
          onPress={() => void patch({ ...settings, lightMeals: !settings.lightMeals })}
        />
        <AppText style={styles.label}>حساسية</AppText>
        <View style={styles.chips}>
          {ALLERGENS.map((allergen) => {
            const selected = settings.allergens.includes(allergen);
            return (
              <Pressable
                key={allergen}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => toggleAllergen(allergen)}
                style={[styles.chip, selected && styles.chipOn]}
              >
                <AppText style={[styles.chipText, selected && styles.chipTextOn]}>{ALLERGEN_LABELS[allergen]}</AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText style={styles.label}>أكلات ما بنحبها</AppText>
        <View style={styles.dislikeRow}>
          <TextInput
            value={dislike}
            onChangeText={setDislike}
            onSubmitEditing={addDislike}
            placeholder="مثلاً: بامية"
            placeholderTextColor={colors.faint}
            style={styles.input}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="أضيفي" onPress={addDislike} style={styles.add}>
            <AppText style={styles.addText}>أضيفي</AppText>
          </Pressable>
        </View>
        <View style={styles.chips}>
          {settings.dislikes.map((name) => (
            <Pressable key={name} accessibilityRole="button" accessibilityLabel={`شيلي ${name}`} onPress={() => void patch({ ...settings, dislikes: settings.dislikes.filter((item) => item !== name) })} style={styles.chip}>
              <AppText style={styles.chipText}>{name} ×</AppText>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <AppText style={styles.section}>اقتراحات الذكاء الاصطناعي</AppText>
        <Toggle
          title="اقترحي من الموجود بس"
          hint="بدون مكونات ناقصة"
          on={settings.onHandOnly}
          onPress={() => void patch({ ...settings, onHandOnly: !settings.onHandOnly })}
        />
        <Pressable accessibilityRole="button" onPress={() => setAdvanced((open) => !open)} style={styles.advanced}>
          <AppText style={styles.advancedText}>{advanced ? '▴' : '▾'} متقدم: استعملي حسابك الخاص</AppText>
        </Pressable>
        {advanced ? (
          <View style={styles.advancedBody}>
            <AppText style={styles.help}>الاقتراحات شغّالة بدون أي إعداد. هاد بس إذا بدك تربطي حسابك بخدمة ذكاء اصطناعي.</AppText>
            <Field label="رابط المزود" value={baseUrl} onChangeText={setBaseUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://api.openai.com/v1" onEndEditing={() => void saveKey()} />
            <Field label="المفتاح" value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="sk-…" onEndEditing={() => void saveKey()} />
            <AppText style={styles.help}>بينحفظ بمخزن الجهاز الآمن.</AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <AppText style={styles.section}>السوبرماركت</AppText>
        <Field
          label="رقم واتساب"
          value={phone}
          onChangeText={setPhone}
          onEndEditing={() => void savePhone()}
          keyboardType="phone-pad"
          placeholder="+962 7X XXX XXXX"
          style={styles.phone}
        />
        <Toggle title="تذكير المشتريات" hint="تنبيه لتراجعي القائمة وتبعتيها" on={settings.reminderEnabled} onPress={() => void toggleReminder()} />
        {settings.reminderEnabled ? (
          <View style={styles.when}>
            <Pressable accessibilityRole="button" onPress={() => setDayOpen((open) => !open)} style={styles.whenCard}>
              <AppText style={styles.whenLabel}>اليوم</AppText>
              <AppText style={styles.whenValue}>{WEEKDAYS[settings.reminderWeekday] ?? 'الخميس'}</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setTimeOpen((open) => !open)} style={styles.whenCard}>
              <AppText style={styles.whenLabel}>الساعة</AppText>
              <AppText style={styles.whenValue}>{formatArabicClock(settings.reminderHour, settings.reminderMinute)}</AppText>
            </Pressable>
          </View>
        ) : null}
        {dayOpen && settings.reminderEnabled ? (
          <View style={styles.chips}>
            {WEEKDAYS.map((label, index) => {
              const selected = settings.reminderWeekday === index;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    const next = { ...settings, reminderWeekday: index };
                    void patch(next).then(() => syncShoppingReminder(next));
                    setDayOpen(false);
                  }}
                  style={[styles.chip, selected && styles.chipOn]}
                >
                  <AppText style={[styles.chipText, selected && styles.chipTextOn]}>{label}</AppText>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {timeOpen && settings.reminderEnabled ? (
          <View style={styles.clock}>
            <View style={styles.grow}>
              <Field label="الساعة" value={hour} onChangeText={setHour} keyboardType="number-pad" />
            </View>
            <View style={styles.grow}>
              <Field label="الدقائق" value={minute} onChangeText={setMinute} keyboardType="number-pad" />
            </View>
            <Pressable accessibilityRole="button" onPress={() => void saveClock()} style={styles.add}>
              <AppText style={styles.addText}>احفظي</AppText>
            </Pressable>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <AppText style={styles.section}>البيانات</AppText>
        <Pressable accessibilityRole="button" onPress={() => void exportRecipes()} style={styles.link}>
          <AppText style={styles.linkText}>نسخة احتياطية للوصفات</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void importRecipes()} style={styles.link}>
          <AppText style={styles.linkText}>رجّعي النسخة</AppText>
        </Pressable>
        {confirm === 'reset' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void resetSamples();
              setConfirm(null);
              setNotice('رجّعنا الوصفات الأمثلة.');
            }}
            style={styles.link}
          >
            <AppText style={styles.linkText}>تأكيد: رجّعي الوصفات الأمثلة</AppText>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setConfirm('reset')} style={styles.link}>
            <AppText style={styles.linkText}>رجّعي الوصفات الأمثلة</AppText>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void patch({ ...settings, welcomeSeen: false });
            router.push('/welcome');
          }}
          style={styles.link}
        >
          <AppText style={styles.linkText}>شوفي شاشة الترحيب من جديد</AppText>
        </Pressable>
        {confirm === 'clear' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void clearContent();
              setConfirm(null);
              setNotice('انمسحت الوصفات والثلاجة والمشتريات.');
            }}
            style={styles.link}
          >
            <AppText style={styles.danger}>تأكيد: امسحي كل البيانات</AppText>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setConfirm('clear')} style={styles.link}>
            <AppText style={styles.danger}>امسحي كل البيانات</AppText>
          </Pressable>
        )}
      </View>

      <AppText style={styles.footer}>سُفرة · الإصدار 1.2.0</AppText>
    </Screen>
  );
}

function Toggle({ title, hint, on, onPress }: { title: string; hint: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} onPress={onPress} style={styles.toggle}>
      <View style={styles.toggleCopy}>
        <AppText style={styles.toggleTitle}>{title}</AppText>
        <AppText style={styles.help}>{hint}</AppText>
      </View>
      <View style={[styles.switch, on && styles.switchOn]}>
        <View style={styles.knob} />
      </View>
    </Pressable>
  );
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const styles = StyleSheet.create({
  title: {
    fontFamily: fonts.heading,
    fontSize: 32,
    lineHeight: 44,
    color: colors.text,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 16,
    gap: 12,
    ...rtl,
  },
  section: {
    fontFamily: fonts.heading,
    fontSize: 18,
    lineHeight: 28,
    color: colors.text,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 22,
    color: colors.muted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    ...rtl,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 22,
    color: colors.text,
  },
  chipTextOn: {
    color: colors.white,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...rtl,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...rtl,
  },
  step: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontFamily: fonts.semibold,
    fontSize: 20,
    lineHeight: 26,
  },
  people: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 28,
    minWidth: 24,
    textAlign: 'center',
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...rtl,
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
  },
  help: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  switch: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#C9CFC3',
    padding: 3,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  switchOn: {
    backgroundColor: colors.primary,
    justifyContent: 'flex-start',
  },
  knob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.white,
  },
  dislikeRow: {
    flexDirection: 'row',
    gap: 8,
    ...rtl,
  },
  phone: {
    writingDirection: 'ltr',
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  add: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: {
    fontFamily: fonts.semibold,
    color: colors.white,
    fontSize: 14,
  },
  advanced: {
    minHeight: 40,
    justifyContent: 'center',
  },
  advancedText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 24,
    color: colors.primaryDark,
  },
  advancedBody: {
    gap: 8,
  },
  when: {
    flexDirection: 'row',
    gap: 8,
    ...rtl,
  },
  whenCard: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: colors.background,
    padding: 12,
    gap: 4,
  },
  whenLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.muted,
  },
  whenValue: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
  },
  clock: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    ...rtl,
  },
  grow: {
    flex: 1,
  },
  link: {
    minHeight: 44,
    justifyContent: 'center',
  },
  linkText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
  },
  danger: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
    color: '#A33B32',
  },
  footer: {
    color: colors.faint,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
    alignSelf: 'center',
  },
});
