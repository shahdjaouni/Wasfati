import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../src/components/ui';
import { importRecipeFromImage } from '../src/import/fetchRecipe';
import { IMPORT_COPY } from '../src/import/normalizeImported';
import { setPendingImport } from '../src/import/pending';
import { readOnDevice } from '../src/receipt/onDevice';
import { useApp } from '../src/state/AppProvider';

export default function ImportPhotoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings, apiKey, ready } = useApp();
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function capture(source: 'camera' | 'library') {
    if (reading || !ready) return;
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setNotice(source === 'camera' ? 'الكاميرا محتاجة إذن.' : 'الصور محتاجة إذن.');
      return;
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.35, base64: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.35, base64: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (asset.base64 && asset.base64.length > 450_000) {
      setNotice('الصورة كبيرة. جرّب صورة أصغر');
      return;
    }
    const uri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
    setReading(true);
    setNotice(null);
    try {
      const draft = await importRecipeFromImage({
        uri,
        apiKey,
        baseUrl: settings.aiBaseUrl,
        model: settings.aiModel,
        readText: () => readOnDevice(uri),
      });
      setPendingImport(draft);
      router.replace({ pathname: '/recipe/new', params: { import: '1' } });
    } catch {
      setNotice(IMPORT_COPY.photoFail);
      setReading(false);
    }
  }

  return (
    <View style={[styles.camera, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="رجوع" onPress={() => router.back()} style={styles.back}>
        <Feather name="chevron-right" size={22} color="#F4F5F0" />
        <AppText style={styles.backText}>رجوع</AppText>
      </Pressable>
      <AppText style={styles.guide}>صوّري الوصفة: بطاقة أو صفحة أو ورقة مكتوبة أو لقطة شاشة</AppText>
      <View style={styles.frame} />
      {notice ? <AppText style={styles.cameraNote}>{notice}</AppText> : null}
      {reading ? (
        <AppText style={styles.cameraNote}>عم نقرأ الصورة…</AppText>
      ) : null}
      {reading ? <ActivityIndicator color="#F4F5F0" /> : null}
      <View style={styles.shutterRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="من الصور"
          onPress={() => void capture('library')}
          style={styles.gallery}
        >
          <Feather name="image" size={22} color="#F4F5F0" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="صوّري"
          onPress={() => void capture('camera')}
          style={styles.shutter}
        />
      </View>
    </View>
  );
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
    alignSelf: 'flex-start',
    gap: 4,
    minHeight: 44,
  },
  backText: {
    color: '#F4F5F0',
    fontSize: 16,
  },
  guide: {
    color: '#F4F5F0',
    fontSize: 18,
    lineHeight: 28,
    textAlign: 'center',
  },
  frame: {
    flex: 1,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: 'rgba(244,245,240,0.45)',
    marginVertical: 8,
  },
  cameraNote: {
    color: '#F4F5F0',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
  },
  gallery: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(244,245,240,0.4)',
  },
  shutter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F4F5F0',
    borderWidth: 4,
    borderColor: '#2F5D3A',
  },
});
