// Adapted from the official TinyASR web demo (web/index.html):
// capture at the device's native sample rate, resample to 16 kHz mono float,
// and emit fixed 640-sample (40 ms) chunks to the main thread.
class TinyAsrResampler {
  constructor(inputSampleRate) {
    this.ratio = inputSampleRate / 16000;
    this.position = 0;
    this.previousSample = 0;
    this.previousOutput = 0;
    this.output = new Float32Array(640);
    this.outputLength = 0;
  }

  processChannel(channel, emit) {
    const length = channel.length;
    if (!length) return;

    const ratio = this.ratio;
    let x;
    if (ratio >= 2) {
      x = new Float32Array(length);
      for (let j = 0; j < length; j += 1) {
        const a = j > 0 ? channel[j - 1] : this.previousSample;
        const b = channel[j];
        const c = j + 1 < length ? channel[j + 1] : b;
        x[j] = (a + b + c) / 3;
      }
    } else {
      x = channel;
    }

    let position = this.position;
    while (position < length - 1) {
      const index = Math.floor(position);
      const fraction = position - index;
      const a = index < 0 ? this.previousOutput : x[index];
      const sample = a + (x[index + 1] - a) * fraction;

      this.output[this.outputLength] = sample;
      this.outputLength += 1;
      if (this.outputLength >= 640) {
        const chunk = this.output;
        this.output = new Float32Array(640);
        this.outputLength = 0;
        emit(chunk);
      }

      position += ratio;
    }

    this.position = position - length;
    this.previousSample = channel[length - 1];
    this.previousOutput = x[length - 1];
  }
}

class TinyAsrAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.resampler = new TinyAsrResampler(sampleRate);
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;

    this.resampler.processChannel(channel, (chunk) => {
      this.port.postMessage(chunk, [chunk.buffer]);
    });
    return true;
  }
}

registerProcessor("tinyasr-resampler", TinyAsrAudioProcessor);
