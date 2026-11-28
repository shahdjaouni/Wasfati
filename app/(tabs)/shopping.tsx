import { Feather } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText, Notice, Screen } from '../../src/components/ui';
import { buildWhatsAppUrl, normalizePhone } from '../../src/core/phone';
import { reminderPhrase } from '../../src/core/reminder';
import { categoryForName, parsePantryLine } from '../../src/fridge/pantry';
import { settleQuantity } from '../../src/fridge/pieces';
import { namesMatch } from '../../src/core/text';
import {
  MANUAL_REASON,
  SHOPPING_CHIPS,
  buildShoppingMessage,
  remainingLabel,
} from '../../src/core/shopping';
import { syncShoppingReminder } from '../../src/notifications/reminder';
import { useApp } from '../../src/state/AppProvider';
import { colors, fonts, paragraph, rtl } from '../../src/theme';
import { CATEGORIES, type IngredientCategory, type ShoppingItem } from '../../src/types';

const REMINDER_DAYS: { day: number; label: string }[] = [
  { day: 6, label: 'السبت' },
  { day: 0, label: 'الأحد' },
  { day: 1, label: 'الاثنين' },
  { day: 2, label: 'الثلاثاء' },
  { day: 3, label: 'الأربعاء' },
  { day: 4, label: 'الخميس' },
  { day: 5, label: 'الجمعة' },
];

export default function ShoppingScreen() {
  const { shopping, pantry, settings, addShopping, updateShoppingItem, toggleShopping, deleteShopping, clearChecked, addPantryItem, updateSettings } =
    useApp();
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [amountDraft, setAmountDraft] = useState('');
  const [categoryDraft, setCategoryDraft] = useState<IngredientCategory>('staples');
  const [messageOpen, setMessageOpen] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [messageOverride, setMessageOverride] = useState<string | null>(null);
  const [overrideKey, setOverrideKey] = useState('');
  const [reminderOpen, setReminderOpen] = useState(false);
  const [dayDraft, setDayDraft] = useState(settings.reminderWeekday);
  const [hourDraft, setHourDraft] = useState(String(settings.reminderHour));
  const [minuteDraft, setMinuteDraft] = useState(String(settings.reminderMinute));

  const pending = shopping.filter((item) => !item.checked);
  const generated = useMemo(() => buildShoppingMessage(shopping), [shopping]);
  const listKey = pending.map((item) => `${item.id}:${item.name}:${item.amount ?? ''}`).join('|');
  const shownMessage =
    messageOverride && overrideKey === listKey
      ? messageOverride
      : (generated ?? 'مرحبا، بدي لو سمحت:\nشكراً!');
  const rows = useMemo(() => {
    const open = shopping.filter((item) => !item.checked);
    const done = shopping.filter((item) => item.checked);
    return [...open, ...done];
  }, [shopping]);
  const editing = shopping.find((item) => item.id === editId) ?? null;

  async function add() {
    const parsed = parsePantryLine(draft);
    if (!parsed) {
      setNotice(draft.trim() ? 'اكتبي اسم الصنف' : null);
      return;
    }
    const category = categoryForName(parsed.name, 'staples');
    const match = pantry.find((item) => namesMatch(item.name, parsed.name));
    const settled = settleQuantity(parsed.name, parsed.amount, { category, piecesPerKilo: match?.piecesPerKilo });
    const added = await addShopping([
      {
        name: parsed.name,
        amount: settled.amount ?? parsed.amount,
        category,
        reason: MANUAL_REASON,
      },
    ]);
    setDraft('');
    const converted = settled.pieces != null && parsed.amount && !/حبة|حبات|حبت/.test(parsed.amount);
    if (added === 0) setNotice('الصنف موجود في القائمة');
    else setNotice(converted ? `صارت ${settled.amount}` : null);
  }

  function openEdit(item: ShoppingItem) {
    setEditId(item.id);
    setNameDraft(item.name);
    setAmountDraft(item.amount ?? '');
    setCategoryDraft(item.category);
  }

  async function saveEdit() {
    if (!editing) return;
    if (!nameDraft.trim()) {
      setNotice('اكتبي اسم الصنف');
      return;
    }
    await updateShoppingItem(editing.id, {
      name: nameDraft,
      amount: amountDraft,
      category: categoryDraft,
    });
    setEditId(null);
  }

  function openMessage() {
    setPhoneDraft(settings.whatsappNumber);
    setMessageDraft(shownMessage);
    setMessageOpen(true);
  }

  async function saveMessage() {
    if (phoneDraft.trim() && !normalizePhone(phoneDraft)) {
      setNotice('رقم واتساب يحتاج رمز الدولة، مثل +9665xxxxxxx');
      return;
    }
    await updateSettings({ ...settings, whatsappNumber: phoneDraft.trim() });
    const next = messageDraft.trim();
    if (next && next !== (generated ?? '')) {
      setMessageOverride(next);
      setOverrideKey(listKey);
    } else {
      setMessageOverride(null);
    }
    setMessageOpen(false);
  }

  async function send() {
    if (!generated && !messageOverride) {
      setNotice('القائمة فاضية أو كلها منجزة');
      return;
    }
    if (!normalizePhone(settings.whatsappNumber)) {
      setNotice('أضيفي رقم السوبرماركت');
      openMessage();
      return;
    }
    const url = buildWhatsAppUrl(settings.whatsappNumber, shownMessage);
    if (!url) {
      setNotice('رقم واتساب يحتاج رمز الدولة، مثل +9665xxxxxxx');
      openMessage();
      return;
    }
    await Linking.openURL(url);
  }

  async function toggleReminder() {
    const next = { ...settings, reminderEnabled: !settings.reminderEnabled };
    await updateSettings(next);
    const result = await syncShoppingReminder(next);
    if (result.reason === 'denied') setNotice('ما انفتح إذن التنبيه');
    else if (result.reason === 'web' && next.reminderEnabled) setNotice('التذكير يشتغل على الجوال بعد التثبيت');
    else setNotice(null);
  }

  function openReminder() {
    setDayDraft(settings.reminderWeekday);
    setHourDraft(String(settings.reminderHour));
    setMinuteDraft(String(settings.reminderMinute));
    setReminderOpen(true);
  }

  async function saveReminder() {
    const hour = Number(hourDraft);
    const minute = Number(minuteDraft);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
      setNotice('الساعة من 0 إلى 23، والدقائق من 0 إلى 59');
      return;
    }
    const next = { ...settings, reminderWeekday: dayDraft, reminderHour: hour, reminderMinute: minute };
    await updateSettings(next);
    if (next.reminderEnabled) await syncShoppingReminder(next);
    setReminderOpen(false);
  }

  async function moveBought() {
    const bought = shopping.filter((item) => item.checked);
    if (bought.length === 0) {
      setNotice('علّمي اللي اشتريتيه أول');
      return;
    }
    for (const item of bought) {
      await addPantryItem({ name: item.name, category: item.category, amount: item.amount });
    }
    await clearChecked();
    setNotice(bought.length === 1 ? 'نقلت صنف للثلاجة' : `نقلت ${bought.length} أصناف للثلاجة`);
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <View style={styles.header}>
          <AppText style={styles.count}>{remainingLabel(pending.length)}</AppText>
          <AppText style={styles.title}>المشتريات</AppText>
        </View>

        <View style={styles.addRow}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => void add()}
            placeholder="صنف جديد… مثلاً: كيلو لبن"
            placeholderTextColor={colors.faint}
            style={styles.input}
            returnKeyType="done"
          />
          <Pressable accessibilityRole="button" accessibilityLabel="أضيفي الصنف" onPress={() => void add()} style={styles.plus}>
            <Feather name="plus" size={22} color={colors.white} />
          </Pressable>
        </View>

        {notice ? <Notice>{notice}</Notice> : null}

        {rows.length === 0 ? (
          <AppText style={styles.empty}>القائمة فاضية. أضيفي صنف من فوق.</AppText>
        ) : (
          <View style={styles.card}>
            {rows.map((item, index) => {
              const chip = SHOPPING_CHIPS[item.category];
              return (
                <View key={item.id} style={[styles.row, index < rows.length - 1 && styles.rowLine]}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: item.checked }}
                    accessibilityLabel={item.name}
                    onPress={() => void toggleShopping(item.id)}
                    style={[styles.box, item.checked && styles.boxOn]}
                  >
                    {item.checked ? <Feather name="check" size={14} color={colors.white} /> : null}
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`تعديل ${item.name}`} onPress={() => openEdit(item)} style={styles.copy}>
                    <AppText style={[styles.itemName, item.checked && styles.struck]}>
                      {item.name}
                      {item.amount ? <AppText style={styles.qty}> — {item.amount}</AppText> : null}
                    </AppText>
                    <AppText style={styles.reason}>{item.reason || MANUAL_REASON}</AppText>
                  </Pressable>
                  <View style={[styles.chip, { backgroundColor: chip.background }]}>
                    <AppText style={[styles.chipText, { color: chip.color }]}>{chip.label}</AppText>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <AppText style={styles.section}>الرسالة للسوبرماركت</AppText>
        <View style={styles.messageCard}>
          <View style={styles.bubble}>
            <AppText style={styles.message}>{shownMessage}</AppText>
          </View>
          <View style={styles.messageFoot}>
            <AppText style={styles.to}>
              إلى: السوبرماركت · {settings.whatsappNumber.trim() || 'أضيفي الرقم'}
            </AppText>
            <Pressable accessibilityRole="button" onPress={openMessage} style={styles.editLink}>
              <AppText style={styles.editLinkText}>تعديل</AppText>
            </Pressable>
          </View>
        </View>

        <View style={styles.reminder}>
          <Feather name="bell" size={20} color={colors.text} />
          <Pressable accessibilityRole="button" accessibilityLabel="وقت التذكير" onPress={openReminder} style={styles.reminderCopy}>
            <AppText style={styles.reminderText}>
              {reminderPhrase(settings.reminderWeekday, settings.reminderHour, settings.reminderMinute)}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: settings.reminderEnabled }}
            onPress={() => void toggleReminder()}
            style={[styles.switch, settings.reminderEnabled && styles.switchOn]}
          >
            <View style={[styles.knob, settings.reminderEnabled && styles.knobOn]} />
          </Pressable>
        </View>

        <Pressable accessibilityRole="button" onPress={() => void send()} style={styles.whatsapp}>
          <Feather name="message-circle" size={20} color={colors.white} />
          <AppText style={styles.whatsappText}>افتحي الرسالة بواتساب</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void moveBought()} style={styles.bought}>
          <AppText style={styles.boughtText}>اشتريتهم؟ انقليهم للثلاجة</AppText>
        </Pressable>
        <AppText style={styles.footnote}>الرسالة بتنفتح جاهزة، وإنتِ اللي بتضغطي إرسال.</AppText>
      </View>

      <Modal visible={editing != null} transparent animationType="fade" onRequestClose={() => setEditId(null)}>
        <Pressable style={styles.scrim} onPress={() => setEditId(null)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <AppText style={styles.sheetTitle}>تعديل الصنف</AppText>
            <TextInput value={nameDraft} onChangeText={setNameDraft} placeholder="الاسم" placeholderTextColor={colors.faint} style={styles.sheetInput} />
            <TextInput
              value={amountDraft}
              onChangeText={setAmountDraft}
              placeholder="الكمية، مثلاً: كيلو"
              placeholderTextColor={colors.faint}
              style={styles.sheetInput}
            />
            <View style={styles.chips}>
              {CATEGORIES.map((category) => {
                const selected = categoryDraft === category;
                return (
                  <Pressable key={category} onPress={() => setCategoryDraft(category)} style={[styles.choice, selected && styles.choiceOn]}>
                    <AppText style={[styles.choiceText, selected && styles.choiceTextOn]}>{SHOPPING_CHIPS[category].label}</AppText>
                  </Pressable>
                );
              })}
            </View>
            <Pressable style={styles.sheetSave} onPress={() => void saveEdit()}>
              <AppText style={styles.sheetSaveText}>حفظ</AppText>
            </Pressable>
            {editing ? (
              <Pressable
                style={styles.sheetAction}
                onPress={() => {
                  const id = editing.id;
                  setEditId(null);
                  void deleteShopping(id);
                }}
              >
                <AppText style={styles.sheetDelete}>حذف</AppText>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={messageOpen} transparent animationType="fade" onRequestClose={() => setMessageOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setMessageOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <AppText style={styles.sheetTitle}>الرسالة</AppText>
            <TextInput
              value={phoneDraft}
              onChangeText={setPhoneDraft}
              placeholder="+9627xxxxxxx"
              placeholderTextColor={colors.faint}
              keyboardType="phone-pad"
              style={styles.sheetInput}
            />
            <TextInput
              value={messageDraft}
              onChangeText={setMessageDraft}
              multiline
              placeholder="نص الرسالة"
              placeholderTextColor={colors.faint}
              style={[styles.sheetInput, styles.sheetMultiline]}
            />
            <Pressable style={styles.sheetSave} onPress={() => void saveMessage()}>
              <AppText style={styles.sheetSaveText}>حفظ</AppText>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={reminderOpen} transparent animationType="fade" onRequestClose={() => setReminderOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setReminderOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <AppText style={styles.sheetTitle}>التذكير</AppText>
            <View style={styles.chips}>
              {REMINDER_DAYS.map((day) => {
                const selected = dayDraft === day.day;
                return (
                  <Pressable key={day.day} onPress={() => setDayDraft(day.day)} style={[styles.choice, selected && styles.choiceOn]}>
                    <AppText style={[styles.choiceText, selected && styles.choiceTextOn]}>{day.label}</AppText>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.clock}>
              <TextInput
                value={hourDraft}
                onChangeText={setHourDraft}
                keyboardType="number-pad"
                placeholder="الساعة"
                placeholderTextColor={colors.faint}
                style={[styles.sheetInput, styles.clockInput]}
              />
              <TextInput
                value={minuteDraft}
                onChangeText={setMinuteDraft}
                keyboardType="number-pad"
                placeholder="الدقائق"
                placeholderTextColor={colors.faint}
                style={[styles.sheetInput, styles.clockInput]}
              />
            </View>
            <Pressable style={styles.sheetSave} onPress={() => void saveReminder()}>
              <AppText style={styles.sheetSaveText}>حفظ</AppText>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    ...rtl,
  },
  header: {
    gap: 2,
  },
  count: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },
  title: {
    fontFamily: fonts.heading,
    fontSize: 28,
    lineHeight: 38,
    color: colors.text,
  },
  addRow: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    ...rtl,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    ...paragraph,
  },
  plus: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  empty: {
    marginTop: 16,
    color: colors.muted,
    fontSize: 15,
    lineHeight: 24,
  },
  card: {
    marginTop: 16,
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    minHeight: 64,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...rtl,
  },
  rowLine: {
    borderBottomWidth: 1,
    borderBottomColor: '#EEF0E8',
  },
  box: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#A9B6A3',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  boxOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemName: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  qty: {
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.muted,
  },
  struck: {
    color: '#7E8A80',
    textDecorationLine: 'line-through',
  },
  reason: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  chip: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 999,
    flexShrink: 0,
  },
  chipText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 16,
  },
  section: {
    marginTop: 22,
    marginBottom: 8,
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
    color: '#4A554C',
  },
  messageCard: {
    padding: 14,
    borderRadius: 20,
    backgroundColor: '#E9ECE3',
  },
  bubble: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  message: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 25,
    color: colors.text,
  },
  messageFoot: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    ...rtl,
  },
  to: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    color: '#4A554C',
  },
  editLink: {
    minHeight: 44,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editLinkText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 20,
    color: colors.primary,
  },
  reminder: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...rtl,
  },
  reminderCopy: {
    flex: 1,
    minWidth: 0,
  },
  reminderText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 22,
    color: colors.text,
  },
  switch: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E1E4DA',
    padding: 3,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexShrink: 0,
    ...rtl,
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
  knobOn: {},
  whatsapp: {
    marginTop: 16,
    height: 54,
    borderRadius: 16,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...rtl,
  },
  whatsappText: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.white,
  },
  bought: {
    marginTop: 8,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CBD5C5',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boughtText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  footnote: {
    marginTop: 8,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
  },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(28, 38, 31, 0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 8,
  },
  sheetTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
    marginBottom: 4,
  },
  sheetInput: {
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
    ...paragraph,
  },
  sheetMultiline: {
    height: 140,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    ...rtl,
  },
  choice: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceOn: {
    backgroundColor: colors.soft,
    borderColor: colors.primary,
  },
  choiceText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  choiceTextOn: {
    fontFamily: fonts.semibold,
    color: colors.primaryDark,
  },
  clock: {
    flexDirection: 'row',
    gap: 8,
    ...rtl,
  },
  clockInput: {
    flex: 1,
  },
  sheetSave: {
    marginTop: 4,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetSaveText: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.white,
  },
  sheetAction: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  sheetDelete: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 24,
    color: '#8A3A2A',
  },
});
