// xcool runtime configuration.
// The only value you normally need to change is contentBase.
window.XCOOL_CONFIG = {
  name: "xcool",
  version: "1.0.0",
  // Absolute URL of the published content folder (the one containing
  // manifest.json and pack.json). Leave empty to auto-detect GitHub Pages
  // deployments, or to stay fully bundled/offline.
  // Example: "https://yourname.github.io/xcool/content"
  contentBase: "",
  // Check for a newer content pack shortly after launch.
  checkOnLaunch: true,
  // How often to re-check while the app stays open (ms).
  checkIntervalMs: 6 * 60 * 60 * 1000,
  // Days of activity shown on the progress screen.
  activityDays: 7
};
