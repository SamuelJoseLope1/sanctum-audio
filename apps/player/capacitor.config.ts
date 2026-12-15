import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sanctumaudio.player',
  appName: 'Sanctum Player',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
