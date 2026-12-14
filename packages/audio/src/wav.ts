/** Encodes interleaved stereo floats as a 16-bit PCM WAV file. */
export function encodeWav(interleaved: Float32Array, sampleRate: number, channels = 2): Buffer {
  const dataBytes = interleaved.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < interleaved.length; i++) {
    const v = Math.max(-1, Math.min(1, interleaved[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

/**
 * Decodes a 16-bit PCM WAV to mono floats. Only handles files at the target
 * sample rate; convert other files with ffmpeg first.
 */
export function decodeWav(file: Buffer, expectedRate: number): Float32Array {
  if (file.toString("ascii", 0, 4) !== "RIFF" || file.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Not a WAV file");
  }
  let pos = 12;
  let channels = 1;
  let rate = expectedRate;
  let bits = 16;
  while (pos + 8 <= file.length) {
    const id = file.toString("ascii", pos, pos + 4);
    const size = file.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === "fmt ") {
      channels = file.readUInt16LE(body + 2);
      rate = file.readUInt32LE(body + 4);
      bits = file.readUInt16LE(body + 14);
    } else if (id === "data") {
      if (bits !== 16) throw new Error(`Only 16-bit WAV is supported (got ${bits}-bit)`);
      if (rate !== expectedRate) throw new Error(`WAV must be ${expectedRate} Hz (got ${rate} Hz)`);
      const frames = size / (2 * channels);
      const out = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += file.readInt16LE(body + (i * channels + c) * 2);
        out[i] = sum / channels / 32768;
      }
      return out;
    }
    pos = body + size + (size % 2);
  }
  throw new Error("WAV has no data chunk");
}
