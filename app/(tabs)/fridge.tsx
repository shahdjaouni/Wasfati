import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText, Notice, Screen } from '../../src/components/ui';
import { defaultPiecesPerKilo, sanitizeRate, settleQuantity } from '../../src/fridge/pieces';
import {
  categoryForName,
  fridgeGroups,
  parsePantryLine,
  useSoonNote,
  type FridgeTab,
} from '../../src/fridge/pantry';
import { recipeMatchesListFilter } from '../../src/recipes/recipes';
import { useApp } from '../../src/state/AppProvider';
import { colors, fonts, paragraph, rtl } from '../../src/theme';
import { CATEGORIES, CATEGORY_LABELS, type IngredientCategory, type PantryItem } from '../../src/types';

function readyPhrase(count: number): string {
  if (count === 1) return 'وصفة واحدة';
  if (count === 2) return 'وصفتين';
  return `${count} وصفات`;
}

const TABS: { id: FridgeTab; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'vegetables', label: 'خضار' },
  { id: 'staples', label: 'مونة' },
  { id: 'spices', label: 'بهارات' },
  { id: 'liquids', label: 'سوائل' },
];

export default function FridgeScreen() {
  const router = useRouter();
  const { recipes, pantry, addPantryItem, updatePantryItem, deletePantryItem, addShopping } = useApp();
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<FridgeTab>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [mode, setMode] = useState<'actions' | 'name' | 'amount' | 'category'>('actions');
  const [nameDraft, setNameDraft] = useState('');
  const [amountDraft, setAmountDraft] = useState('');
  const [rateDraft, setRateDraft] = useState('');

  const readyCount = useMemo(
    () => recipes.filter((recipe) => recipeMatchesListFilter(recipe, pantry, 'ready')).length,
    [recipes, pantry],
  );
  const groups = useMemo(() => fridgeGroups(pantry, filter), [pantry, filter]);
  const menuItem = pantry.find((item) => item.id === menuId) ?? null;

  function openMenu(item: PantryItem) {
    setMenuId(item.id);
    setMode('actions');
    setNameDraft(item.name);
    setAmountDraft(item.amount ?? '');
    setRateDraft(item.piecesPerKilo ? String(item.piecesPerKilo) : '');
  }

  async function saveName() {
    if (!menuItem) return;
    if (!nameDraft.trim()) {
      setNotice('اكتبي اسم الصنف');
      return;
    }
    await updatePantryItem(menuItem.id, { name: nameDraft });
    setMenuId(null);
  }

  async function add() {
    const parsed = parsePantryLine(draft);
    if (!parsed) {
      setNotice(draft.trim() ? 'اكتبي اسم الصنف' : null);
      return;
    }
    const fallback: IngredientCategory = filter === 'all' ? 'vegetables' : filter;
    const category = categoryForName(parsed.name, fallback);
    const settled = settleQuantity(parsed.name, parsed.amount, { category });
    await addPantryItem({
      name: parsed.name,
      category,
      amount: parsed.amount,
    });
    setDraft('');
    const converted = settled.pieces != null && parsed.amount && !/حبة|حبات|حبت/.test(parsed.amount);
    setNotice(converted ? `صارت ${settled.amount}` : null);
  }

  async function saveAmount() {
    if (!menuItem) return;
    const rate = rateDraft.trim();
    if (rate && sanitizeRate(rate) == null) {
      setNotice('الكيلو كم حبة؟ اكتبي رقم، مثل 4');
      return;
    }
    await updatePantryItem(menuItem.id, {
      amount: amountDraft,
      piecesPerKilo: rate ? sanitizeRate(rate) : null,
    });
    setMenuId(null);
  }

  async function chooseCategory(category: IngredientCategory) {
    if (!menuItem) return;
    await updatePantryItem(menuItem.id, { category });
    setMenuId(null);
  }

  async function remove(item: PantryItem) {
    setMenuId(null);
    await deletePantryItem(item.id);
  }

  async function moveToShopping(item: PantryItem) {
    setMenuId(null);
    const added = await addShopping([
      { name: item.name, category: item.category, amount: item.amount, reason: 'من الثلاجة' },
    ]);
    await deletePantryItem(item.id);
    setNotice(added > 0 ? 'نقلتها للمشتريات' : 'كانت على قائمة المشتريات، وشلتها من الثلاجة');
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <View style={styles.header}>
          <AppText style={styles.count}>{pantry.length} صنف عندك</AppText>
          <AppText style={styles.title}>ثلاجتي</AppText>
        </View>

        <View style={styles.addRow}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => void add()}
            placeholder="أضيفي صنف… مثلاً: 2 كيلو بندورة"
            placeholderTextColor={colors.faint}
            style={styles.input}
            returnKeyType="done"
          />
          <Pressable accessibilityRole="button" accessibilityLabel="أضيفي الصنف" onPress={() => void add()} style={styles.plus}>
            <Feather name="plus" size={22} color={colors.white} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="صوّري الفاتورة وأضيفي كل شي مرة وحدة"
          onPress={() => router.push('/receipt')}
          style={styles.receipt}
        >
          <Feather name="camera" size={18} color={colors.primaryDark} />
          <AppText style={styles.receiptText}>صوّري الفاتورة وأضيفي كل شي مرة وحدة</AppText>
        </Pressable>

        {notice ? <Notice>{notice}</Notice> : null}

        <View style={styles.tabs}>
          {TABS.map((tab) => {
            const selected = filter === tab.id;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setFilter(tab.id)}
                style={[styles.tab, selected && styles.tabOn]}
              >
                <AppText style={[styles.tabText, selected && styles.tabTextOn]}>{tab.label}</AppText>
              </Pressable>
            );
          })}
        </View>

        {readyCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/recipes', params: { filter: 'ready', readyAt: String(Date.now()) } })
            }
            style={styles.banner}
          >
            <Feather name="star" size={16} color={colors.primaryDark} />
            <AppText style={styles.bannerText}>
              عندك كل مكونات <AppText style={styles.bannerStrong}>{readyPhrase(readyCount)}</AppText> من وصفاتك
            </AppText>
            <AppText style={styles.bannerLink}>شوفيها</AppText>
            <Feather name="chevron-left" size={16} color={colors.primaryDark} />
          </Pressable>
        ) : null}

        {pantry.length === 0 ? (
          <AppText style={styles.empty}>الثلاجة فاضية. أضيفي أول صنف من فوق.</AppText>
        ) : (
          groups.map((group) => (
            <View key={group.category} style={styles.group}>
              <AppText style={styles.groupTitle}>{group.label}</AppText>
              {group.items.length === 0 ? (
                <AppText style={styles.empty}>ما في أصناف بهالقسم.</AppText>
              ) : (
                <View style={styles.card}>
                  {group.items.map((item, index) => {
                    const note = useSoonNote(item.addedAt);
                    return (
                      <View key={item.id} style={[styles.row, index < group.items.length - 1 && styles.rowLine]}>
                        <View style={[styles.dot, note ? styles.dotSoon : styles.dotFresh]} />
                        <View style={styles.nameBlock}>
                          <AppText style={styles.name}>{item.name}</AppText>
                          {note ? <AppText style={styles.note}>{note}</AppText> : null}
                        </View>
                        {item.amount ? <AppText style={styles.qty}>{item.amount}</AppText> : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`خيارات ${item.name}`}
                          onPress={() => openMenu(item)}
                          style={styles.more}
                        >
                          <Feather name="more-vertical" size={18} color={colors.muted} />
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          ))
        )}
      </View>

      <Modal visible={menuItem != null} transparent animationType="fade" onRequestClose={() => setMenuId(null)}>
        <Pressable style={styles.scrim} onPress={() => setMenuId(null)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            {menuItem && mode === 'actions' ? (
              <>
                <AppText style={styles.sheetTitle}>{menuItem.name}</AppText>
                <Pressable style={styles.sheetAction} onPress={() => setMode('name')}>
                  <AppText style={styles.sheetActionText}>تعديل الاسم</AppText>
                </Pressable>
                <Pressable style={styles.sheetAction} onPress={() => setMode('amount')}>
                  <AppText style={styles.sheetActionText}>تعديل الكمية</AppText>
                </Pressable>
                <Pressable style={styles.sheetAction} onPress={() => setMode('category')}>
                  <AppText style={styles.sheetActionText}>تغيير التصنيف</AppText>
                </Pressable>
                <Pressable style={styles.sheetAction} onPress={() => void moveToShopping(menuItem)}>
                  <AppText style={styles.sheetActionText}>انقليها للمشتريات</AppText>
                </Pressable>
                <Pressable style={styles.sheetAction} onPress={() => void remove(menuItem)}>
                  <AppText style={styles.sheetDelete}>حذف</AppText>
                </Pressable>
              </>
            ) : null}
            {menuItem && mode === 'name' ? (
              <>
                <AppText style={styles.sheetTitle}>الاسم</AppText>
                <TextInput
                  value={nameDraft}
                  onChangeText={setNameDraft}
                  placeholder="اسم الصنف"
                  placeholderTextColor={colors.faint}
                  style={styles.sheetInput}
                  autoFocus
                />
                <Pressable style={styles.sheetSave} onPress={() => void saveName()}>
                  <AppText style={styles.sheetSaveText}>حفظ</AppText>
                </Pressable>
              </>
            ) : null}
            {menuItem && mode === 'amount' ? (
              <>
                <AppText style={styles.sheetTitle}>الكمية</AppText>
                <TextInput
                  value={amountDraft}
                  onChangeText={setAmountDraft}
                  placeholder="مثلاً: 2 كيلو أو 8 حبات"
                  placeholderTextColor={colors.faint}
                  style={styles.sheetInput}
                  autoFocus
                />
                <AppText style={styles.rateLabel}>الكيلو كم حبة؟</AppText>
                <TextInput
                  value={rateDraft}
                  onChangeText={setRateDraft}
                  placeholder={
                    defaultPiecesPerKilo(menuItem.name, menuItem.category)
                      ? `الافتراضي ${defaultPiecesPerKilo(menuItem.name, menuItem.category)}`
                      : 'اتركيها فاضية إذا ما إلها حبات'
                  }
                  placeholderTextColor={colors.faint}
                  keyboardType="decimal-pad"
                  style={styles.sheetInput}
                />
                <AppText style={styles.rateHint}>حبة وسط. العدد الحالي يبقى، والكيلو الجاي ينحسب على هالرقم.</AppText>
                <Pressable style={styles.sheetSave} onPress={() => void saveAmount()}>
                  <AppText style={styles.sheetSaveText}>حفظ</AppText>
                </Pressable>
              </>
            ) : null}
            {menuItem && mode === 'category' ? (
              <>
                <AppText style={styles.sheetTitle}>التصنيف</AppText>
                {CATEGORIES.map((category) => {
                  const selected = menuItem.category === category;
                  return (
                    <Pressable
                      key={category}
                      style={[styles.sheetAction, selected && styles.sheetActionOn]}
                      onPress={() => void chooseCategory(category)}
                    >
                      <AppText style={[styles.sheetActionText, selected && styles.sheetActionTextOn]}>
                        {CATEGORY_LABELS[category]}
                      </AppText>
                    </Pressable>
                  );
                })}
              </>
            ) : null}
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
    fontSize: 14,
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
  receipt: {
    marginTop: 8,
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#A9B6A3',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    ...rtl,
  },
  receiptText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.primaryDark,
  },
  tabs: {
    marginTop: 16,
    flexDirection: 'row',
    backgroundColor: '#E9ECE3',
    borderRadius: 16,
    padding: 4,
    ...rtl,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: {
    backgroundColor: colors.white,
  },
  tabText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  tabTextOn: {
    fontFamily: fonts.semibold,
  },
  banner: {
    marginTop: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.soft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    ...rtl,
  },
  bannerText: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 22,
    color: colors.primaryDark,
  },
  bannerStrong: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 22,
    color: colors.primaryDark,
  },
  bannerLink: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 22,
    color: colors.primaryDark,
  },
  empty: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 15,
    lineHeight: 24,
  },
  group: {
    marginTop: 20,
  },
  groupTitle: {
    marginBottom: 8,
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
    color: '#4A554C',
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    minHeight: 60,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...rtl,
  },
  rowLine: {
    borderBottomWidth: 1,
    borderBottomColor: '#EEF0E8',
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  dotSoon: {
    backgroundColor: colors.saffron,
  },
  dotFresh: {
    backgroundColor: '#8DB38A',
  },
  nameBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  note: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 18,
    color: '#8A5A12',
  },
  qty: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: '#4A554C',
  },
  more: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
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
    paddingBottom: Platform.OS === 'web' ? 96 : 28,
    gap: 4,
  },
  sheetTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
    marginBottom: 8,
  },
  sheetAction: {
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  sheetActionOn: {
    backgroundColor: colors.soft,
  },
  sheetActionText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
  },
  sheetActionTextOn: {
    fontFamily: fonts.semibold,
    color: colors.primaryDark,
  },
  sheetDelete: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 24,
    color: '#8A3A2A',
  },
  rateLabel: {
    marginTop: 8,
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 22,
  },
  rateHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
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
  sheetSave: {
    marginTop: 8,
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
});
