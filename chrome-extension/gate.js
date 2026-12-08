// Task Gate content script: intercepts distracting sites before they render.
// Runs at document_start so the overlay appears before page content.

const GATE_HOSTS = ["youtube.com", "www.youtube.com", "instagram.com", "www.instagram.com", "x.com", "www.x.com"];
const HOST = location.hostname;

if (!GATE_HOSTS.includes(HOST)) {
  // Not a target host; nothing to do.
  return;
}

const PASS_TTL_MS = 20 * 60 * 1000; // 20 minutes
const COUNTDOWN_SECONDS = 15;

let tasks = [];
let pauseInterval = null;

async function loadState() {
  const result = await chrome.storage.local.get(["tasks", "passes", "apiToken"]);
  tasks = Array.isArray(result.tasks) ? result.tasks : [];
  return result.passes || {};
}

function hasValidPass(passes) {
  const pass = passes[HOST];
  return !!pass && pass > Date.now();
}

function storePass(passes) {
  passes[HOST] = Date.now() + PASS_TTL_MS;
  return chrome.storage.local.set({ passes });
}

function createOverlay() {
  const el = document.createElement("div");
  el.id = "task-gate-overlay";
  el.style = `
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    background: #0f0f0f;
    color: #eee;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 40px 24px;
    box-sizing: border-box;
  `;

  const title = document.createElement("h1");
  title.textContent = "Before you scroll…";
  title.style = "margin: 0 0 24px; font-size: 24px; font-weight: 600; color: #ffffff;";

  const list = document.createElement("div");
  list.style = "max-width: 560px; text-align: left; margin-bottom: 32px;";

  if (tasks.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No tasks loaded yet. Open a task in Time Keeper first.";
    empty.style = "margin: 0; color: #a1a1aa; font-size: 14px;";
    list.appendChild(empty);
  } else {
    const header = document.createElement("div");
    header.textContent = "Top tasks";
    header.style = "margin-bottom: 12px; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; color: #a1a1aa; text-transform: uppercase;";
    list.appendChild(header);

    tasks.slice(0, 3).forEach((task) => {
      const item = document.createElement("div");
      item.style = "margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid #27272a;";

      const titleEl = document.createElement("div");
      titleEl.textContent = task.title || "Untitled";
      titleEl.style = "font-size: 16px; font-weight: 600; color: #fafafa; margin-bottom: 2px;";

      const stepEl = document.createElement("div");
      stepEl.textContent = `Start: ${task.first_step || "—"}`;
      stepEl.style = "font-size: 13px; color: #d4d4d8; margin-bottom: 4px;";

      const dueEl = document.createElement("div");
      const days = task.days_left !== undefined ? ` (${task.days_left}d)` : "";
      dueEl.textContent = `Due: ${task.due_at || "—"}${days}`;
      dueEl.style = "font-size: 12px; color: #a1a1aa;";

      item.appendChild(titleEl);
      item.appendChild(stepEl);
      item.appendChild(dueEl);
      list.appendChild(item);
    });
  }

  const btn = document.createElement("button");
  btn.id = "task-gate-continue";
  btn.textContent = `Wait ${COUNTDOWN_SECONDS}s`;
  btn.disabled = true;
  btn.style = `
    margin-top: 8px;
    padding: 10px 24px;
    font-size: 14px;
    font-weight: 600;
    color: #ffffff;
    background: #3f3f46;
    border: none;
    border-radius: 6px;
    cursor: not-allowed;
    opacity: 0.5;
  `;

  el.appendChild(title);
  el.appendChild(list);
  el.appendChild(btn);

  // Keep videos paused while the overlay is up (YouTube SPA).
  pauseInterval = setInterval(() => {
    document.querySelectorAll("video").forEach((v) => v.pause());
  }, 500);

  let remaining = COUNTDOWN_SECONDS;
  const timer = setInterval(() => {
    remaining -= 1;
    if (remaining > 0) {
      btn.textContent = `Wait ${remaining}s`;
    } else {
      clearInterval(timer);
      btn.disabled = false;
      btn.textContent = "Continue";
      btn.style.background = "#2563eb";
      btn.style.opacity = "1";
      btn.style.cursor = "pointer";
    }
  }, 1000);

  btn.onclick = async () => {
    clearInterval(pauseInterval);
    clearInterval(timer);
    const passes = await loadState();
    await storePass(passes);
    el.remove();
  };

  // Insert as early as possible, before page content.
  document.documentElement.insertBefore(el, document.documentElement.firstChild);
}

(async () => {
  const passes = await loadState();
  if (hasValidPass(passes)) {
    return; // Pass is active; let the page load normally.
  }
  createOverlay();
})();
