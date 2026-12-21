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
  try {
    const { createSession } = await import('./engine');
    mount(root, createSession);
  } catch (error) {
    root.innerHTML =
      '<main class="notice"><h1>Harbor Economy</h1><p role="alert"></p><a href="?mode=replay">Mở trình phát lại →</a></main>';
    root.querySelector('p')!.textContent = String(error);
  }
}
