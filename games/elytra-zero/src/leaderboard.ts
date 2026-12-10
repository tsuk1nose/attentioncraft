import {
  ELYTRA_LEADERBOARD_PATH,
  normalizeSignature,
  type WeeklyLeaderboard,
} from '@shared/leaderboard';

interface RunResult {
  score: number;
  submissionId?: string;
  submitting: boolean;
  submitted: boolean;
}

export function mountFlightLeaderboard(root: ParentNode = document): {
  setScore(score: number | null): void;
  isOpen(): boolean;
} {
  const opener = root.querySelector<HTMLButtonElement>('[data-leaderboard-open]');
  const dialog = root.querySelector<HTMLDialogElement>('[data-leaderboard]');
  const form = dialog?.querySelector<HTMLFormElement>('[data-leaderboard-form]');
  const input = form?.querySelector<HTMLInputElement>('[data-leaderboard-signature]');
  const submit = form?.querySelector<HTMLButtonElement>('[data-leaderboard-submit]');
  const submitStatus = form?.querySelector<HTMLElement>('[data-leaderboard-submit-status]');
  const boardStatus = dialog?.querySelector<HTMLElement>('[data-leaderboard-status]');
  const list = dialog?.querySelector<HTMLOListElement>('[data-leaderboard-entries]');
  if (!opener || !dialog || !form || !input || !submit || !submitStatus || !boardStatus || !list) {
    return { setScore() {}, isOpen: () => false };
  }

  let run: RunResult | null = null;
  let boardRequest: AbortController | undefined;
  const doc = dialog.ownerDocument;

  const loadBoard = async (): Promise<void> => {
    boardRequest?.abort();
    const request = new AbortController();
    boardRequest = request;
    const timeout = setTimeout(() => request.abort(), 10000);
    list.replaceChildren();
    boardStatus.textContent = '正在读取周榜…';
    try {
      const response = await fetch(ELYTRA_LEADERBOARD_PATH, { signal: request.signal });
      if (!response.ok) throw new Error('Leaderboard unavailable');
      const { entries } = await response.json() as WeeklyLeaderboard;
      if (boardRequest !== request) return;
      for (const entry of entries) {
        const row = doc.createElement('li');
        const contents = doc.createElement('div');
        const name = doc.createElement('bdi');
        name.dir = 'auto';
        name.textContent = entry.signature;
        const score = doc.createElement('span');
        score.textContent = String(entry.score);
        contents.append(name, score);
        row.append(contents);
        list.append(row);
      }
      boardStatus.textContent = entries.length ? '' : '本周还没有成绩';
    } catch {
      if (boardRequest === request) boardStatus.textContent = '暂时无法读取周榜，请关闭后重试。';
    } finally {
      clearTimeout(timeout);
      if (boardRequest === request) boardRequest = undefined;
    }
  };

  opener.addEventListener('click', () => {
    if (dialog.open) return;
    dialog.showModal();
    void loadBoard();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    boardRequest?.abort();
    boardRequest = undefined;
  });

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
        body: JSON.stringify({ score: result.score, signature, submissionId: result.submissionId }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('Score submission failed');
      result.submitted = true;
      if (run !== result) return;
      submitStatus.textContent = '本局成绩已提交。';
      if (dialog.open) void loadBoard();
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
    isOpen: () => dialog.open,
    setScore(score) {
      if (score !== null && run) return;
      run = score === null ? null : { score, submitting: false, submitted: false };
      opener.textContent = run ? '提交成绩 · 本周前十' : '本周前十';
      form.hidden = run === null;
      input.readOnly = false;
      submit.disabled = false;
      submitStatus.textContent = '';
    },
  };
}
