const rulesTextarea = document.getElementById('rulesTextarea');
const applyBtn = document.getElementById('applyBtn');
const revertBtn = document.getElementById('revertBtn');
const debug = document.getElementById('debug');
const feedback = document.getElementById('feedback');

async function loadRules() {
  applyBtn.disabled = true;
  try {
    const settings = await chrome.storage.sync.get(['rules', 'rulesV2', 'debug']);
    rulesTextarea.value = readRules(settings);
    debug.checked = settings.debug === true;
    if (settings.rulesV2 === undefined && typeof settings.rules === 'string') {
      feedback.textContent = 'Rules updated. Old ~ suffixes were removed. All rules now remove individual matches unless you add ~ again.';
    }
    applyBtn.disabled = false;
  } catch {
    feedback.textContent = 'Could not load rules. Reload this page to retry.';
  }
}

applyBtn.addEventListener('click', async () => {
  applyBtn.disabled = true;
  try {
    await chrome.storage.sync.set({ rulesV2: rulesTextarea.value, debug: debug.checked });
    feedback.textContent = 'Changes applied.';
  } catch (error) {
    feedback.textContent = 'Could not save changes. ' + error.message;
  } finally {
    applyBtn.disabled = false;
  }
});

revertBtn.addEventListener('click', () => {
  rulesTextarea.value = DEFAULT_PARAMS.join('\n');
  feedback.textContent = 'Apply changes to save the default rules.';
});

loadRules();
