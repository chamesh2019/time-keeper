# Task Memory + Focus System: Project Plan

*A personal system to stop forgetting assignments, make starting easier, and interrupt autopilot scrolling. Stack: Cloudflare (Workers MCP, D1, R2, Cron), Arch Linux + Quickshell, Chrome extension, mobile via ntfy.*

## 1. The problem, stated precisely

- **Forgetting tasks:** assignments get mentioned and then vanish from memory until a colleague asks about progress near the deadline.
- **Autopilot distraction:** opening YouTube/social media is a habit with no moment of decision. Hand moves before the brain decides.
- **Starting is the hard part:** once a task is started, you usually continue. The first 2 minutes are the barrier.
- **Pomodoro failed because it needed setup each time.** Design rule: **anything that needs you to start it will eventually die.** The system must be on by default and driven by context (task state, deadlines, site visits), not willpower.

The real problems are **capture** (getting the task in with near-zero effort) and **resurfacing** (getting it back in front of you at the right time), plus **lowering the cost of starting**.

## 2. Core features

### Capture (make adding a task nearly free)

- **Add from any AI chat** through the MCP server: "assignment 3 due Dec 20, Prof. X wants a literature review" becomes an `add_task` call.
- **Global hotkey in Quickshell:** tiny popup, type or dictate, press Enter.
- **Mobile share sheet / voice note:** record in class, transcribe (Workers AI Whisper), let an LLM extract the task and deadline.
- **Paste-and-extract:** paste a WhatsApp/email message or upload a syllabus PDF (stored in R2) and extract every deadline.
- **LMS/calendar feed import:** if the uni's Moodle/Canvas exposes an ICS feed, poll it from a Cron Trigger.
- **Single inbox:** thoughts, ideas and to-dos all go to one place with no categorizing. Sort in the weekly review.

### Resurfacing (make it hard to forget)

- **"Start by" dates, not just due dates:** backwards schedule such as T-14, T-7, T-3, T-1, scaled to task size.
- **Repeat until acknowledged:** reminders continue until you tap "seen" or "started". Snoozes are capped.
- **Progress check-ins:** the system asks "what's your progress on X?" before your colleagues do. You reply with a % or a note.
- **Morning digest** and a **persistent Quickshell widget** showing the top 3 tasks and days remaining.
- **Weekly review:** what's coming, what's untouched, what's slipping.

### Planning

- **Subtask breakdown:** AI splits "final report" into steps with time estimates.
- **Deadline collision detection:** warns when several things are due in the same week.
- **Task status:** not started / in progress / blocked / done, plus notes, so any chat can answer "what's the state of everything?"
- **Group project tracking:** who owns what, and what you are waiting on from others.
- **Time estimates vs. reality:** log actual time taken, since optimism about duration is a common cause of late starts.

### Lowering the cost of starting

- **`first_step` field on every task:** the AI generates the smallest physical first action ("open the report doc and write the title and three section headings", not "work on report").
- **One-click Start in Quickshell:** opens the doc, LMS page, folder or terminal, and starts time logging.
- **Start screen on login/unlock:** "Next: \[task\]. First step: \[step\]." One button.
- **Shutdown ritual (5 min):** what did I finish, and what is the very next step for tomorrow? Starting from a note is easier than starting from scratch.
- **Commit to 5 minutes, not to finishing.** Honest for you, since you tend to continue once started.
- **Body doubling:** work alongside a classmate (call, or a service like Focusmate). The system can suggest a session when a deadline is close.

## 3. Architecture

### Components

- **Cloudflare Worker (remote MCP server):** tools `add_task`, `list_tasks`, `update_task`, `get_agenda`. OAuth-locked to you.
- **D1:** tasks, subtasks, check-ins, focus/gate logs.
- **R2:** syllabus PDFs, voice notes, attachments.
- **Cron Triggers:** periodic check for due reminders and start-by windows. For exact per-reminder timing, Durable Object alarms are an alternative.
- **Delivery:** [ntfy](https://ntfy.sh). The Worker POSTs to a topic. The ntfy mobile app handles phone push, and Quickshell subscribes to the same topic over SSE. A Telegram bot is an alternative, and it also allows replying to check-ins.
- **Quickshell widget (Arch):** top tasks, mode indicator, Start button, quick-add hotkey.
- **Chrome extension ("Task Gate"):** the 15-second task page on distracting sites, plus a new tab override.
- **Mobile:** ntfy for notifications, an AI chat app with the MCP server for capture, and a share-sheet/voice route later.

### Important notes

- **MCP is pull-only.** The AI can't push anything to you, so the scheduler must deliver notifications itself.
- **Store times in UTC** and keep the timezone (Asia/Colombo) as a separate field.
- Add a **`get_agenda` tool** so any chat can begin with "what's on my plate?"

### Suggested D1 schema (starting point)

```sql
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  course TEXT,
  notes TEXT,
  first_step TEXT,
  status TEXT DEFAULT 'not_started',   -- not_started | in_progress | blocked | done
  due_at TEXT NOT NULL,                -- UTC ISO string
  start_by TEXT,                       -- UTC ISO string
  est_minutes INTEGER,
  actual_minutes INTEGER DEFAULT 0,
  acknowledged_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER REFERENCES tasks(id),
  fire_at TEXT NOT NULL,
  sent_at TEXT,
  acked_at TEXT
);

CREATE TABLE gate_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host TEXT,
  reason TEXT,
  at TEXT DEFAULT (datetime('now'))
);
```

## 4. Distraction strategy

### Principles

- **Measure before you block.** Run [ActivityWatch](https://activitywatch.net) on Arch for a week. It logs window titles and browser tabs passively. Your MCP server can ingest it so you can ask "where did my week go?"
- **Let task state set the strictness**, not a timer. In a deadline danger zone, gates get stricter automatically. With nothing pressing, they relax.
- **Friction, not hard blocks.** Hard blocks get disabled in a weak moment.
- **Replace the habit.** Decide what the hand does instead of opening YouTube (a lecture playlist, a book, a stretch).
- **Intercept at transitions:** right after sitting down, after finishing something, after a break. ActivityWatch can detect "3 minutes on YouTube while a task is in its start window" and nudge you with your first step.

### Extra layers

- Strip the addictive parts, not the whole site: uBlock Origin filters or an extension like Unhook to remove Shorts and the recommendations feed while keeping search.
- DNS-level scheduled blocking (NextDNS or AdGuard Home) so other devices need extra effort.
- **Phone is probably the bigger leak:** remove social apps and use them through the browser, set grayscale, use scheduled Focus modes. The one sec app (iOS) adds a pause before opening apps.
- **Accountability:** a weekly summary (tasks done, focus hours, gate passes) sent to one person you trust.

## 5. Chrome: turn off URL autofill (the `y` + Enter habit)

1. Settings → Sync and Google services → turn off **Autocomplete searches and URLs**.
2. Delete youtube.com (and other distracting sites) from your history: `chrome://history`, then remove the entries. Chrome has fewer controls than Firefox, so I'm not certain this fully removes inline completion. Test it by typing `y` in the address bar.
3. Remove YouTube/social shortcuts from the new tab page. The Task Gate extension below replaces the new tab page entirely, which is the cleaner fix.

Autofill removal alone is weak, because you can still type the full URL on autopilot. The gate in section 6 is the main defense.

## 6. Chrome extension: Task Gate

### How it works

1. A content script runs at `document_start` on the domains you list, before the page renders.
2. It covers the page with a full-screen overlay: top tasks with first steps, a countdown, and a Continue button that stays disabled for 15 seconds.
3. After Continue, the extension stores a pass for that site (for example 20 minutes) in `chrome.storage`. This matters because YouTube is a single-page app and you don't want the overlay on every video click.
4. When the pass expires, the overlay returns.
5. A background service worker fetches `/agenda` from your Worker every few minutes using a token you set in the extension, and caches it. The content script reads from the cache, so the overlay appears instantly. Don't fetch from the content script itself because of CORS and page CSP.

### manifest.json

```json
{
  "manifest_version": 3,
  "name": "Task Gate",
  "version": "0.1",
  "permissions": ["storage", "alarms"],
  "host_permissions": ["https://your-worker.workers.dev/*"],
  "background": { "service_worker": "bg.js" },
  "chrome_url_overrides": { "newtab": "newtab.html" },
  "content_scripts": [{
    "matches": ["*://*.youtube.com/*", "*://*.instagram.com/*", "*://*.x.com/*"],
    "js": ["gate.js"],
    "run_at": "document_start"
  }]
}
```

### gate.js (simplified)

```js
(async () => {
  const host = location.hostname;
  const { passes = {}, tasks = [] } = await chrome.storage.local.get(["passes", "tasks"]);
  if (passes[host] && passes[host] > Date.now()) return;

  const el = document.createElement("div");
  el.style = "position:fixed;inset:0;z-index:2147483647;background:#111;color:#eee;padding:10vh 10vw;font:20px sans-serif";
  el.innerHTML = `<h1>Before you scroll...</h1>
    ${tasks.slice(0,3).map(t => `<p><b>${t.title}</b> (${t.days_left}d)<br>Start: ${t.first_step}</p>`).join("")}
    <button id="go" disabled>Wait 15s</button>`;
  document.documentElement.appendChild(el);

  // keep videos paused while the overlay is up
  const pauser = setInterval(() => document.querySelectorAll("video").forEach(v => v.pause()), 500);

  let s = 15;
  const btn = el.querySelector("#go");
  const timer = setInterval(() => {
    if (--s > 0) btn.textContent = `Wait ${s}s`;
    else { clearInterval(timer); btn.disabled = false; btn.textContent = "Continue"; }
  }, 1000);
  btn.onclick = async () => {
    clearInterval(pauser);
    passes[host] = Date.now() + 20 * 60 * 1000;
    await chrome.storage.local.set({ passes });
    el.remove();
  };
})();
```

### bg.js (outline)

```js
const API = "https://your-worker.workers.dev/agenda";

async function refresh() {
  const { token } = await chrome.storage.local.get("token");
  if (!token) return;
  try {
    const r = await fetch(API, { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) await chrome.storage.local.set({ tasks: await r.json() });
  } catch (e) { /* offline: keep cached tasks */ }
}

chrome.runtime.onInstalled.addListener(() => chrome.alarms.create("refresh", { periodInMinutes: 5 }));
chrome.alarms.onAlarm.addListener(a => a.name === "refresh" && refresh());
refresh();
```

### Hardening ideas

- Add an optional **"Why are you here?"** text field and log the answer to `gate_log`.
- **Escalate:** 30 seconds if you've passed the gate 5+ times today or a task is in its danger zone.
- **No skip button.** Disabling the extension is the bypass, which is enough friction. Include gate-pass counts in the weekly summary since you'll sometimes disable it.
- Add `newtab.html` showing the same task list so every new tab starts with your next task instead of a search bar or shortcuts grid.
- Desktop only. For phone, use one sec (iOS) or an Android equivalent, and build custom task display later.

## 7. Build order (ship small, use it, then expand)

Building the tool can become the procrastination. Ship the MVP in a weekend and use it for two weeks before adding anything else.

**Phase 1 (weekend MVP)**

1. D1 schema above, plus MCP tools `add_task`, `list_tasks`, `update_task`, `get_agenda`. Include `first_step`.
2. Cron Trigger plus backwards reminder schedule, delivered through ntfy. Install the ntfy app on your phone and subscribe to your topic.
3. Connect the MCP server to your AI chat of choice and add your real current assignments.

**Phase 2 (this is where the habit change starts)**

4. Chrome extension: gate on YouTube plus new tab override.
5. Quickshell widget: top 3 tasks and the first step, with a Start button.
6. Turn off Chrome URL autocomplete and clear distracting history.

**Phase 3**

7. Install ActivityWatch and let it collect for a week before changing anything.
8. Progress check-ins and repeat-until-acknowledged reminders.
9. Shutdown ritual prompt and weekly review.

**Phase 4 (only if Phases 1 to 3 are working)**

10. Paste-and-extract, syllabus PDF parsing, voice notes, LMS feed import.
11. ActivityWatch-triggered nudges, deadline collision detection, accountability summary.

## 8. Day-to-day basics

- Sleep, sunlight and exercise affect attention more than any app. Consider a simple bedtime nudge.
- If forgetting and difficulty focusing have been lifelong patterns despite trying systems, it could be worth an evaluation for ADHD. It might not be, but it can open options beyond productivity tricks.

## 9. Open questions to answer before building

- Where do assignments usually originate: spoken in class, posted on an LMS, or sent in WhatsApp groups? Each needs a different capture path.
- What do you do first when you sit down at your PC, and what does Chrome open to? That's the cheapest place to intervene.
- Which AI chat will you use as the main MCP client, and does it support remote MCP servers with OAuth?
- Does your uni's LMS expose an ICS or API feed?
- Who would be a good accountability partner for the weekly summary?

## 10. Next steps checklist

- [ ] Create the Cloudflare project and D1 database
- [ ] Implement the four MCP tools and test from a chat
- [ ] Set up ntfy topic and Cron reminders
- [ ] Enter all current assignments with first steps
- [ ] Build and load the Chrome extension (Developer mode → Load unpacked)
- [ ] Disable Chrome URL autocomplete and clear history
- [ ] Build the Quickshell widget
- [ ] Start ActivityWatch
- [ ] Review after two weeks and decide on Phase 4
