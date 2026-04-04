import React, { useState, useEffect } from 'react';

const Popup = () => {
  const [detoxMode, setDetoxMode] = useState(false);
  const [algorithmTuning, setAlgorithmTuning] = useState(50);
  const [outrageFilter, setOutrageFilter] = useState(70);

  useEffect(() => {
    // Load state from chrome storage
    chrome.storage?.local.get(['detoxMode', 'algorithmTuning', 'outrageFilter'], (data) => {
      if (data.detoxMode !== undefined) setDetoxMode(data.detoxMode);
      if (data.algorithmTuning !== undefined) setAlgorithmTuning(data.algorithmTuning);
      if (data.outrageFilter !== undefined) setOutrageFilter(data.outrageFilter);
    });
  }, []);

  const handleToggle = (setter, key) => (e) => {
    const val = e.target.checked;
    setter(val);
    chrome.storage?.local.set({ [key]: val });
  };

  const handleSlider = (setter, key) => (e) => {
    const val = e.target.value;
    setter(val);
    chrome.storage?.local.set({ [key]: val });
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
        <p className="description">Instantly hide distracting sidebars and "trending" feeds.</p>
      </div>

      <div className="glass-panel tuning-panel">
        <h3>User-Led Tuning</h3>
        
        <div className="slider-group">
          <div className="slider-label-row">
            <span>Chronological</span>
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

      <footer className="popup-footer">
        <div className="stat-pill">
          <span className="status-dot healthy"></span> Active on Instagram
        </div>
      </footer>
    </div>
  );
};

export default Popup;
