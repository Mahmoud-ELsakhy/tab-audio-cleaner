// Copyright (c) 2026 Mahmoud ELsakhy. All rights reserved.
let ctx, stream, boost, procGain, rawGain;
let volume = 2, bypass = false;

function softCurve() {
  const n = 1024, c = new Float32Array(n), k = 1.6;
  for (let i = 0; i < n; i++) c[i] = Math.tanh((i * 2 / (n - 1) - 1) * k) / Math.tanh(k);
  return c;
}

function apply() {
  const t = ctx.currentTime;
  boost.gain.setTargetAtTime(volume, t, 0.03);
  procGain.gain.setTargetAtTime(bypass ? 0 : 1, t, 0.05);
  rawGain.gain.setTargetAtTime(bypass ? 1 : 0, t, 0.05);
}

async function start(streamId) {
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } }
  });
  ctx = new AudioContext({ sampleRate: 48000 });
  const src = ctx.createMediaStreamSource(stream);
  rawGain = new GainNode(ctx, { gain: 1 });
  src.connect(rawGain).connect(ctx.destination); // original sound while the model loads
  await ctx.resume();

  await ctx.audioWorklet.addModule('gtcrn-worklet.js');
  const wasmBinary = await (await fetch('gtcrn.wasm')).arrayBuffer();
  const model = new AudioWorkletNode(ctx, '@sapphi-red/web-noise-suppressor/gtcrn', {
    numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
    processorOptions: { maxChannels: 2, wasmBinary }
  });
  const highpass = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 60, Q: 0.7 });
  boost = new GainNode(ctx, { gain: volume });
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -6, knee: 6, ratio: 12, attack: 0.003, release: 0.15 });
  const clip = new WaveShaperNode(ctx, { curve: softCurve(), oversample: '2x' });
  procGain = new GainNode(ctx, { gain: 0 });
  src.connect(highpass).connect(model).connect(boost).connect(limiter)
    .connect(clip).connect(procGain).connect(ctx.destination);

  await new Promise(r => setTimeout(r, 700));
  apply();
  stream.getAudioTracks()[0].onended = stop;
}

function stop() {
  stream?.getTracks().forEach(t => t.stop());
  ctx?.close();
  stream = ctx = null;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.target !== 'offscreen') return;
  if (msg.type === 'start') {
    volume = msg.volume;
    bypass = false;
    start(msg.streamId).then(() => reply({ ok: true }), e => { stop(); reply({ ok: false, error: e.message }); });
    return true;
  }
  if (msg.type === 'set') {
    ({ volume, bypass } = msg);
    if (ctx && procGain) apply();
  }
  reply({ running: !!ctx, bypass, volume });
});
