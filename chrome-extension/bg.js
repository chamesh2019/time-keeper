const API_BASE = "https://time-keeper.chames.dev";
const AGENDA_PATH = "/agenda?limit=3";
const REFRESH_MINUTES = 5;

let token = "";

async function loadToken() {
  const result = await chrome.storage.local.get(["apiToken", "apiBase"]);
  token = result.apiToken || "";
  if (result.apiBase) {
    // Allow override, but default to the production worker.
  }
}

async function refreshTasks() {
  if (!token) {
    console.log("[Task Gate] No API token configured; skipping agenda refresh.");
    return;
  }
  try {
    const response = await fetch(`${API_BASE}${AGENDA_PATH}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      console.warn(`[Task Gate] Agenda fetch failed: HTTP ${response.status}`);
      return;
    }
    const tasks = await response.json();
    await chrome.storage.local.set({ tasks, tasksFetchedAt: Date.now() });
    console.log(`[Task Gate] Cached ${tasks.length} tasks.`);
  } catch (error) {
    console.warn("[Task Gate] Agenda fetch error:", error.message);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await loadToken();
  await refreshTasks();
  chrome.alarms.create("refresh", { periodInMinutes: REFRESH_MINUTES });
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.apiToken) {
    token = changes.apiToken.newValue || "";
    refreshTasks();
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "refresh") {
    refreshTasks();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "refresh") {
    refreshTasks().then(() => sendResponse({ ok: true }));
    return true;
  }
  sendResponse({ ok: false });
  return true;
});

// Initial load.
loadToken().then(refreshTasks);
