'use strict';
// Pure-JS stand-in for discord_utils. The real module is a prebuilt native binary
// (others/discord utils/discord_utils.node) that the explorer build deliberately
// does not load. Names below mirror that binary's exports; everything is a no-op
// that returns a harmless default. Native-only features (game detection, global
// keybinds, process priority) therefore do nothing.
const noop = () => undefined;
module.exports = {
  // window / process helpers
  getAudioPid: () => 0,
  getPidFromWindowHandle: () => 0,
  getWindowHandleFromPid: () => null,
  setForegroundProcess: noop,
  setProcessPriority: noop,
  beforeUnload: noop,
  isSystemDarkMode: () => false,
  shouldDisplayNotifications: () => true,
  // game detection
  setCandidateGamesCallback: noop,
  clearCandidateGamesCallback: noop,
  setObservedGamesCallback: noop,
  setGameCandidateOverrides: noop,
  notifyGameLaunched: noop,
  detectPid: noop,
  undetectPid: noop,
  generateSessionFromPid: noop,
  // input / keybinds
  inputEventRegister: noop,
  inputEventUnregister: noop,
  inputGetRegisteredEvents: () => [],
  inputSetFocused: noop,
  inputCaptureRegisterElement: noop,
  // permissions (macOS in the real module)
  nativePermssionHasAuthorization: () => true,
  nativePermssionRequestAuthorization: () => Promise.resolve(true),
  nativePermissionOpenSettings: noop,
  // diagnostics
  getGPUDriverVersions: async () => ({}),
  submitLiveCrashReport: async () => null,
  _generateLiveMinidump: () => null
};
