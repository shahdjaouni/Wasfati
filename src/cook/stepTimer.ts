import { Platform } from 'react-native';
import { COOK_COPY } from './cookMode';

/** Schedule the chime for when the step timer ends, including if she leaves the screen. */
export async function armStepTimer(seconds: number, recipeName: string): Promise<string | null> {
  if (seconds <= 0 || Platform.OS === 'web') {
    if (Platform.OS === 'web' && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => undefined);
    }
    return null;
  }

  let Notifications: typeof import('expo-notifications');
  try {
    Notifications = await import('expo-notifications');
  } catch {
    return null;
  }

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: notification.request.content.data?.kind === 'step-timer',
      shouldSetBadge: false,
    }),
  });

  const permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') {
    const asked = await Notifications.requestPermissionsAsync();
    if (asked.status !== 'granted') return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('cook-timer', {
      name: 'مؤقت الطبخ',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
  }

  return Notifications.scheduleNotificationAsync({
    content: {
      title: COOK_COPY.timerDone,
      body: recipeName,
      sound: 'default',
      data: { kind: 'step-timer' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(1, Math.round(seconds)),
      channelId: 'cook-timer',
    },
  });
}

export async function silenceStepTimer(id: string | null): Promise<void> {
  if (!id || Platform.OS === 'web') return;
  try {
    const Notifications = await import('expo-notifications');
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // The chime already fired, or notifications are unavailable.
  }
}

/** A short tone for the browser, where a scheduled notification does not keep running. */
export function playStepChime(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      const context = new Ctx();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.05, context.currentTime);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.35);
      oscillator.onended = () => void context.close();
    }
  } catch {
    // Autoplay can block the tone until she taps again.
  }
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(COOK_COPY.timerDone);
    }
  } catch {
    // The browser blocked the banner. The tone already played.
  }
}
