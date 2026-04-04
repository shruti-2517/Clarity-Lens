import React, { useState, useEffect } from 'react';

const Popup = () => {
  const [detoxMode, setDetoxMode] = useState(false);
  const [algorithmTuning, setAlgorithmTuning] = useState(50);
  const [outrageFilter, setOutrageFilter] = useState(70);
  const [activePlatform, setActivePlatform] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    // Load state from chrome storage
    chrome.storage?.local.get(['detoxMode', 'algorithmTuning', 'outrageFilter'], (data) => {
      if (data.detoxMode !== undefined) setDetoxMode(data.detoxMode);
      if (data.algorithmTuning !== undefined) setAlgorithmTuning(Number(data.algorithmTuning));
      if (data.outrageFilter !== undefined) setOutrageFilter(Number(data.outrageFilter));
    });

    // Detect active platform from current tab
    chrome.tabs?.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs && tabs[0]?.url) {
        const url = tabs[0].url;
        if (url.includes('instagram.com')) setActivePlatform('Instagram');
        else if (url.includes('youtube.com')) setActivePlatform('YouTube');
        else setActivePlatform('');
      }
    });
  }, []);

  const handleToggle = (setter, key) => (e) => {
    const val = e.target.checked;
    setter(val);
    chrome.storage?.local.set({ [key]: val });
  };

  const handleSlider = (setter, key) => (e) => {
    const val = Number(e.target.value);
    setter(val);
    chrome.storage?.local.set({ [key]: val });
  };

  const handleRefresh = () => {
    setRefreshing(true);
    chrome.tabs?.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs && tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'refreshAnalysis' });
      }
    });
    setTimeout(() => setRefreshing(false), 1500);
  };

  return (
    <div className="popup-container">
      <header className="popup-header">
        <h1>Clarity Lens</h1>
        <p>Your algorithmic shield</p>
      </header>

      <div className="glass-panel main-controls">
        <label className="toggle-row">
          <span className="toggle-label">Digital Detox Mode</span>
          <div className="switch">
            <input type="checkbox" checked={detoxMode} onChange={handleToggle(setDetoxMode, 'detoxMode')} />
            <span className="slider round"></span>
          </div>
        </label>
        <p className="description">Instantly hide distracting sidebars and blur feed images to reduce mindless scrolling.</p>
      </div>

      <div className="glass-panel tuning-panel">
        <h3>User-Led Tuning</h3>
        
        <div className="slider-group">
          <div className="slider-label-row">
            <span>Chronological</span>
            <span className="slider-value">{algorithmTuning}%</span>
            <span>Algorithmic</span>
          </div>
          <input 
            type="range" min="0" max="100" 
            value={algorithmTuning} 
            onChange={handleSlider(setAlgorithmTuning, 'algorithmTuning')}
            className="styled-slider" 
          />
        </div>

        <div className="slider-group">
          <div className="slider-label-row">
            <span>Show All</span>
            <span className="slider-value">{outrageFilter}%</span>
            <span>Filter Outrage</span>
          </div>
          <input 
            type="range" min="0" max="100" 
            value={outrageFilter} 
            onChange={handleSlider(setOutrageFilter, 'outrageFilter')}
            className="styled-slider strict-slider" 
          />
        </div>
      </div>

      <button 
        className={`glass-panel refresh-btn ${refreshing ? 'refreshing' : ''}`}
        onClick={handleRefresh}
        disabled={refreshing || !activePlatform}
      >
        {refreshing ? '🔄 Re-analyzing...' : '🔄 Refresh Analysis'}
      </button>

      <footer className="popup-footer">
        <div className={`stat-pill ${activePlatform ? 'active' : 'inactive'}`}>
          <span className={`status-dot ${activePlatform ? 'healthy' : 'idle'}`}></span>
          {activePlatform ? `Active on ${activePlatform}` : 'Not on a supported site'}
        </div>
      </footer>
    </div>
  );
};

export default Popup;
