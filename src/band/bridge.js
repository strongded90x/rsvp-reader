const CHUNK_SIZE = 200;

export async function inspectBand(api, requestAccess = false) {
  if (!api) return { ready: false, message: 'Нужна Android-сборка с модулем Xiaomi.' };
  if (!api.isAvailable()) return { ready: false, message: 'Mi Fitness не найдено.' };
  const node = await api.getNode();
  if (!node) return { ready: false, message: 'Mi Fitness установлено. Браслет не подключён.' };
  let granted = await api.hasPermission(node.id);
  if (!granted && requestAccess) granted = await api.requestPermission(node.id);
  const installed = granted && await api.isAppInstalled(node.id);
  const name = node.name || 'Браслет Xiaomi';
  const status = granted
    ? 'Доступ разрешён. ' + (installed ? 'RSVP установлен.' : 'Установите RSVP на браслет.')
    : 'Требуется разрешение на управление устройством.';
  return { node, ready: installed, message: 'Mi Fitness · ' + name + '. ' + status };
}

// Один экран книги владеет подписками. Только браслет отсчитывает слова в его сеансе.
export function createBandReader(api, book, content, snapshot, onPosition, onSpeed, onError) {
  let nodeId = null;
  let closed = false;
  let session = '';
  let playing = false;
  let confirmed = false;
  let pendingLaunch = false;
  let offlineSession = '';
  let timeout;
  let queue = Promise.resolve();
  let connecting;
  let chunkSize = CHUNK_SIZE;
  let serial = 0;
  const prefix = Date.now().toString(36) + '-';
  const subscriptions = [];

  function reset() {
    clearTimeout(timeout);
    session = '';
    confirmed = pendingLaunch = playing = false;
  }

  function fail(error) {
    if (closed) return;
    reset();
    onError(error?.message || String(error));
  }

  function enqueue(work) {
    const expected = session;
    const run = () => {
      if (!closed && expected === session) return work();
    };
    queue = queue.then(run).catch(error => {
      if (expected === session) fail(error);
    });
  }

  async function connect() {
    const status = await inspectBand(api);
    if (!status.ready) throw new Error(status.message);
    if (closed) return;
    nodeId = status.node.id;
    await api.listen(nodeId);
  }

  function ensureConnection() {
    if (!connecting) connecting = connect().catch(error => {
      connecting = null;
      throw error;
    });
    return connecting;
  }

  function send(message, sid = session) {
    return api.send(nodeId, JSON.stringify({ ...message, id: book.id, sid }));
  }

  async function chunk(from, sid) {
    const end = Math.min(content.words.length, from + chunkSize);
    const breaks = [];
    for (let i = from; i < end; i++) if (content.breaks.has(i)) breaks.push(i);
    try {
      await send({ t: 'chunk', from, words: content.words.slice(from, end).join(' '),
        breaks, last: end === content.words.length }, sid);
    } catch (error) {
      if (closed || sid !== session) return;
      if (end - from <= 1) throw error;
      chunkSize = Math.ceil((end - from) / 2);
      await chunk(from, sid);
    }
  }

  function open(idx, play) {
    clearTimeout(timeout);
    pendingLaunch = false;
    confirmed = false;
    playing = play;
    session = prefix + (++serial);
    const sid = session;
    timeout = setTimeout(() => fail(new Error('Браслет не подтвердил получение текста.')), 10000);
    enqueue(async () => {
      await send({ t: 'book', title: book.title, total: content.words.length,
        idx, from: idx, wpm: snapshot().wpm, play }, sid);
      if (!closed && session === sid) await chunk(idx, sid);
    });
  }

  function receive({ nodeId: source, data }) {
    if (closed || source !== nodeId) return;
    console.log('[band] recv ' + String(data).slice(0, 160));
    let m;
    try { m = typeof data === 'string' ? JSON.parse(data) : data; } catch { return; }
    // На случай, если Mi Fitness завернёт объект ещё раз
    if (m && typeof m.data === 'string' && !m.t) {
      try { m = JSON.parse(m.data); } catch { return; }
    }
    if (!m || typeof m !== 'object') return;
    const validIndex = Number.isInteger(m.idx) && m.idx >= 0 && m.idx < content.words.length;
    if (m.t === 'hello') {
      const intendedPlay = pendingLaunch || (session && !confirmed && playing);
      const same = m.sid && (m.sid === session || m.sid === offlineSession) && validIndex && m.id === book.id;
      offlineSession = '';
      open(same ? m.idx : snapshot().idx, !!intendedPlay || (same && !!m.play));
      return;
    }
    if (!session || m.sid !== session || m.id !== book.id) return;
    if (m.t === 'need' && Number.isInteger(m.from) && m.from >= 0 && m.from < content.words.length) {
      enqueue(() => chunk(m.from, session));
    } else if (m.t === 'wpm' && Number.isInteger(m.v) && m.v >= 100 && m.v <= 1000) {
      onSpeed(m.v);
    } else if (validIndex && ['pos', 'play', 'pause'].includes(m.t)) {
      confirmed = true;
      clearTimeout(timeout);
      playing = m.t === 'play' || (m.t === 'pos' && !!m.play);
      onPosition(m.idx, playing, !!m.end);
    }
  }

  if (api) {
    subscriptions.push(api.addListener('onMessage', receive));
    subscriptions.push(api.addListener('onServiceConnection', ({ connected }) => {
      if (!connected) {
        connecting = null;
        if (session) offlineSession = session;
        if (session || pendingLaunch) fail(new Error('Связь с Mi Fitness прервана.'));
      } else ensureConnection().catch(() => {});
    }));
    ensureConnection().catch(() => {}); // Приложение на браслете может открыться первым.
  }

  return {
    start() {
      offlineSession = '';
      clearTimeout(timeout);
      pendingLaunch = true;
      const request = ++serial;
      timeout = setTimeout(() => fail(new Error('Браслет не ответил на запуск.')), 12000);
      ensureConnection().then(async () => {
        if (closed || !pendingLaunch || request !== serial) return;
        await api.launchApp(nodeId, '/pages/index');
        // Уже открытая страница может не отправить повторное hello.
        if (!closed && pendingLaunch && request === serial) open(snapshot().idx, true);
      }).catch(error => { if (pendingLaunch && request === serial) fail(error); });
    },
    pause() {
      if (pendingLaunch) {
        pendingLaunch = false;
        clearTimeout(timeout);
      }
      playing = false;
      if (session) enqueue(() => send({ t: 'pause' }));
    },
    seek(idx, play) { offlineSession = ''; if (session) open(idx, play); },
    speed(v) { if (session) enqueue(() => send({ t: 'wpm', v })); },
    close() {
      const sid = session;
      closed = true;
      reset();
      if (sid) queue.then(() => send({ t: 'pause' }, sid)).catch(() => {});
      subscriptions.forEach(sub => sub.remove());
    }
  };
}
