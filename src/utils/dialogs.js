import { Alert, Platform } from 'react-native';

/** Alert, который работает и в браузере (там Alert из RN — пустышка). */
export function notify(title, message) {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}

export function confirm(title, message, okLabel, onOk) {
  if (Platform.OS === 'web') {
    if (window.confirm(message ? `${title}\n\n${message}` : title)) onOk();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Отмена', style: 'cancel' },
    { text: okLabel, style: 'destructive', onPress: onOk },
  ]);
}
