import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export const isNative = Capacitor.isNativePlatform();

export type HapticKind = 'light' | 'medium' | 'heavy' | 'select' | 'success' | 'error';

/** Thin, throttled wrapper over the Capacitor Haptics plugin (falls back to vibrate on the web). */
export class HapticsOut {
  enabled = true;
  private last = 0;

  play(kind: HapticKind): void {
    if (!this.enabled) return;
    const now = performance.now();
    // never buzz more than ~25 times a second; it turns into mush
    if (now - this.last < 40 && kind !== 'error' && kind !== 'success') return;
    this.last = now;
    if (!isNative) {
      if (kind === 'heavy' || kind === 'error') navigator.vibrate?.(kind === 'error' ? [30, 40, 60] : 25);
      return;
    }
    switch (kind) {
      case 'light':
        void Haptics.impact({ style: ImpactStyle.Light });
        break;
      case 'medium':
        void Haptics.impact({ style: ImpactStyle.Medium });
        break;
      case 'heavy':
        void Haptics.impact({ style: ImpactStyle.Heavy });
        break;
      case 'select':
        void Haptics.selectionChanged();
        break;
      case 'success':
        void Haptics.notification({ type: NotificationType.Success });
        break;
      case 'error':
        void Haptics.notification({ type: NotificationType.Error });
        break;
    }
  }
}

export interface NativeHooks {
  onBack: () => void;
  onPause: () => void;
  onResume: () => void;
}

/** Leave the app (Android back button on the main menu). */
export function exitApp(): void {
  if (isNative) void App.exitApp();
}

/** Full-screen, Android back button, pause when the app goes to the background. */
export function initNative(h: NativeHooks): void {
  document.addEventListener('visibilitychange', () => (document.hidden ? h.onPause() : h.onResume()));
  if (!isNative) return;
  void App.addListener('backButton', () => h.onBack());
  void App.addListener('appStateChange', ({ isActive }) => (isActive ? h.onResume() : h.onPause()));
}
