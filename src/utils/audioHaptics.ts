// Unified audio, tactile haptics, Calm Anchor voice guidance, and Soothing Sanctuary barrel

export {
  triggerDeviceHaptics,
  playCrownClick,
  playTapTick,
  playConfirmChime,
  playBreathCue,
  playPanicAnchorBell,
} from './audio/hapticSfx';

export {
  setAnchorVoicePreset,
  primeVoiceAudio,
  prefetchCalmAnchorCues,
  speakCalmAnchor,
  previewAnchorVoice,
  stopSpeech,
  type AnchorVoicePreset,
} from './audio/voiceTtsClient';

export {
  startSanctuaryAudio,
  setSanctuaryVolume,
  stopSanctuaryAudio,
} from './audio/sanctuarySynth';
