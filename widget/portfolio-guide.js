// Portfolio guide loader. This is the only file the portfolio page includes:
//
//   <script type="module" src="https://jontabiendo.github.io/portfolio-guide/portfolio-guide.js"></script>
//
// It draws the on/off switch and, only while the guide is on, loads the chat
// and the fox. While it is off it makes no network requests at all.
// The visitor's choice is kept in localStorage.

const STORAGE_KEY = 'portfolio-guide:enabled';
const here = new URL('.', import.meta.url);

export function readPreference(storage = safeStorage()) {
  return storage?.getItem(STORAGE_KEY) !== 'off';
}

export function writePreference(on, storage = safeStorage()) {
  storage?.setItem(STORAGE_KEY, on ? 'on' : 'off');
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // storage blocked (private mode, strict cookies): default on, not remembered
  }
}

async function loadConfig() {
  // A data-portfolio-guide-api attribute (used by the demo page) overrides the
  // server address, but the fox art still comes from config.json.
  const inline = document.querySelector('script[data-portfolio-guide-api]')?.dataset.portfolioGuideApi;
  let cfg = {};
  try {
    const res = await fetch(new URL('config.json', here), { cache: 'no-cache' });
    if (res.ok) cfg = await res.json();
  } catch {
    // no config file: fall back to the inline address and the placeholder fox
  }
  return { ...cfg, api: String(inline || cfg.api || '').replace(/\/$/, '') };
}

async function chatAvailable(api) {
  if (!api) return false;
  try {
    const res = await fetch(`${api}/status`);
    return res.ok && (await res.json()).enabled === true;
  } catch {
    return false;
  }
}

function addStylesheet() {
  if (document.querySelector('link[data-portfolio-guide]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('portfolio-guide.css', here).href;
  link.dataset.portfolioGuide = '';
  document.head.append(link);
}

export async function start() {
  addStylesheet();
  const root = document.createElement('div');
  root.className = 'pg-root';
  root.setAttribute('data-portfolio-guide', '');
  // The Dimension template closes the open article on any click or Escape
  // that reaches <body>; keep the guide's own clicks and keys to itself.
  for (const type of ['click', 'keyup']) root.addEventListener(type, (e) => e.stopPropagation());

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'pg-toggle';
  root.append(toggle);
  document.body.append(root);

  let instance = null;
  let busy = false;

  const render = (on) => {
    toggle.setAttribute('aria-pressed', String(on));
    toggle.textContent = on ? 'Guide: on' : 'Guide: off';
    toggle.title = on ? 'Turn off the chat guide and the fox' : 'Turn on the chat guide and the fox';
    root.classList.toggle('pg-off', !on);
  };

  const turnOn = async () => {
    const config = await loadConfig();
    if (!(await chatAvailable(config.api))) {
      // No chat server set up yet, or it is switched off: show nothing at all.
      root.hidden = true;
      return;
    }
    root.hidden = false;
    const { mount } = await import(new URL('guide-main.js', here).href);
    instance = mount({ root, api: config.api, foxBase: new URL('fox/', here).href, foxFiles: config.fox });
  };

  const turnOff = () => {
    instance?.unmount();
    instance = null;
  };

  toggle.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    const on = !readPreference();
    writePreference(on);
    render(on);
    try {
      if (on) await turnOn();
      else turnOff();
    } finally {
      busy = false;
    }
  });

  const on = readPreference();
  render(on);
  if (on) await turnOn();
  return root;
}

if (typeof window !== 'undefined' && !window.__portfolioGuideStarted) {
  window.__portfolioGuideStarted = true;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => start());
  else start();
}
