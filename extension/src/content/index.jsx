import React from 'react';
import { createRoot } from 'react-dom/client';
import ContentOverlay from './ContentOverlay';
import './content.css';

const containerId = 'clarity-lens-overlay-root';
let container = document.getElementById(containerId);

if (!container) {
  container = document.createElement('div');
  container.id = containerId;
  container.style.position = 'fixed';
  container.style.top = '0';
  container.style.left = '0';
  container.style.width = '100vw';
  container.style.height = '100vh';
  container.style.pointerEvents = 'none'; // allow clicks to pass through to Instagram
  container.style.zIndex = '999999';
  document.body.appendChild(container);
}

const root = createRoot(container);
root.render(<ContentOverlay />);
