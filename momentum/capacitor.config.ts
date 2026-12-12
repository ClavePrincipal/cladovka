import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.momentum.parkour',
  appName: 'Momentum',
  webDir: 'dist',
  backgroundColor: '#0b0d14',
  ios: {
    contentInset: 'never',
    scrollEnabled: false,
  },
  android: {
    backgroundColor: '#0b0d14',
  },
  plugins: {
    // Core plugin: full-screen game, safe-area insets exposed through env(safe-area-inset-*)
    SystemBars: {
      hidden: true,
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
