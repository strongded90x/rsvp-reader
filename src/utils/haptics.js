// Обёртка над expo-haptics — не падает, если пакет недоступен (например, в web).
let Haptics = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
  Haptics = require('expo-haptics');
} catch {
  Haptics = null;
}

export function hapticTap() {
  if (!Haptics) return;
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {}
}

export function hapticBump() {
  if (!Haptics) return;
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  } catch {}
}

export function hapticSuccess() {
  if (!Haptics) return;
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {}
}

export function hapticWarn() {
  if (!Haptics) return;
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  } catch {}
}
