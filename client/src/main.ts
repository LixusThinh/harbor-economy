/// <reference types="vite/client" />
import type { CreateSession } from './demo/contract';

const query = new URLSearchParams(location.search);
if (query.get('mode') === 'replay' || query.has('src')) {
  void import('./replay');
} else {
  document.title = 'Harbor Economy · Chuyến tàu đầu tiên';
  void start();
}

async function start() {
  const root = document.querySelector<HTMLElement>('#app')!;
  const { mount } = await import('./demo/game');
  // Optional during parallel development. Never substitute replay data for a live session.
  const engines = import.meta.glob<{ createSession: CreateSession }>('./engine/index.ts');
  const load = engines['./engine/index.ts'];
  try {
    if (!load) throw new Error('Bản dựng này chưa có mô-đun mô phỏng.');
    mount(root, (await load()).createSession);
  } catch (error) {
    root.innerHTML =
      '<main class="notice"><h1>Harbor Economy</h1><p role="alert"></p><a href="?mode=replay">Mở trình phát lại →</a></main>';
    root.querySelector('p')!.textContent = String(error);
  }
}
