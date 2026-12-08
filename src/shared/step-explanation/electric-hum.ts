// Shared sound for step explanations. Create directly inside the initiating
// click gesture; call setTyping while writing and stop on completion/abort.
// Synthesized locally: no sound download, and no per-letter key clicks.
export class ElectricHum {
  private context?: AudioContext;
  private volume?: GainNode;
  private pulseTimer?: ReturnType<typeof setTimeout>;
  private typing = false;
  private pulseIndex = 0;

  constructor() {
    // Construct/resume directly in the trigger's click gesture. An unavailable
    // audio device must never prevent the visual explanation from running.
    try {
      this.context = new AudioContext();
      const context = this.context;
      const volume = context.createGain();
      volume.gain.value = 0;
      volume.connect(context.destination);
      this.volume = volume;
      for (const [frequency, level] of [[110, 0.65], [220, 0.2], [660, 0.07]]) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.value = level;
        oscillator.connect(gain).connect(volume);
        oscillator.start();
      }
      void context.resume().catch(() => this.stop());
    } catch {
      this.stop();
    }
  }

  setTyping(typing: boolean) {
    if (typing === this.typing) return;
    this.typing = typing;
    if (!this.context || !this.volume || this.context.state === "closed") return;
    this.volume.gain.setTargetAtTime(typing ? 0.035 : 0, this.context.currentTime, 0.035);
    clearTimeout(this.pulseTimer);
    if (typing) this.schedulePulse();
  }

  private schedulePulse() {
    const gaps = [420, 670, 510, 760];
    this.pulseTimer = setTimeout(() => {
      const context = this.context;
      if (!this.typing || !context || !this.volume || context.state !== "running") return;
      const pulse = context.createOscillator();
      const envelope = context.createGain();
      const now = context.currentTime;
      pulse.type = "triangle";
      pulse.frequency.setValueAtTime(920, now);
      pulse.frequency.exponentialRampToValueAtTime(480, now + 0.09);
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(0.18, now + 0.012);
      envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      pulse.connect(envelope).connect(this.volume);
      pulse.start(now);
      pulse.stop(now + 0.13);
      pulse.onended = () => { pulse.disconnect(); envelope.disconnect(); };
      this.schedulePulse();
    }, gaps[this.pulseIndex++ % gaps.length]);
  }

  stop() {
    this.typing = false;
    clearTimeout(this.pulseTimer);
    const context = this.context;
    this.context = undefined;
    this.volume = undefined;
    if (context && context.state !== "closed") void context.close().catch(() => {});
  }
}
