(async () => {
  const tokenInput = document.getElementById("api-token");
  const saveBtn = document.getElementById("save-btn");
  const status = document.getElementById("status");

  // Load existing token.
  const result = await chrome.storage.local.get(["apiToken"]);
  if (result.apiToken) {
    tokenInput.value = result.apiToken;
  }

  saveBtn.onclick = async () => {
    const token = tokenInput.value.trim();
    if (!token) {
      showStatus("Please enter a token.", "err");
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving…";
    try {
      await chrome.storage.local.set({ apiToken: token });
      // Trigger an immediate agenda refresh in the background worker.
      try {
        await chrome.runtime.sendMessage({ type: "refresh" });
      } catch (_) {
        // Background worker may be starting up; the alarm will refresh within 5 min.
      }
      showStatus("Token saved. Tasks refresh shortly.", "ok");
    } catch (err) {
      showStatus("Failed to save: " + err.message, "err");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save token";
    }
  };

  function showStatus(msg, cls) {
    status.textContent = msg;
    status.className = "status " + cls;
  }
})();
