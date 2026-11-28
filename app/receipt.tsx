import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, CategoryChips } from '../src/components/ui';
import { CATEGORY_LABELS, createId, type IngredientCategory } from '../src/types';
import {
  NON_FOOD_NOTE,
  addCountLabel,
  matchShopping,
  parseReceiptText,
  readCountLabel,
  shoppingBanner,
  type ParsedReceiptItem,
} from '../src/receipt/parseReceipt';
import { recognizeReceipt } from '../src/receipt/recognize';
import { useApp } from '../src/state/AppProvider';
import { colors, fonts, rtl } from '../src/theme';

interface DraftLine extends ParsedReceiptItem {
  id: string;
  checked: boolean;
  shoppingId?: string;
}

export default function ReceiptScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { shopping, settings, apiKey, applyReceipt } = useApp();
  const [stage, setStage] = useState<'camera' | 'review'>('camera');
  const [reading, setReading] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [ignored, setIgnored] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const checked = lines.filter((line) => line.checked && line.name.trim());
  const matched = lines.filter((line) => line.checked && line.shoppingId).length;
  const banner = shoppingBanner(matched);

  async function capture(source: 'camera' | 'library') {
    const permission =
      source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setNotice(source === 'camera' ? 'الكاميرا محتاجة إذن.' : 'الصور محتاجة إذن.');
      return;
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (result.canceled || !result.assets[0]) return;
    setReading(true);
    setNotice(null);
    const recognized = await recognizeReceipt({
      uri: result.assets[0].uri,
      apiKey,
      baseUrl: settings.aiBaseUrl,
      model: settings.aiModel,
    });
    const parsed = parseReceiptText(recognized.text);
    setIgnored(parsed.ignoredNonFood);
    setLines(parsed.items.map((item) => toDraft(item, shopping)));
    setStage('review');
    setReading(false);
    if (!recognized.text.trim()) {
      setNotice('ما قدرنا نقرأ الصورة من الجهاز. أضيفي الأصناف، أو حطي مفتاحك في الإعدادات.');
    }
  }

  function update(id: string, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch, unsure: false } : line)));
  }

  function addBlank() {
    const id = createId();
    setLines((current) => [
      ...current,
      { id, name: '', amount: '', category: 'staples', unsure: false, raw: '', checked: true },
    ]);
    setEditing(id);
  }

  async function confirm() {
    if (checked.length === 0 || saving) return;
    setSaving(true);
    await applyReceipt(
      checked.map((line) => ({ name: line.name, amount: line.amount, category: line.category })),
      checked.flatMap((line) => (line.shoppingId ? [line.shoppingId] : [])),
    );
    router.back();
  }

  const countLabel = useMemo(() => addCountLabel(checked.length), [checked.length]);

  if (stage === 'camera') {
    return (
      <View style={[styles.camera, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="رجوع" onPress={() => router.back()} style={styles.back}>
          <Feather name="chevron-right" size={22} color="#F4F5F0" />
          <AppText style={styles.backText}>رجوع</AppText>
        </Pressable>
        <AppText style={styles.guide}>خلّي الفاتورة كلها جوّا الإطار</AppText>
        <View style={styles.frame} />
        {notice ? <AppText style={styles.cameraNote}>{notice}</AppText> : null}
        {reading ? <ActivityIndicator color="#F4F5F0" /> : null}
        <View style={styles.shutterRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="من الصور" onPress={() => void capture('library')} style={styles.gallery}>
            <Feather name="image" size={22} color="#F4F5F0" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="صوّري" onPress={() => void capture('camera')} style={styles.shutter} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.review, { paddingTop: insets.top + 8 }]}>
      <ScrollView style={styles.scroller} contentContainerStyle={styles.reviewScroll} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" accessibilityLabel="رجوع" onPress={() => setStage('camera')} style={styles.reviewBack}>
          <Feather name="chevron-right" size={22} color={colors.text} />
          <AppText style={styles.reviewBackText}>رجوع</AppText>
        </Pressable>
        <AppText style={styles.read}>{readCountLabel(lines.length)}</AppText>
        <AppText style={styles.sub}>راجعيهم قبل ما ينضافوا للثلاجة</AppText>
        {banner ? (
          <View style={styles.banner}>
            <AppText style={styles.bannerText}>{banner}</AppText>
          </View>
        ) : null}
        {notice ? <AppText style={styles.note}>{notice}</AppText> : null}
        <View style={styles.rows}>
          {lines.map((line) => {
            const open = editing === line.id;
            return (
              <View key={line.id} style={[styles.row, line.unsure && styles.unsure]}>
                <View style={styles.rowMain}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: line.checked }}
                    onPress={() => update(line.id, { checked: !line.checked })}
                    style={[styles.box, line.checked && styles.boxOn]}
                  >
                    {line.checked ? <Feather name="check" size={14} color={colors.white} /> : null}
                  </Pressable>
                  <View style={styles.rowCopy}>
                    <AppText style={styles.itemName}>
                      {line.name || 'صنف جديد'}
                      {line.amount ? ` — ${line.amount}` : ''}
                    </AppText>
                    {line.shoppingId ? <AppText style={styles.was}>كان بالمشتريات</AppText> : null}
                    {line.unsure && line.raw ? <AppText style={styles.ask}>{`مكتوب «${line.raw}» بالفاتورة، صح؟`}</AppText> : null}
                  </View>
                  <View style={styles.shelf}>
                    <AppText style={styles.shelfText}>{CATEGORY_LABELS[line.category]}</AppText>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="تعديل" onPress={() => setEditing(open ? null : line.id)} hitSlop={8}>
                    <Feather name="edit-2" size={16} color={colors.muted} />
                  </Pressable>
                </View>
                {open ? (
                  <View style={styles.edit}>
                    <TextInput value={line.name} onChangeText={(name) => update(line.id, { name })} placeholder="الاسم" placeholderTextColor={colors.faint} style={styles.editInput} />
                    <TextInput value={line.amount} onChangeText={(amount) => update(line.id, { amount })} placeholder="الكمية" placeholderTextColor={colors.faint} style={styles.editInput} />
                    <CategoryChips value={line.category} onChange={(category: IngredientCategory) => update(line.id, { category })} />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
        <Pressable accessibilityRole="button" onPress={addBlank} style={styles.add}>
          <AppText style={styles.addText}>+ صنف ما انقرأ</AppText>
        </Pressable>
        {ignored ? <AppText style={styles.ignored}>{NON_FOOD_NOTE}</AppText> : null}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Button label={countLabel} onPress={() => void confirm()} disabled={checked.length === 0 || saving} />
      </View>
    </View>
  );
}

function toDraft(item: ParsedReceiptItem, shopping: Parameters<typeof matchShopping>[1]): DraftLine {
  const hit = matchShopping(item.name, shopping);
  return { ...item, id: createId(), checked: true, shoppingId: hit?.id };
}

const styles = StyleSheet.create({
  camera: {
    flex: 1,
    backgroundColor: '#121814',
    paddingHorizontal: 20,
    gap: 16,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    ...rtl,
  },
  backText: {
    color: '#F4F5F0',
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  guide: {
    color: '#F4F5F0',
    fontFamily: fonts.semibold,
    fontSize: 18,
    lineHeight: 28,
  },
  frame: {
    flex: 1,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#E8B35C',
    marginVertical: 8,
  },
  cameraNote: {
    color: '#F4F5F0',
    fontSize: 14,
    lineHeight: 22,
  },
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    ...rtl,
  },
  gallery: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F4F5F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.white,
    borderWidth: 6,
    borderColor: '#C9CFC3',
  },
  review: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroller: {
    flex: 1,
  },
  reviewScroll: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 10,
  },
  reviewBack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    ...rtl,
  },
  reviewBackText: {
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  read: {
    fontFamily: fonts.heading,
    fontSize: 28,
    lineHeight: 38,
  },
  sub: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 24,
  },
  banner: {
    backgroundColor: '#E1EADC',
    borderRadius: 16,
    padding: 12,
  },
  bannerText: {
    color: colors.primaryDark,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 22,
  },
  note: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  rows: {
    gap: 8,
  },
  row: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 12,
    gap: 10,
  },
  unsure: {
    backgroundColor: '#FDF5E6',
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    ...rtl,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: {
    backgroundColor: colors.primary,
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
  },
  was: {
    color: colors.primary,
    fontSize: 12,
    lineHeight: 18,
  },
  ask: {
    color: colors.saffronInk,
    fontSize: 12,
    lineHeight: 18,
  },
  shelf: {
    backgroundColor: colors.background,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  shelfText: {
    fontSize: 12,
    color: colors.muted,
  },
  edit: {
    gap: 8,
  },
  editInput: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.white,
  },
  add: {
    minHeight: 40,
    justifyContent: 'center',
  },
  addText: {
    color: colors.primary,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  ignored: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: colors.background,
  },
});
