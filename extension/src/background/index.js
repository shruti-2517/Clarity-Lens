// background.js — Clarity Lens Service Worker
chrome.runtime.onInstalled.addListener(() => {
  // Initialize default extension state
  chrome.storage.local.set({
    detoxMode: false,
    algorithmTuning: 50,
    outrageFilter: 70
  });
  console.log("Clarity Lens installed and state initialized.");
});

// Log storage changes for debugging
chrome.storage.onChanged.addListener((changes, namespace) => {
  for (let [key, { oldValue, newValue }] of Object.entries(changes)) {
    console.log(`Clarity Lens: "${key}" changed from "${oldValue}" to "${newValue}" in ${namespace}`);
  }
});

// Relay messages from popup to content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'refreshAnalysis') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs && tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'refreshAnalysis' });
      }
    });
    sendResponse({ status: 'relayed' });
  }
  return true; // keep message channel open for async response
});
