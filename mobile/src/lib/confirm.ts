import { Alert, Platform } from 'react-native';

// "Are you sure?" with an OK and a Cancel button. The phone's own dialog on iOS and Android,
// the browser's in the web preview (where Alert does nothing).
export function confirmAction(title: string, message: string | undefined, okText: string, destructive = false): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.([title, message].filter(Boolean).join('\n\n')) ?? false);
  return new Promise(resolve => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}
