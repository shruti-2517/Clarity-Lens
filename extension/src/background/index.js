// background.js
chrome.runtime.onInstalled.addListener(() => {
  // Initialize default extension state
  chrome.storage.local.set({
    detoxMode: false,
    algorithmTuning: 50,
    outrageFilter: 70
  });
  console.log("Clarity Lens installed and state initialized.");
});

// Optionally listen for changes and notify content scripts
chrome.storage.onChanged.addListener((changes, namespace) => {
  for (let [key, { oldValue, newValue }] of Object.entries(changes)) {
    console.log(`Storage key "${key}" in namespace "${namespace}" changed.`, `Old value was "${oldValue}", new value is "${newValue}".`);
  }
});
