import {
  ELYTRA_LEADERBOARD_PATH,
  normalizeSignature,
  type ElytraLeaderboard,
  type LeaderboardEntry,
  type PilotUsage,
} from '@shared/leaderboard';
import { PILOTS_BY_ID } from './roster';
import { createCharacterShowcase, type CharacterShowcase } from './showcase';
import { ELYTRA_GAME_VERSION } from './version';

const usagePercent = new Intl.NumberFormat('zh', { style: 'percent', maximumFractionDigits: 2 });

interface RunResult {
  score: number;
  pilotUsage: PilotUsage[];
  submissionId?: string;
  submitting: boolean;
  submitted: boolean;
}

export function mountFlightLeaderboard(root: ParentNode = document): {
  setScore(score: number | null, pilotUsage?: PilotUsage[]): void;
  update(dt: number): void;
  dispose(): void;
} {
  const refresh = root.querySelector<HTMLButtonElement>('[data-leaderboard-refresh]');
  const form = root.querySelector<HTMLFormElement>('[data-leaderboard-form]');
  const input = form?.querySelector<HTMLInputElement>('[data-leaderboard-signature]');
  const submit = form?.querySelector<HTMLButtonElement>('[data-leaderboard-submit]');
  const submitStatus = form?.querySelector<HTMLElement>('[data-leaderboard-submit-status]');
  const boardStatus = root.querySelector<HTMLElement>('[data-leaderboard-status]');
  const weekList = root.querySelector<HTMLOListElement>('[data-leaderboard-entries]');
  const monthList = root.querySelector<HTMLOListElement>('[data-leaderboard-month]');
  const versionList = root.querySelector<HTMLOListElement>('[data-leaderboard-version]');
  const preview = root.querySelector<HTMLElement>('[data-leaderboard-preview]');
  const canvas = preview?.querySelector<HTMLCanvasElement>('[data-showcase-canvas]');
  const previewTitle = preview?.querySelector<HTMLElement>('[data-leaderboard-preview-title]');
  const pilotsList = preview?.querySelector<HTMLUListElement>('[data-leaderboard-pilots]');
  if (!refresh || !form || !input || !submit || !submitStatus || !boardStatus ||
      !weekList || !monthList || !versionList || !preview || !canvas || !previewTitle || !pilotsList) {
    return { setScore() {}, update() {}, dispose() {} };
  }

  let run: RunResult | null = null;
  let boardRequest: AbortController | undefined;
  let showcase: CharacterShowcase | undefined;
  let previewUnavailable = false;
  let selectedButton: HTMLButtonElement | undefined;
  let selectedEntry: LeaderboardEntry | undefined;
  const doc = weekList.ownerDocument;

  const showEntry = (entry: LeaderboardEntry, button: HTMLButtonElement): void => {
    if (selectedButton === button) return;
    const { pilotUsage = [] } = entry;
    selectedButton?.setAttribute('aria-pressed', 'false');
    selectedButton = button;
    button.setAttribute('aria-pressed', 'true');
    selectedEntry = entry;
    preview.hidden = false;
    previewTitle.textContent = pilotUsage.length
      ? `${entry.signature} · 出战时长占比`
      : `${entry.signature} · 这局没有角色使用记录`;
    pilotsList.replaceChildren();
    for (const usage of pilotUsage) {
      const pilot = PILOTS_BY_ID.get(usage.pilotId);
      if (!pilot) continue;
      const line = doc.createElement('li');
      line.textContent = `${pilot.name} · ${usagePercent.format(usage.basisPoints / 10000)}`;
      pilotsList.append(line);
    }
    const mainPilot = pilotUsage[0];
    canvas.hidden = !mainPilot || previewUnavailable;
    if (canvas.hidden || !mainPilot) return;
    if (showcase) {
      showcase.select(mainPilot.pilotId);
      return;
    }
    try {
      showcase = createCharacterShowcase({
        root: preview,
        initialPilotId: mainPilot.pilotId,
        isPaused: () => canvas.hidden,
      });
    } catch {
      previewUnavailable = true;
      canvas.hidden = true;
    }
  };

  const renderRankings = (board: ElytraLeaderboard): void => {
    let match: { entry: LeaderboardEntry; button: HTMLButtonElement } | undefined;
    let first: typeof match;
    for (const [list, entries] of [
      [versionList, board.versionBest ? [board.versionBest] : []],
      [monthList, board.monthly ?? []],
      [weekList, board.entries],
    ] as const) {
      const rows = doc.createDocumentFragment();
      for (const entry of entries) {
        const row = doc.createElement('li');
        const button = doc.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-pressed', 'false');
        const name = doc.createElement('bdi');
        name.textContent = entry.signature;
        const score = doc.createElement('span');
        score.textContent = String(entry.score);
        button.append(name, score);
        button.addEventListener('pointerenter', (event) => {
          if (event.pointerType === 'mouse') showEntry(entry, button);
        });
        button.addEventListener('focus', () => showEntry(entry, button));
        button.addEventListener('click', () => showEntry(entry, button));
        row.append(button);
        rows.append(row);
        first ??= { entry, button };
        if (!match && selectedEntry?.signature === entry.signature && selectedEntry.score === entry.score) {
          match = { entry, button };
        }
      }
      if (entries.length === 0) {
        const row = doc.createElement('li');
        row.className = 'flight-leaderboard-empty';
        row.textContent = '暂无成绩';
        rows.append(row);
      }
      list.replaceChildren(rows);
    }
    const selection = match ?? first;
    if (selection) {
      showEntry(selection.entry, selection.button);
    } else {
      preview.hidden = true;
      canvas.hidden = true;
      selectedEntry = undefined;
      selectedButton = undefined;
    }
  };

  const loadBoard = async (): Promise<void> => {
    boardRequest?.abort();
    const request = new AbortController();
    boardRequest = request;
    const timeout = setTimeout(() => request.abort(), 10000);
    refresh.disabled = true;
    boardStatus.textContent = '正在读取排行榜…';
    try {
      const response = await fetch(ELYTRA_LEADERBOARD_PATH, { signal: request.signal });
      if (!response.ok) throw new Error('Leaderboard unavailable');
      const board = await response.json() as ElytraLeaderboard;
      if (boardRequest !== request) return;
      renderRankings(board);
      boardStatus.textContent = '';
    } catch {
      if (boardRequest === request) boardStatus.textContent = '暂时无法读取排行榜，请点「刷新榜单」重试。';
    } finally {
      clearTimeout(timeout);
      if (boardRequest === request) {
        boardRequest = undefined;
        refresh.disabled = false;
      }
    }
  };

  refresh.addEventListener('click', () => void loadBoard());
  void loadBoard();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const result = run;
    if (!result || result.submitting || result.submitted) return;
    const signature = normalizeSignature(input.value);
    if (signature === null) {
      submitStatus.textContent = '请输入 2–32 个字符的署名。';
      input.focus();
      return;
    }

    result.submitting = true;
    submit.disabled = true;
    input.readOnly = true;
    submitStatus.textContent = '正在提交…';
    try {
      result.submissionId ??= crypto.randomUUID();
      const response = await fetch(ELYTRA_LEADERBOARD_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          score: result.score,
          signature,
          submissionId: result.submissionId,
          gameVersion: ELYTRA_GAME_VERSION,
          pilotUsage: result.pilotUsage,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 409) {
        if (run === result) submitStatus.textContent = '榜单已换期，请刷新页面后重新挑战。';
        return;
      }
      if (!response.ok) throw new Error('Score submission failed');
      result.submitted = true;
      if (run === result) submitStatus.textContent = '本局成绩已提交。';
      void loadBoard();
    } catch {
      if (run === result) submitStatus.textContent = '暂时无法提交，请重试。';
    } finally {
      result.submitting = false;
      if (run === result) {
        submit.disabled = result.submitted;
        input.readOnly = result.submitted;
      }
    }
  });

  return {
    setScore(score, pilotUsage = []) {
      if (score !== null && run) return;
      run = score === null ? null : { score, pilotUsage, submitting: false, submitted: false };
      form.hidden = run === null;
      input.readOnly = false;
      submit.disabled = false;
      submitStatus.textContent = '';
    },
    update(dt) {
      showcase?.update(dt);
    },
    dispose() {
      boardRequest?.abort();
      boardRequest = undefined;
      showcase?.dispose();
    },
  };
}
