import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import {
  commitCooking,
  describeCookLine,
  planCooking,
  wantsShopping,
  type CookCommit,
  type CookLine,
} from '../fridge/pieces';
import { peopleLabel } from '../plan/plan';
import type { PantryItem, Recipe } from '../types';
import { colors, fonts, paragraph, rtl } from '../theme';
import { AppText } from './ui';

export function CookSheet({
  recipe,
  pantry,
  visible,
  onClose,
  onConfirm,
}: {
  recipe: Recipe;
  pantry: readonly PantryItem[];
  visible: boolean;
  onClose: () => void;
  onConfirm: (result: CookCommit) => void;
}) {
  const [people, setPeople] = useState(recipe.servings ?? 0);
  const [lines, setLines] = useState<CookLine[]>([]);
  const [shops, setShops] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setPeople(recipe.servings ?? 0);
  }, [recipe.id, recipe.servings]);

  useEffect(() => {
    if (!visible) return;
    const next = planCooking(recipe, pantry, people || recipe.servings);
    setLines(next);
    const checked: Record<string, boolean> = {};
    for (const line of next) {
      if (wantsShopping(line)) checked[line.key] = true;
    }
    setShops(checked);
  }, [visible, recipe, pantry, people]);

  function setDeduct(key: string, value: string) {
    const deduct = Number(value.replace(/[^\d]/g, ''));
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, deduct: Number.isFinite(deduct) ? deduct : 0 } : line)),
    );
  }

  const shopCount = lines.filter((line) => shops[line.key]).length;
  const willDeduct = lines.some((line) => line.kind !== 'note' && line.pantryId && line.deduct > 0);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
          <AppText style={styles.title}>طبختها</AppText>
          <AppText style={styles.subtitle}>بنخصم من الثلاجة. عدّلي الكمية قبل التأكيد.</AppText>

          {recipe.servings ? (
            <View style={styles.people}>
              <AppText style={styles.peopleLabel}>لكم شخص؟</AppText>
              <View style={styles.stepper}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="أقل"
                  onPress={() => setPeople((count) => Math.max(1, (count || recipe.servings || 1) - 1))}
                  style={styles.step}
                >
                  <AppText style={styles.stepText}>−</AppText>
                </Pressable>
                <AppText style={styles.peopleValue}>{peopleLabel(people || recipe.servings)}</AppText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="أكثر"
                  onPress={() => setPeople((count) => Math.min(24, (count || recipe.servings || 1) + 1))}
                  style={styles.step}
                >
                  <AppText style={styles.stepText}>+</AppText>
                </Pressable>
              </View>
            </View>
          ) : null}

          {lines.length === 0 ? <AppText style={styles.note}>ما في مكونات لنخصمها.</AppText> : null}

          {lines.map((line) => {
            const copy = describeCookLine(line);
            const editable = line.kind !== 'note' && !line.missing;
            return (
              <View key={line.key} style={styles.row}>
                <View style={styles.copy}>
                  <AppText style={styles.name}>{line.name}</AppText>
                  {copy.status === 'ok' || copy.status === 'low' || copy.status === 'out' ? (
                    <AppText style={styles.meta}>
                      {copy.before} ← {copy.after}
                      {copy.hint ? ` · ${copy.hint}` : ''}
                    </AppText>
                  ) : (
                    <AppText style={styles.meta}>
                      {copy.before}
                      {line.shoppingAmount ? ` · ${line.shoppingAmount}` : ''}
                    </AppText>
                  )}
                </View>
                {editable ? (
                  <View style={styles.deduct}>
                    <TextInput
                      value={String(line.deduct)}
                      onChangeText={(value) => setDeduct(line.key, value)}
                      keyboardType="number-pad"
                      accessibilityLabel={`كم نخصم من ${line.name}`}
                      style={styles.input}
                    />
                    <AppText style={styles.unit}>{line.kind === 'grams' ? 'غرام' : 'نخصم'}</AppText>
                  </View>
                ) : null}
                {wantsShopping(line) ? (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: shops[line.key] === true }}
                    onPress={() => setShops((current) => ({ ...current, [line.key]: !current[line.key] }))}
                    style={styles.check}
                  >
                    <View style={[styles.box, shops[line.key] && styles.boxOn]}>
                      {shops[line.key] ? <AppText style={styles.tick}>✓</AppText> : null}
                    </View>
                    <AppText style={styles.checkText}>للمشتريات</AppText>
                  </Pressable>
                ) : null}
              </View>
            );
          })}

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              onConfirm(
                commitCooking(
                  lines,
                  lines.filter((line) => shops[line.key] && wantsShopping(line)).map((line) => line.key),
                ),
              )
            }
            style={styles.save}
          >
            <AppText style={styles.saveText}>
              {willDeduct || shopCount > 0 ? 'خصمي وسجّلي الطبخة' : 'سجّلي إني طبختها'}
            </AppText>
          </Pressable>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(28, 38, 31, 0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    ...rtl,
  },
  sheetBody: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 8,
  },
  title: {
    fontFamily: fonts.heading,
    fontSize: 22,
    lineHeight: 32,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 22,
    color: colors.muted,
  },
  people: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...rtl,
  },
  peopleLabel: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    ...rtl,
  },
  step: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontFamily: fonts.semibold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.primaryDark,
  },
  peopleValue: {
    minWidth: 72,
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
  },
  note: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  row: {
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#EEF0E8',
    gap: 6,
  },
  copy: {
    gap: 2,
  },
  name: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
  },
  meta: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  deduct: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    ...rtl,
  },
  input: {
    width: 88,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.text,
    ...paragraph,
  },
  unit: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
    ...rtl,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#A9B6A3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tick: {
    color: colors.white,
    fontSize: 14,
    lineHeight: 18,
  },
  checkText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.primaryDark,
  },
  save: {
    marginTop: 8,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.white,
  },
});
