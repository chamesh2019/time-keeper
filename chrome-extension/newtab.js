(async () => {
  const list = document.getElementById("task-list");
  const result = await chrome.storage.local.get(["tasks", "apiToken"]);
  const tasks = Array.isArray(result.tasks) ? result.tasks : [];
  const hasToken = !!result.apiToken;
  list.innerHTML = "";
  if (!hasToken) {
    list.innerHTML = `
      <div class="task">
        <div class="empty">No API token configured.</div>
        <div class="task-step" style="margin-top:8px;">Open <a id="opts-link" href="#" style="color:#2563eb;text-decoration:underline;">extension options</a> to set your Time Keeper token.</div>
      </div>`;
    document.getElementById("opts-link").onclick = (e) => {
      e.preventDefault();
      chrome.runtime.openOptionsPage();
    };
    return;
  }
  if (tasks.length === 0) {
    list.innerHTML = '<div class="task"><div class="empty">No tasks loaded yet. The background worker fetches your agenda every 5 minutes once a token is set.</div></div>';
    return;
  }
  tasks.slice(0, 5).forEach((task) => {
    const div = document.createElement("div");
    div.className = "task";
    const days = task.days_left !== undefined ? ` · ${task.days_left}d` : "";
    div.innerHTML = `
      <div class="task-title">${escapeHtml(task.title || "Untitled")}</div>
      <div class="task-step">Start: ${escapeHtml(task.first_step || "—")}</div>
      <div class="task-due">Due: ${escapeHtml(task.due_at || "—")}${days}</div>
    `;
    list.appendChild(div);
  });
  function escapeHtml(s) {
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }
  document.getElementById("options-link").href = chrome.runtime.getURL("options.html");
})();
