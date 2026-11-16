/**
 * KaraokeAudioEngine — Enhanced OOPS (Out-Of-Phase Stereo) DSP Engine
 * 
 * Provides real-time client-side vocal cancellation with zero server resources.
 * 
 * Key engineering features:
 * 1. Mid-Side Phase Inversion: Cancels mono center-panned lead vocals (L - R).
 * 2. Crossover Bass Preservation: Preserves kick drum and basslines (< 180Hz)
 *    so the rhythm section remains punchy and full.
 * 3. Smooth Crossfade: 250ms linear gain ramp prevents audio popping/clicking.
 * 4. Makeup Gain: Compensates for acoustic energy loss when center channel is cancelled.
 */
export class KaraokeAudioEngine {
  constructor(audioElement) {
    this.audioElement = audioElement;
    this.audioCtx = null;
    this.sourceNode = null;
    this.dryGain = null;
    this.wetGain = null;
    this.makeupGain = null;
    this.bassFilter = null;
    this.vocalFilter = null;
    this.isKaraokeActive = false;
    this.isInitialized = false;
  }

  /**
   * Initializes the Web Audio API context and connects the DSP graph.
   * Must be called during or after a user interaction (e.g. click).
   */
  async init() {
    if (this.isInitialized) {
      await this.resumeIfNeeded();
      return true;
    }

    if (!this.audioElement) {
      throw new Error('[KaraokeAudioEngine] No HTMLAudioElement provided.');
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      throw new Error('[KaraokeAudioEngine] Web Audio API is not supported in this browser.');
    }

    this.audioCtx = new AudioContextClass();
    await this.resumeIfNeeded();

    // Re-use or attach MediaElementAudioSourceNode (Only 1 source node allowed per element)
    if (this.audioElement.__mf_audio_source) {
      this.sourceNode = this.audioElement.__mf_audio_source;
    } else {
      this.sourceNode = this.audioCtx.createMediaElementSource(this.audioElement);
      this.audioElement.__mf_audio_source = this.sourceNode;
    }

    // ── 1. DRY BRANCH (Original unmodified audio) ──
    this.dryGain = this.audioCtx.createGain();
    this.dryGain.gain.setValueAtTime(1.0, this.audioCtx.currentTime);

    // ── 2. WET BRANCH (Enhanced OOPS DSP) ──
    this.wetGain = this.audioCtx.createGain();
    this.wetGain.gain.setValueAtTime(0.0, this.audioCtx.currentTime);

    // 2.1. Bass Preservation Filter (Lowpass < 180Hz)
    this.bassFilter = this.audioCtx.createBiquadFilter();
    this.bassFilter.type = 'lowpass';
    this.bassFilter.frequency.setValueAtTime(180, this.audioCtx.currentTime);
    this.bassFilter.Q.setValueAtTime(0.707, this.audioCtx.currentTime);

    const bassSplitter = this.audioCtx.createChannelSplitter(2);
    this.bassFilter.connect(bassSplitter);

    // 2.2. Vocal Frequency Extraction Filter (Highpass > 180Hz)
    this.vocalFilter = this.audioCtx.createBiquadFilter();
    this.vocalFilter.type = 'highpass';
    this.vocalFilter.frequency.setValueAtTime(180, this.audioCtx.currentTime);
    this.vocalFilter.Q.setValueAtTime(0.707, this.audioCtx.currentTime);

    // 2.3. Vocal Cancellation via 180° Phase Subtraction (L - R)
    const vocalSplitter = this.audioCtx.createChannelSplitter(2);
    this.vocalFilter.connect(vocalSplitter);

    const leftGain = this.audioCtx.createGain();
    leftGain.gain.setValueAtTime(1.0, this.audioCtx.currentTime);

    const rightInverter = this.audioCtx.createGain();
    rightInverter.gain.setValueAtTime(-1.0, this.audioCtx.currentTime);

    const vocalCancelledSummer = this.audioCtx.createGain();
    vocalCancelledSummer.gain.setValueAtTime(1.0, this.audioCtx.currentTime);

    vocalSplitter.connect(leftGain, 0);          // Highpass Left channel
    vocalSplitter.connect(rightInverter, 1);     // Highpass Right channel (inverted)
    leftGain.connect(vocalCancelledSummer);
    rightInverter.connect(vocalCancelledSummer); // Summer output = Left - Right (Vocal cancelled)

    // 2.4. Recombine Bass + Vocal-Cancelled Instruments into Stereo Output
    const stereoMerger = this.audioCtx.createChannelMerger(2);

    // Left Ear: Bass Left + Instrument Side (L - R)
    bassSplitter.connect(stereoMerger, 0, 0);
    vocalCancelledSummer.connect(stereoMerger, 0, 0);

    // Right Ear: Bass Right + Instrument Side (L - R)
    bassSplitter.connect(stereoMerger, 1, 1);
    vocalCancelledSummer.connect(stereoMerger, 0, 1);

    // 2.5. Makeup Gain (compensate ~20% volume drop from center phase cancellation)
    this.makeupGain = this.audioCtx.createGain();
    this.makeupGain.gain.setValueAtTime(1.2, this.audioCtx.currentTime);
    stereoMerger.connect(this.makeupGain);
    this.makeupGain.connect(this.wetGain);

    // ── 3. ROUTE TO AUDIO OUTPUT DESTINATION ──
    this.sourceNode.connect(this.dryGain);
    this.sourceNode.connect(this.bassFilter);
    this.sourceNode.connect(this.vocalFilter);

    this.dryGain.connect(this.audioCtx.destination);
    this.wetGain.connect(this.audioCtx.destination);

    this.isInitialized = true;
    return true;
  }

  /**
   * Resumes AudioContext if suspended by browser autoplay policy.
   */
  async resumeIfNeeded() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      try {
        await this.audioCtx.resume();
      } catch (err) {
        console.warn('[KaraokeAudioEngine] Failed to resume AudioContext:', err);
      }
    }
  }

  /**
   * Toggles or sets the Karaoke (Vocal Cancellation) mode with a 250ms crossfade.
   * 
   * @param {boolean} enabled - True to cancel vocal, False to play original mix
   * @param {number} [fadeDuration=0.25] - Crossfade duration in seconds
   */
  async setKaraokeMode(enabled, fadeDuration = 0.25) {
    if (!this.isInitialized) {
      await this.init();
    }
    await this.resumeIfNeeded();

    if (!this.audioCtx || !this.dryGain || !this.wetGain) return false;

    const now = this.audioCtx.currentTime;
    this.dryGain.gain.cancelScheduledValues(now);
    this.wetGain.gain.cancelScheduledValues(now);

    // Hold current values to ensure smooth continuous ramp
    this.dryGain.gain.setValueAtTime(this.dryGain.gain.value, now);
    this.wetGain.gain.setValueAtTime(this.wetGain.gain.value, now);

    if (enabled) {
      this.dryGain.gain.linearRampToValueAtTime(0.0, now + fadeDuration);
      this.wetGain.gain.linearRampToValueAtTime(1.0, now + fadeDuration);
      this.isKaraokeActive = true;
    } else {
      this.dryGain.gain.linearRampToValueAtTime(1.0, now + fadeDuration);
      this.wetGain.gain.linearRampToValueAtTime(0.0, now + fadeDuration);
      this.isKaraokeActive = false;
    }

    return this.isKaraokeActive;
  }

  /**
   * Clean up resources when destroying player.
   */
  destroy() {
    try {
      if (this.dryGain) this.dryGain.disconnect();
      if (this.wetGain) this.wetGain.disconnect();
      if (this.makeupGain) this.makeupGain.disconnect();
      if (this.audioCtx && this.audioCtx.state !== 'closed') {
        this.audioCtx.close();
      }
    } catch {
      // Ignore cleanup errors
    }
    this.isInitialized = false;
    this.isKaraokeActive = false;
  }
}

