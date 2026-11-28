import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, Notice } from '../src/components/ui';
import { ImportError, importRecipeFromUrl } from '../src/import/fetchRecipe';
import { IMPORT_COPY } from '../src/import/normalizeImported';
import { extractUrl } from '../src/import/parseRecipeHtml';
import { setPendingImport } from '../src/import/pending';
import { useApp } from '../src/state/AppProvider';
import { colors, fonts, paragraph, rtl } from '../src/theme';

export default function ImportLinkScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ shared?: string | string[] }>();
  const shared = Array.isArray(params.shared) ? params.shared[0] : params.shared;
  const { settings, apiKey, ready } = useApp();
  const [url, setUrl] = useState(() => sharedText(shared));
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    const text = sharedText(shared);
    const found = text ? extractUrl(text) : null;
    if (!found) return;
    started.current = true;
    setUrl(found);
    void run(found);
  }, [ready, shared]);

  async function run(value: string) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const draft = await importRecipeFromUrl({
        raw: value,
        apiKey,
        baseUrl: settings.aiBaseUrl,
        model: settings.aiModel,
      });
      setPendingImport(draft);
      router.replace({ pathname: '/recipe/new', params: { import: '1' } });
    } catch (error) {
      setNotice(error instanceof ImportError ? error.message : IMPORT_COPY.offline);
      setBusy(false);
    }
  }

  return (
    <View style={[styles.screen, rtl, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }]}>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
        <Feather name="chevron-right" size={20} color={colors.text} />
        <AppText style={styles.backLabel}>وصفاتي</AppText>
      </Pressable>
      <AppText style={styles.title}>استيراد من رابط</AppText>
      <AppText style={styles.lead}>الصقي رابط الوصفة من الموقع، أو من يوتيوب أو إنستغرام أو تيك توك.</AppText>
      <TextInput
        value={url}
        onChangeText={setUrl}
        placeholder="https://"
        placeholderTextColor={colors.faint}
        accessibilityLabel="الرابط"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        editable={!busy}
        style={styles.input}
      />
      {notice ? (
        <View style={styles.notice}>
          <Notice>{notice}</Notice>
        </View>
      ) : null}
      {busy ? <ActivityIndicator color={colors.primary} /> : null}
      <Button label={busy ? 'عم نقرأ الصفحة…' : 'جيبي الوصفة'} disabled={busy || !url.trim()} onPress={() => void run(url)} />
    </View>
  );
}

function sharedText(value: string | undefined): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    gap: 12,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    minHeight: 44,
  },
  backLabel: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 24,
  },
  title: {
    fontFamily: fonts.heading,
    fontSize: 28,
    lineHeight: 38,
  },
  lead: {
    ...paragraph,
    color: colors.muted,
  },
  input: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
    writingDirection: 'ltr',
  },
  notice: {
    marginTop: 4,
  },
});
