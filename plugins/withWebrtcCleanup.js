// react-native-webrtc ships a MediaProjectionService (screen sharing, foregroundServiceType=mediaProjection).
// Wamapp never shares the screen, and a mediaProjection FGS type triggers Google Play foreground-service
// declarations. Remove it from the merged manifest.
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withWebrtcCleanup(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$['xmlns:tools'] = manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
    const app = manifest.application && manifest.application[0];
    if (app) {
      app.service = app.service || [];
      const name = 'com.oney.WebRTCModule.MediaProjectionService';
      if (!app.service.some((s) => s.$ && s.$['android:name'] === name)) {
        app.service.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
      }
    }
    return cfg;
  });
};
