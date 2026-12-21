import { isMuted, toggleMuted, unlockAudio, playTone } from '@shared/audio/synth';
import { CHARACTER_IDS } from '@shared/characters/types';
import { normalizeSignature, type IceLeaderboard } from '@shared/leaderboard';
import { COIN_VALUE, ICE_PATH, ICE_VERSION } from './records';
import { Run, clamp, realms, laneWidth } from './run';
import { createWorld } from './world';

function get<T extends HTMLElement = HTMLElement>(key: string) {
  return document.querySelector<T>(`[data-${key}]`)!;
}
let pilot = Math.floor(Math.random() * CHARACTER_IDS.length);
get('name').textContent = CHARACTER_IDS[pilot];
const canvas = get<HTMLCanvasElement>('stage'),
  world = createWorld(canvas, pilot);
const menu = get('menu'),
  hud = get('hud'),
  panel = get<HTMLDialogElement>('panel');
const pause = get('pause'),
  distance = get('distance'),
  speed = get('speed'),
  coins = get('coins'),
  score = get('score'),
  hint = get('hint'),
  aim = get('aim'),
  zone = get('zone'),
  marker = get('marker');
const status = get('status'),
  form = get('form'),
  nameInput = get<HTMLInputElement>('signature');
const submit = get<HTMLButtonElement>('submit'),
  board = get('board'),
  list = get('list');
const mute = get('mute');
const bestKey = `ice.v${ICE_VERSION}.best`;
const historyKey = `ice.v${ICE_VERSION}.history`;
let run = new Run(0),
  best = 0,
  submission = '',
  requestId = 0;
let mode: 'menu' | 'running' | 'paused' | 'over' = 'menu';
let left = false,
  right = false,
  pointer = -1,
  origin = 0,
  offset = 0;
try {
  best = Number(localStorage.getItem(bestKey)) || 0;
  nameInput.value = localStorage.getItem('ice.name') || '';
} catch {
  /* Storage is optional. */
}
function sound() {
  mute.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M3 9h4l6-5v16l-6-5H3Z M17 9' +
    (isMuted() ? 'l5 6m0-6-5 6' : 'q3 3 0 6m3-9q6 6 0 12') +
    '"/></svg>';
  mute.setAttribute('aria-label', isMuted() ? '开启声音' : '静音');
}
sound();
mute.onclick = () => {
  unlockAudio();
  toggleMuted();
  sound();
  if (mode === 'running') canvas.focus();
};
function select(delta: number) {
  pilot = (pilot + delta + CHARACTER_IDS.length) % CHARACTER_IDS.length;
  get('name').textContent = CHARACTER_IDS[pilot];
  world.select(pilot);
}
get('prev').onclick = () => select(-1);
get('next').onclick = () => select(1);

let scores: IceLeaderboard | undefined;
let localScores: number[] = [];
try {
  const stored = JSON.parse(localStorage.getItem(historyKey) || '[]');
  if (Array.isArray(stored)) localScores = stored.filter(Number.isSafeInteger).slice(0, 10);
} catch {}
if (!localScores.length && best) localScores.push(best);
const personal = get('personal');
function recordLocal() {
  localScores.push(run.score);
  localScores.sort((a, b) => b - a);
  const rank = localScores.indexOf(run.score) + 1;
  localScores.length = Math.min(localScores.length, 10);
  personal.textContent = rank <= 10 ? '本机第 ' + rank + ' 名' : '本机未进前十';
  try {
    localStorage.setItem(historyKey, JSON.stringify(localScores));
  } catch {}
}
function message(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') return '排行榜响应超时，请稍后重试';
  if (error instanceof TypeError || !(error instanceof Error)) return '网络连接失败，请稍后重试';
  return error.message;
}
function issue(res: Response) {
  if (res.status >= 500) return '排行榜服务异常，请稍后重试';
  if (res.status === 409) return '游戏版本已更新，请刷新页面';
  if (
    res.status === 404 ||
    res.status === 405 ||
    !res.headers.get('content-type')?.includes('application/json')
  )
    return '未连接排行榜接口，请使用 Worker 预览或正式站点';
  return '成绩未被接受，请检查署名后重试';
}
type Period = 'entries' | 'monthly' | 'version';
let period: Period = 'entries';

const tabs = document.querySelectorAll<HTMLButtonElement>('[data-period]');
function showScores(key: Period) {
  period = key;
  tabs.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.dataset.period === key)));
  list.replaceChildren();
  if (!scores) {
    list.textContent = '暂无在线排名';
    return;
  }
  const rows = scores[key];
  if (!rows.length) list.textContent = '还没有纪录';
  rows.forEach((row, i) => {
    const li = document.createElement('li'),
      label = document.createElement('span'),
      detail = document.createElement('small');
    label.textContent = row.signature;
    detail.textContent = row.pilotUsage[0]?.pilotId ?? '';
    if (row.peakKmh != null) detail.textContent += ' · ' + row.peakKmh + ' km/h';
    detail.textContent += ' · ' + row.distance + ' m · ' + row.coins + ' 金币';
    const points = document.createElement('strong');
    points.textContent = row.score + ' 分';
    li.append(String(i + 1), label, points, detail);
    list.append(li);
  });
}
tabs.forEach((tab) => (tab.onclick = () => showScores(tab.dataset.period as Period)));
function missingStats(row: IceLeaderboard['entries'][number]) {
  return row.distance == null || row.coins == null;
}
async function load(submitted = '') {
  const id = ++requestId;
  scores = undefined;
  showScores('entries');
  status.textContent = '读取中…';
  try {
    const res = await fetch(ICE_PATH, { signal: AbortSignal.timeout(6500) });
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json'))
      throw new Error(issue(res));
    const data: IceLeaderboard = await res.json();
    if (id !== requestId) return;
    if (
      data.entries.some(missingStats) ||
      data.monthly.some(missingStats) ||
      !Array.isArray(data.version) ||
      data.version.some(missingStats)
    ) {
      throw new Error('排行榜版本不匹配，请更新游戏或服务端');
    }
    scores = data;
    showScores(period);
    status.textContent = '';
    if (submitted) {
      const rank = data.entries.findIndex((entry) => entry.signature === submitted);
      status.textContent =
        rank < 0 ? '已提交 · 未进入本周前十' : '已提交 · 该署名本周第 ' + (rank + 1) + ' 名';
    }
  } catch (error) {
    if (id !== requestId) return;
    status.textContent = (submitted ? '已提交 · ' : '') + message(error);
    list.textContent = '暂无在线排名';
  }
}
form.onsubmit = async (e) => {
  e.preventDefault();
  const signature = normalizeSignature(nameInput.value);
  if (!signature) {
    status.textContent = '请使用 2–32 个字符的署名';
    return;
  }
  const id = ++requestId;
  submit.disabled = true;
  status.textContent = '提交中…';
  try {
    const res = await fetch(ICE_PATH, {
      signal: AbortSignal.timeout(8500),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gameVersion: ICE_VERSION,
        signature,
        submissionId: submission,
        score: run.score,
        distance: Math.floor(run.s),
        coins: run.coins,
        peakKmh: Math.round(run.peak * 3.6),
        pilotUsage: [{ pilotId: CHARACTER_IDS[pilot], basisPoints: 10000 }],
      }),
    });
    if (id !== requestId) return;
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json') || !(await res.json()).ok)
      throw new Error(issue(res));
    if (id !== requestId) return;
    try {
      localStorage.setItem('ice.name', signature);
    } catch {}
    form.hidden = true;
    board.hidden = false;
    void load(signature);
  } catch (error) {
    if (id === requestId) {
      submit.disabled = false;
      status.textContent = message(error);
    }
  }
};
function openPanel(title: string, summary: string, action: string) {
  left = right = false;
  pointer = -1;
  get('title').textContent = title;
  get('summary').textContent = summary;
  get('continue').textContent = action;
  get('back').hidden = mode === 'menu';
  board.hidden = mode === 'paused';
  personal.hidden = mode !== 'over';
  get('breakdown').hidden = mode !== 'over';
  if (mode === 'over') {
    get('metres').textContent = Math.floor(run.s) + ' m';
    get('bonus').textContent = run.coins + ' × ' + COIN_VALUE + ' = ' + run.coins * COIN_VALUE;
    get('total').textContent = run.score + ' 分';
  }
  form.hidden = mode !== 'over';
  submit.disabled = false;
  status.textContent = '';
  panel.showModal();
  if (!board.hidden) void load();
}
get('ranks').onclick = () => {
  openPanel('总分榜 · v' + ICE_VERSION, '个人最佳 · ' + best + ' 分', '关闭');
};
function reset() {
  ++requestId;
  panel.close();
  menu.hidden = mode !== 'menu';
  hud.hidden = pause.hidden = !menu.hidden;
  run = mode === 'menu' ? new Run(0) : new Run();
}
function start() {
  unlockAudio();
  mode = 'running';
  reset();
  tick = 0;
  canvas.focus();
  get('best').textContent = '最佳 ' + best + ' 分';
  playTone({ freq: 330, endFreq: 660, duration: 0.24 });
}
get('start').onclick = start;
function stop() {
  if (mode !== 'running') return;
  mode = 'paused';
  openPanel('已暂停', '避开红色警示，瞄准绿色弹射板', '继续');
}
pause.onclick = stop;
function back() {
  mode = 'menu';
  reset();
}
get('back').onclick = back;
function resume() {
  if (mode === 'paused') {
    panel.close();
    mode = 'running';
    canvas.focus();
  } else if (mode === 'over') start();
  else back();
}
get('continue').onclick = resume;
panel.oncancel = (e) => {
  e.preventDefault();
  if (mode === 'over') back();
  else resume();
};
window.addEventListener('blur', stop);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
});
canvas.onkeydown = (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || mode !== 'running') return;
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') left = true;
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') right = true;
  else if (e.code === 'Escape' || e.code === 'Space') stop();
  else return;
  e.preventDefault();
};
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') right = false;
});
canvas.onpointerdown = (e) => {
  if (mode !== 'running' || !e.isPrimary || e.button !== 0 || pointer !== -1) return;
  pointer = e.pointerId;
  origin = e.clientX;
  offset = run.target;
  canvas.setPointerCapture(pointer);
};
canvas.onpointermove = (e) => {
  if (mode !== 'running' || pointer !== e.pointerId) return;
  if (e.pointerType === 'mouse' && !(e.buttons & 1)) return endDrag(e);
  run.target = clamp(offset + ((e.clientX - origin) * 16) / innerWidth, 6.4);
};
function endDrag(e: PointerEvent) {
  if (pointer === e.pointerId) pointer = -1;
}
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = endDrag;
let last = performance.now(),
  tick = 0,
  time = 0;
function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (mode === 'running') {
    // Keep each step shorter than the one-metre launch pad.
    const steps = Math.ceil(dt * Math.max(100, run.speed / 0.6));
    for (let i = 0; i < steps; i++) run.step(dt / steps, Number(right) - Number(left));
    if (now > tick || run.lost) {
      tick = now + 75;
      score.textContent = run.score + ' 分';
      coins.textContent = String(run.coins);
      distance.textContent = Math.floor(run.s) + ' m';
      speed.textContent = Math.round(run.speed * 3.6) + ' km/h';
      if (showRouteHints) updateRouteHints();
    }
    if (run.lost) {
      mode = 'over';
      recordLocal();
      best = Math.max(best, run.score);
      try {
        localStorage.setItem(bestKey, String(best));
      } catch {}
      submission =
        crypto.randomUUID?.() ??
        '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (digit) =>
          (
            Number(digit) ^
            (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(digit) / 4)))
          ).toString(16),
        );
      playTone({ freq: 330, endFreq: 50, duration: 0.55 });
      openPanel(
        run.lost,
        '峰值 ' + Math.round(run.peak * 3.6) + ' km/h · 最佳 ' + best + ' 分',
        '再来一局',
      );
    }
  }
  if (mode === 'over') run.crash = Math.min(1, run.crash + dt * 2);
  if (mode === 'running' || mode === 'menu') time += dt;
  world.draw(run, mode === 'menu', time);
  requestAnimationFrame(frame);
}
const showRouteHints = false;
function updateRouteHints() {
  const g = run.gates.find(upcoming);
  const gate = run.cliff ?? g;
  const arrow = gate ? (gate.x < 0 ? '← 左' : gate.x > 0 ? '右 →' : '中央') : '';
  aim.hidden = !!run.jump || (gate?.kind !== 'jump' && gate?.kind !== 'cliff');
  if (gate && !aim.hidden) {
    const half = laneWidth / 2;
    zone.style.width = (half / 6) * 100 + '%';
    zone.style.left = ((6 + gate.x - half) / 12) * 100 + '%';
    marker.style.left = ((6 + clamp(run.x, 6)) / 12) * 100 + '%';
  }
  if (run.jump) hint.textContent = '腾空！';
  else if (gate?.kind === 'cliff') hint.textContent = (run.cliff ? '落点 · ' : '断崖 · ') + arrow;
  else if (gate?.kind === 'jump')
    hint.textContent = '史莱姆弹射 · ' + arrow + (Math.abs(run.x - gate.x) <= laneWidth / 2 ? ' ✓' : '');
  else if (gate?.kind === 'hole') hint.textContent = '避开橙色缺口';
  else if (gate?.kind === 'portal') hint.textContent = '传送门 · ' + realms[run.destination].name;
  else if (gate?.kind === 'boundary') hint.textContent = '前方 · ' + realms[run.destination].name;
  else if (run.s - run.enteredAt < run.speed * 1.4) hint.textContent = realms[run.realm].name;
  else hint.textContent = run.s < 18 ? '左右移动 · 躲避障碍' : '';
}
function upcoming(g: Run['gates'][number]) {
  return !g.done && g.s >= run.s && g.s - run.s < run.speed * 2.1;
}
requestAnimationFrame(frame);
