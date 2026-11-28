import { Feather, FontAwesome } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  chipsForStep,
  clockLabel,
  COOK_COPY,
  deductionSummary,
  dishQuestion,
  RATING_OPTIONS,
  secondsForStep,
  stepHeading,
} from '../cook/cookMode';
import { armStepTimer, playStepChime, silenceStepTimer } from '../cook/stepTimer';
import { useApp } from '../state/AppProvider';
import { fonts, rtl } from '../theme';
import type { CookRating, PantryItem, Recipe } from '../types';
import { AppText } from './ui';

const WAKE = 'cook-mode';

const palette = {
  background: '#18211B',
  card: '#26322A',
  text: '#F4F5F0',
  muted: '#A9B8A6',
  body: '#C6D2C2',
  saffron: '#E8B35C',
  ink: '#2A1C05',
  track: '#3A4A3E',
  line: '#3A4A3E',
  selected: '#2F5D3A',
  selectedLine: '#8DB38A',
  later: '#CFE3C6',
};

export function CookMode({
  recipe,
  pantry,
  onClose,
  onUpdateFridge,
}: {
  recipe: Recipe;
  pantry: readonly PantryItem[];
  onClose: () => void;
  onUpdateFridge: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { rateRecipe } = useApp();
  const steps = recipe.steps.map((step) => step.trim()).filter(Boolean);
  const [index, setIndex] = useState(0);
  const [finished, setFinished] = useState(steps.length === 0);
  const [rating, setRating] = useState<CookRating | null>(recipe.rating ?? null);
  const [left, setLeft] = useState(() => secondsForStep(steps[0] ?? '', recipe.stepSeconds?.[0]));
  const [running, setRunning] = useState(false);
  const alarm = useRef<string | null>(null);
  const leftRef = useRef(left);
  const runToken = useRef(0);
  leftRef.current = left;

  useEffect(() => {
    void activateKeepAwakeAsync(WAKE).catch(() => undefined);
    return () => {
      void deactivateKeepAwake(WAKE).catch(() => undefined);
      void silenceStepTimer(alarm.current);
    };
  }, []);

  function stopAlarm() {
    runToken.current += 1;
    void silenceStepTimer(alarm.current);
    alarm.current = null;
  }

  useEffect(() => {
    if (!running) return undefined;
    const token = runToken.current + 1;
    runToken.current = token;
    const started = leftRef.current;
    const deadline = Date.now() + started * 1000;
    let previous = started;
    void armStepTimer(started, recipe.name).then((id) => {
      if (runToken.current !== token) {
        void silenceStepTimer(id);
        return;
      }
      alarm.current = id;
    });
    const tick = setInterval(() => {
      const remain = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      setLeft(remain);
      if (remain <= 0 && previous > 0) {
        setRunning(false);
        alarm.current = null;
        if (Platform.OS === 'web') playStepChime();
      }
      previous = remain;
    }, 250);
    return () => clearInterval(tick);
  }, [running, recipe.name]);

  function go(next: number) {
    stopAlarm();
    setRunning(false);
    if (next >= steps.length) {
      setFinished(true);
      return;
    }
    const clamped = Math.max(0, next);
    setIndex(clamped);
    setLeft(secondsForStep(steps[clamped] ?? '', recipe.stepSeconds?.[clamped]));
    setFinished(false);
  }

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 28 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx <= -56) goRef.current(indexRef.current + 1);
        else if (gesture.dx >= 56) goRef.current(indexRef.current - 1);
      },
    }),
  ).current;
  const indexRef = useRef(index);
  const goRef = useRef(go);
  indexRef.current = index;
  goRef.current = go;

  const step = steps[index] ?? '';
  const chips = chipsForStep(step, recipe.ingredients);
  const timerSeconds = secondsForStep(step, recipe.stepSeconds?.[index]);
  const summary = deductionSummary(recipe, pantry, recipe.servings);

  async function choose(next: CookRating) {
    setRating(next);
    await rateRecipe(recipe.id, next);
  }

  return (
      <View style={[styles.screen, rtl, { paddingTop: insets.top + 18, paddingBottom: Math.max(insets.bottom, 16) }]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={COOK_COPY.close} onPress={onClose} style={styles.close}>
          <Feather name="x" size={18} color={palette.text} />
        </Pressable>
        <View style={styles.titles}>
          <AppText style={styles.name} numberOfLines={1}>
            {recipe.name}
          </AppText>
          <AppText style={styles.stepLabel}>{stepHeading(index, steps.length, finished)}</AppText>
        </View>
        <View style={styles.awake}>
          <Feather name="sun" size={14} color={palette.muted} />
          <AppText style={styles.awakeText}>{COOK_COPY.awake}</AppText>
        </View>
      </View>

      <View style={styles.bars}>
        {(steps.length > 0 ? steps : ['']).map((_, bar) => (
          <View
            key={bar}
            style={[styles.bar, { backgroundColor: finished || bar <= index ? palette.saffron : palette.track }]}
          />
        ))}
      </View>

      {finished ? (
        <View style={styles.body}>
          <AppText style={styles.finishTitle}>{COOK_COPY.finishTitle}</AppText>
          <AppText style={styles.question}>{dishQuestion(recipe.name)}</AppText>
          <View style={styles.ratings}>
            {RATING_OPTIONS.map((option) => {
              const on = rating === option.id;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => void choose(option.id)}
                  style={[styles.rate, on ? styles.rateOn : styles.rateOff]}
                >
                  <AppText style={styles.rateText}>{option.label}</AppText>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.deduct}>
            <AppText style={styles.deductTitle}>{COOK_COPY.deductTitle}</AppText>
            <AppText style={styles.deductBody}>{summary}</AppText>
          </View>
        </View>
      ) : (
        <View style={styles.body} {...pan.panHandlers}>
          <AppText style={styles.kicker}>{`الخطوة ${index + 1}`}</AppText>
          <AppText style={styles.stepText}>{step}</AppText>
          {chips.length > 0 ? (
            <View style={styles.chips}>
              {chips.map((chip) => (
                <View key={chip} style={styles.chip}>
                  <AppText style={styles.chipText}>{chip}</AppText>
                </View>
              ))}
            </View>
          ) : null}
          {timerSeconds > 0 ? (
            <View style={styles.timer}>
              <View style={styles.timerCopy}>
                <AppText style={styles.timerLabel}>{COOK_COPY.timer}</AppText>
                <View style={styles.clockRow}>
                  <AppText style={styles.clock}>{clockLabel(left)}</AppText>
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={running ? COOK_COPY.pause : COOK_COPY.play}
                onPress={() => {
                  if (running) stopAlarm();
                  setRunning((value) => !value);
                }}
                style={styles.play}
              >
                <FontAwesome name={running ? 'pause' : 'play'} size={26} color={palette.ink} />
              </Pressable>
            </View>
          ) : (
            <View style={styles.spacer} />
          )}
        </View>
      )}

      {finished ? (
        <View style={styles.finishActions}>
          <Pressable accessibilityRole="button" onPress={onUpdateFridge} style={styles.update}>
            <AppText style={styles.updateText}>{COOK_COPY.updateFridge}</AppText>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.later}>
            <AppText style={styles.laterText}>{COOK_COPY.later}</AppText>
          </Pressable>
        </View>
      ) : (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={COOK_COPY.previous}
            onPress={() => go(index - 1)}
            style={[styles.arrow, index === 0 && styles.arrowDim]}
          >
            <Feather name="chevron-right" size={26} color={palette.text} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => go(index + 1)}
            style={styles.next}
          >
            <AppText style={styles.nextText}>{index === steps.length - 1 ? COOK_COPY.done : COOK_COPY.next}</AppText>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    ...rtl,
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titles: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: palette.text,
  },
  stepLabel: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: palette.muted,
  },
  awake: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...rtl,
  },
  awakeText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: palette.muted,
  },
  bars: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 16,
    paddingTop: 14,
    ...rtl,
  },
  bar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  body: {
    flex: 1,
    paddingHorizontal: 24,
  },
  kicker: {
    marginTop: 36,
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
    color: palette.saffron,
  },
  stepText: {
    marginTop: 10,
    fontFamily: fonts.heading,
    fontSize: 30,
    lineHeight: 45,
    color: palette.text,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 20,
    ...rtl,
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: palette.card,
  },
  chipText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: palette.text,
  },
  timer: {
    marginTop: 'auto',
    marginBottom: 20,
    padding: 18,
    borderRadius: 24,
    backgroundColor: palette.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    ...rtl,
  },
  timerCopy: {
    flex: 1,
  },
  timerLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: palette.muted,
  },
  clockRow: {
    marginTop: 2,
    alignItems: 'flex-end',
    ...(Platform.OS === 'web' ? { writingDirection: 'ltr' as const } : { direction: 'ltr' as const }),
  },
  clock: {
    fontFamily: fonts.heading,
    fontSize: 44,
    lineHeight: 56,
    color: palette.text,
    writingDirection: 'ltr',
  },
  play: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: palette.saffron,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: {
    marginTop: 'auto',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 16,
    ...rtl,
  },
  arrow: {
    width: 72,
    height: 72,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowDim: {
    opacity: 0.4,
  },
  next: {
    flex: 1,
    height: 72,
    borderRadius: 22,
    backgroundColor: palette.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextText: {
    fontFamily: fonts.semibold,
    fontSize: 19,
    lineHeight: 28,
    color: palette.background,
  },
  finishTitle: {
    marginTop: 56,
    fontFamily: fonts.heading,
    fontSize: 32,
    lineHeight: 48,
    color: palette.text,
  },
  question: {
    marginTop: 10,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 27,
    color: palette.body,
  },
  ratings: {
    marginTop: 24,
    gap: 10,
  },
  rate: {
    height: 60,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateOff: {
    backgroundColor: palette.card,
    borderColor: palette.card,
  },
  rateOn: {
    backgroundColor: palette.selected,
    borderColor: palette.selectedLine,
  },
  rateText: {
    fontFamily: fonts.semibold,
    fontSize: 17,
    lineHeight: 24,
    color: palette.text,
  },
  deduct: {
    marginTop: 24,
    padding: 16,
    borderRadius: 20,
    backgroundColor: palette.card,
  },
  deductTitle: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
    color: palette.text,
  },
  deductBody: {
    marginTop: 4,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 21,
    color: palette.muted,
  },
  finishActions: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 6,
  },
  update: {
    height: 64,
    borderRadius: 22,
    backgroundColor: palette.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateText: {
    fontFamily: fonts.semibold,
    fontSize: 18,
    lineHeight: 26,
    color: palette.background,
  },
  later: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: palette.later,
  },
});
