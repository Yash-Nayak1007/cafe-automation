// import type { CapacitorConfig } from '@capacitor/cli';

// const config: CapacitorConfig = {
//   appId: 'com.sujal.cafeautomation',
//   appName: 'Cafe Automation',
//   webDir: 'dist'
// };

// export default config;
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.yourname.cafeautomation',
  appName: 'Cafe Automation',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;