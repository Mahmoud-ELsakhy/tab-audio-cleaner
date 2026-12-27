const $ = id => document.getElementById(id);
let state = { running: false, bypass: false, volume: 2 };
const send = msg => chrome.runtime.sendMessage({ target: 'offscreen', ...msg });
const hasDoc = async () =>
  (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0;

function render(text) {
  $('power').textContent = state.running ? 'اقفل التنضيف' : 'شغّل التنضيف';
  $('compare').disabled = !state.running;
  $('compare').textContent = state.bypass ? 'سمع بالتنضيف' : 'قارن بالأصلي';
  $('volume').value = state.volume;
  $('val').textContent = state.volume.toFixed(1) + '×';
  $('msg').textContent = text ?? (state.running ? (state.bypass ? 'بالصوت الأصلي' : 'شغّال') : 'مقفول');
}

$('power').onclick = async () => {
  $('power').disabled = true;
  try {
    if (state.running) {
      await chrome.offscreen.closeDocument();
      state.running = state.bypass = false;
      render();
    } else {
      render('بجهّز الموديل…');
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!await hasDoc())
        await chrome.offscreen.createDocument({
          url: 'offscreen.html', reasons: ['USER_MEDIA'], justification: 'معالجة صوت التاب'
        });
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      const res = await send({ type: 'start', streamId, volume: state.volume });
      if (!res?.ok) throw new Error(res?.error);
      state.running = true;
      render();
    }
  } catch (e) {
    if (await hasDoc()) await chrome.offscreen.closeDocument();
    state.running = false;
    render('معرفتش أشغّلها: ' + e.message);
  }
  $('power').disabled = false;
};

$('compare').onclick = () => {
  state.bypass = !state.bypass;
  send({ type: 'set', volume: state.volume, bypass: state.bypass });
  render();
};

$('volume').oninput = () => {
  state.volume = +$('volume').value;
  if (state.running) send({ type: 'set', volume: state.volume, bypass: state.bypass });
  render();
};

(async () => {
  if (await hasDoc()) state = await send({ type: 'status' }) ?? state;
  render();
})();
