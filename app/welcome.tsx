import { useRouter } from 'expo-router';
import { Image, StyleSheet, View } from 'react-native';
import { AppText, Button, Screen } from '../src/components/ui';
import { useApp } from '../src/state/AppProvider';
import { colors, fonts } from '../src/theme';

export default function WelcomeScreen() {
  const router = useRouter();
  const { settings, updateSettings } = useApp();

  async function start() {
    await updateSettings({ ...settings, welcomeSeen: true });
    router.replace('/');
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <Image source={require('../assets/icon.png')} accessibilityLabel="سُفرة" style={styles.mark} />
        <AppText style={styles.title}>سُفرة</AppText>
        <AppText style={styles.line}>السفرة اللي بتجمّع العيلة. منقول لك شو تطبخي من اللي عندك.</AppText>
        <Button label="يلا نبلّش" onPress={() => void start()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: 16,
    paddingTop: 48,
  },
  mark: {
    width: 168,
    height: 168,
    borderRadius: 40,
  },
  title: {
    fontFamily: fonts.heading,
    fontSize: 40,
    lineHeight: 52,
    color: colors.primary,
  },
  line: {
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 26,
    color: colors.muted,
  },
});
