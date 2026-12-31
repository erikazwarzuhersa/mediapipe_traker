// 2048 titik cukup: WaveShaper menginterpolasi di antara titik-titiknya
const CURVE_SAMPLES = 2048;

export class SynthEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.filter = null;
    this.shaper = null;
    this.activeOscillators = [];
    this.currentChordKey = '';
    this.preset = 'warm';
    this.curveCache = new Map(); // jumlah distorsi (bulat) -> Float32Array
    this.distortion = null;
    this.volume = null;
    this.filterFreq = null;
  }

  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    // Rantai: Oscillators -> WaveShaper -> BiquadFilter -> MasterGain -> Destination
    this.shaper = this.ctx.createWaveShaper();
    this._setDistortion(20);
    this.shaper.oversample = '4x';

    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 1800;
    this.filter.Q.value = 2.0;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;

    this.shaper.connect(this.filter);
    this.filter.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
  }

  setPreset(presetName) {
    this.preset = presetName;
    this.currentChordKey = ''; // Paksa pembaruan suara
  }

  _getWaveform() {
    if (this.preset === 'bright') return 'sawtooth';
    if (this.preset === 'retro') return 'square';
    return 'triangle'; // warm
  }

  _makeDistortionCurve(amount) {
    const samples = CURVE_SAMPLES;
    const curve = new Float32Array(samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; ++i) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  // Kurva dibuat sekali per nilai, dan hanya dipasang saat nilainya berubah
  _setDistortion(amount) {
    const step = Math.round(amount);
    if (step === this.distortion) return;
    this.distortion = step;

    let curve = this.curveCache.get(step);
    if (!curve) {
      curve = this._makeDistortionCurve(step);
      this.curveCache.set(step, curve);
    }
    this.shaper.curve = curve;
  }

  playChord(frequencies, chordKey) {
    if (!this.ctx || chordKey === this.currentChordKey) return;
    this.currentChordKey = chordKey;
    this._stopActiveOscillators();

    if (!frequencies || frequencies.length === 0) return;

    const now = this.ctx.currentTime;
    const wave = this._getWaveform();

    frequencies.forEach((freq) => {
      const osc = this.ctx.createOscillator();
      const voiceGain = this.ctx.createGain();

      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now);

      // Envelope halus untuk mencegah bunyi klik
      voiceGain.gain.setValueAtTime(0.001, now);
      voiceGain.gain.exponentialRampToValueAtTime(0.18 / frequencies.length, now + 0.06);

      osc.connect(voiceGain);
      voiceGain.connect(this.shaper);
      // Lepas node begitu suaranya selesai
      osc.onended = () => {
        osc.disconnect();
        voiceGain.disconnect();
      };
      osc.start(now);

      this.activeOscillators.push({ osc, voiceGain });
    });
  }

  updateModulation({ volume, filterFreq, distortionAmount }) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const safeVol = Math.max(0.0001, Math.min(0.8, volume));
    // Jadwalkan automasi hanya jika perubahannya terasa
    if (this.volume === null || Math.abs(safeVol - this.volume) > 0.005) {
      this.volume = safeVol;
      this.masterGain.gain.setTargetAtTime(safeVol, now, 0.04);
    }

    const safeFreq = Math.max(150, Math.min(8000, filterFreq));
    if (this.filterFreq === null || Math.abs(safeFreq - this.filterFreq) > 10) {
      this.filterFreq = safeFreq;
      this.filter.frequency.setTargetAtTime(safeFreq, now, 0.04);
    }

    this._setDistortion(distortionAmount);
  }

  silence() {
    if (!this.ctx) return;
    // Sudah senyap: jangan menumpuk event automasi di setiap frame
    if (!this.currentChordKey && this.activeOscillators.length === 0) return;
    this.currentChordKey = '';
    this.volume = null;
    this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
    this._stopActiveOscillators();
  }

  _stopActiveOscillators() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.activeOscillators.forEach(({ osc, voiceGain }) => {
      try {
        voiceGain.gain.setTargetAtTime(0.0001, now, 0.03);
        osc.stop(now + 0.12);
      } catch (_) {}
    });
    this.activeOscillators = [];
  }
}