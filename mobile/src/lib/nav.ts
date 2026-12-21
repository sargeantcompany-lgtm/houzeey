import { router, useNavigation } from 'expo-router';
import { useCallback } from 'react';

// Go back, or home when there's nothing to go back to (the screen was opened from a link,
// such as Didit sending the user back after the ID check). Uses the screen's own navigator,
// which knows whether there is a screen behind it.
export function useGoBackOrHome() {
  const navigation = useNavigation();
  return useCallback(() => {
    // canGoBack() can say yes on the web when nothing is behind this screen, so count the screens.
    const state = navigation.getState();
    if (state && state.index > 0) navigation.goBack();
    else router.replace('/');
  }, [navigation]);
}
