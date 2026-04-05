import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as tf from '@tensorflow/tfjs';
import * as toxicity from '@tensorflow-models/toxicity';
import { createWorker, OEM } from 'tesseract.js';

// ─── Utility: deterministic hash from string ───────────────────────────
function hashCode(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

// ─── Utility: debounce helper ───────────────────────────────────────────
function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// ─── Platform detection ─────────────────────────────────────────────────
function getPlatform() {
  const host = window.location.hostname;
  if (host.includes('instagram.com')) return 'instagram';
  if (host.includes('youtube.com')) return 'youtube';
  return 'unknown';
}

// ─── Instagram-specific caption extraction ──────────────────────────────
function extractInstagramCaption(article) {
  const captionSpans = article.querySelectorAll(
    'div > div > div > div > span, li > div > span'
  );
  const texts = [];
  captionSpans.forEach(span => {
    const text = span.textContent?.trim();
    if (text && text.length > 15) {
      texts.push(text);
    }
  });
  return [...new Set(texts)].join(' ');
}

// ─── YouTube-specific title extraction ──────────────────────────────────
function extractYouTubeTitle(element) {
  // For video renderers (feed/search/recommendations)
  const titleEl =
    element.querySelector('#video-title') ||
    element.querySelector('a#video-title-link') ||
    element.querySelector('yt-formatted-string#video-title') ||
    element.querySelector('h3.title-and-badge a');

  return titleEl?.textContent?.trim() || '';
}

// ─── YouTube-specific metadata extraction ───────────────────────────────
function extractYouTubeMetadata(element) {
  // Channel name, view count, upload date
  const metaLine = element.querySelector('#metadata-line, #byline-container, .ytd-video-meta-block');
  return metaLine?.textContent?.trim() || '';
}

// ─── Get thumbnail from YouTube video element ───────────────────────────
function getYouTubeThumbnail(element) {
  // YouTube thumbnails are inside <a#thumbnail> > <img>
  const thumbnail =
    element.querySelector('a#thumbnail img, ytd-thumbnail img') ||
    element.querySelector('img.yt-core-image');

  if (thumbnail && thumbnail.src && !thumbnail.src.includes('empty') && !thumbnail.src.startsWith('data:')) {
    // Ensure the image is loaded and has real dimensions
    const rect = thumbnail.getBoundingClientRect();
    if (rect.width > 100 && rect.height > 60) {
      return thumbnail;
    }
  }
  return null;
}

// ─── Get main post image (Instagram) ────────────────────────────────────
function getPostImage(article) {
  const images = article.querySelectorAll('img');
  for (const img of images) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w > 200 && h > 200) return img;
    const rect = img.getBoundingClientRect();
    if (rect.width > 200 && rect.height > 200) return img;
  }
  return null;
}

// ─── YouTube video element selector ─────────────────────────────────────
const YT_VIDEO_SELECTORS = [
  'ytd-rich-item-renderer',        // Home feed grid items
  'ytd-rich-grid-media',           // Home feed media cards
  'ytd-video-renderer',            // Search results
  'ytd-compact-video-renderer',    // Sidebar recommendations
  'ytd-grid-video-renderer',       // Channel page grid
  'ytd-playlist-renderer',         // Playlist results
  'ytd-reel-item-renderer',        // Shorts shelf
  'ytd-rich-grid-slim-media',      // Newer compact grid cards
  'yt-lockup-view-model',          // New lockup renderer
].join(',');

const YT_CONTAINER_SELECTORS = [
  'ytd-rich-item-renderer',
  'ytd-rich-grid-media',
  'ytd-video-renderer',
  'ytd-compact-video-renderer',
  'ytd-grid-video-renderer',
  'ytd-playlist-renderer',
  'ytd-reel-item-renderer',
  'ytd-rich-grid-slim-media',
  'yt-lockup-view-model',
  'ytd-rich-section-renderer',
];

function getYouTubeCandidates() {
  const candidates = new Set(document.querySelectorAll(YT_VIDEO_SELECTORS));

  // Fallback for layouts where card tags change but watch links stay stable.
  const anchors = document.querySelectorAll(
    'a#thumbnail[href*="/watch"], a#thumbnail[href*="/shorts/"], a#video-title-link[href*="/watch"], a#video-title[href*="/watch"]'
  );
  anchors.forEach(anchor => {
    const container = anchor.closest(YT_CONTAINER_SELECTORS.join(','));
    if (container) candidates.add(container);
  });

  return [...candidates].filter(el => el && el.isConnected);
}

const ContentOverlay = () => {
  const [detoxMode, setDetoxMode] = useState(false);
  const [outrageFilter, setOutrageFilter] = useState(70);
  const [algorithmTuning, setAlgorithmTuning] = useState(50);
  const [postsAnalyzed, setPostsAnalyzed] = useState(0);
  const [tfReady, setTfReady] = useState(false);
  const [analysisReady, setAnalysisReady] = useState(false);
  const [selectedPost, setSelectedPost] = useState(null);
  const [toxicityModel, setToxicityModel] = useState(null);
  const ocrWorkerRef = useRef(null);
  const ocrReady = useRef(false);

  const platform = getPlatform();

  // ─── Listen for badge click events ──────────────────────────────────
  useEffect(() => {
    const handleBadgeClick = (e) => setSelectedPost(e.detail);
    window.addEventListener('clarity-badge-clicked', handleBadgeClick);
    return () => window.removeEventListener('clarity-badge-clicked', handleBadgeClick);
  }, []);

  // ─── Sync settings from chrome storage ──────────────────────────────
  useEffect(() => {
    chrome.storage?.local.get(['detoxMode', 'algorithmTuning', 'outrageFilter'], (data) => {
      if (data.detoxMode !== undefined) setDetoxMode(data.detoxMode);
      if (data.algorithmTuning !== undefined) setAlgorithmTuning(Number(data.algorithmTuning));
      if (data.outrageFilter !== undefined) setOutrageFilter(Number(data.outrageFilter));
    });

    const listener = (changes) => {
      if (changes.detoxMode) setDetoxMode(changes.detoxMode.newValue);
      if (changes.algorithmTuning) setAlgorithmTuning(Number(changes.algorithmTuning.newValue));
      if (changes.outrageFilter) setOutrageFilter(Number(changes.outrageFilter.newValue));
    };
    chrome.storage?.onChanged.addListener(listener);
    return () => chrome.storage?.onChanged.removeListener(listener);
  }, []);

  // ─── Detox mode toggle ──────────────────────────────────────────────
  useEffect(() => {
    if (detoxMode) {
      document.body.classList.add('clarity-detox-active');
    } else {
      document.body.classList.remove('clarity-detox-active');
    }
  }, [detoxMode]);

  // ─── Listen for refresh-analysis message from popup ──────────────────
  useEffect(() => {
    const messageListener = (message) => {
      if (message.action === 'refreshAnalysis') {
        document.querySelectorAll('[data-clarity-analyzed]').forEach(el => {
          el.removeAttribute('data-clarity-analyzed');
          el.querySelectorAll('.clarity-post-badge').forEach(b => b.remove());
          el.classList.remove('clarity-filtered-post');
        });
      }
    };
    chrome.runtime?.onMessage?.addListener(messageListener);
    return () => chrome.runtime?.onMessage?.removeListener(messageListener);
  }, []);

  // ─── Initialize TensorFlow + Toxicity Model ─────────────────────────
  useEffect(() => {
    const initTF = async () => {
      try {
        await tf.ready();
        console.log('Clarity Lens: TensorFlow.js backend:', tf.getBackend());
        const toxModel = await toxicity.load(0.65, ['toxicity', 'insult', 'threat']);
        setToxicityModel(toxModel);
        setTfReady(true);
      } catch (err) {
        const reason = err?.message || String(err || 'Unknown error');
        console.warn(`Clarity Lens: Toxicity model init failed, using heuristic analysis only. ${reason}`);
      } finally {
        setAnalysisReady(true);
      }
    };
    initTF();
  }, []);

  // ─── Initialize Tesseract OCR worker ─────────────────────────────────
  useEffect(() => {
    const initOCR = async () => {
      if (platform !== 'instagram') {
        // OCR is intentionally disabled outside Instagram.
        if (platform === 'youtube') {
          console.log('Clarity Lens: OCR disabled on YouTube by configuration.');
        }
        return;
      }
      try {
        const workerPath = chrome.runtime.getURL('tesseract/worker.min.js');
        const corePath = chrome.runtime.getURL('tesseract');
        let worker = null;

        try {
          // Preferred mode in content scripts: blob-backed worker avoids direct cross-origin Worker construction.
          worker = await createWorker('eng', OEM.LSTM_ONLY, {
            workerBlobURL: true,
            workerPath,
            corePath,
          });
        } catch {
          // Fallback for environments where blob workers are disallowed.
          worker = await createWorker('eng', OEM.LSTM_ONLY, {
            workerBlobURL: false,
            workerPath,
            corePath,
          });
        }

        ocrWorkerRef.current = worker;
        ocrReady.current = true;
        console.log('Clarity Lens: Tesseract OCR worker ready.');
      } catch (err) {
        const reason = err?.message || String(err || 'Unknown error');
        console.info(`Clarity Lens: OCR unavailable on this page, proceeding without OCR. ${reason}`);
      }
    };
    initOCR();

    return () => {
      if (ocrWorkerRef.current) {
        ocrWorkerRef.current.terminate();
      }
    };
  }, [platform]);

  // ─── OCR helper: extract text from an image element ──────────────────
  const performOCR = useCallback(async (imgElement) => {
    if (!ocrReady.current || !ocrWorkerRef.current) return '';
    try {
      const { data } = await ocrWorkerRef.current.recognize(imgElement.src);
      const text = data?.text?.trim() || '';
      if (text.length > 10 && data.confidence > 40) {
        return text;
      }
      return '';
    } catch {
      return '';
    }
  }, []);

  // ─── Shared analysis logic ──────────────────────────────────────────
  const runAnalysis = useCallback(async (combinedText, textContent, ocrText) => {
    let isToxic = false;
    let alertFlag = 'None Detected';
    let highlightTag = 'General Audience';
    let maxProb = 0;

    if (toxicityModel) {
      try {
        const predictions = await toxicityModel.classify([combinedText]);
        predictions.forEach(p => {
          const probTrue = p.results[0].probabilities[1];
          if (probTrue > maxProb) maxProb = probTrue;
          if (p.results[0].match === true) {
            isToxic = true;
            if (p.label === 'toxicity') alertFlag = 'Toxicity Detected';
            if (p.label === 'insult') alertFlag = 'Insult Detected';
            if (p.label === 'threat') alertFlag = 'Threat Detected';
          }
        });
      } catch (err) {
        const reason = err?.message || String(err || 'Unknown error');
        console.warn(`Clarity Lens: Toxicity inference failed, using heuristic signals. ${reason}`);
      }
    }

    // Platform-specific engagement bait patterns
    const engagementBaitPatterns = platform === 'youtube'
      ? /\b(smash that like|subscribe now|hit the bell|drop a comment|share this video|don't forget to subscribe|like and subscribe|comment down below|giveaway|link in description|limited time|watch till the end|you won't believe|must watch)\b/gi
      : /\b(tag a friend|share this|double tap|drop a|comment below|follow for|giveaway|link in bio|watch till end|don't miss)\b/gi;
    const loadedWordsPattern = /\b(shocking|outrage|exposed|destroyed|insane|unbelievable|must watch|urgent|crazy|wild|breaking)\b/gi;
    const toxicityWordsPattern = /\b(hate|idiot|stupid|trash|loser|moron|kill|worthless|disgusting)\b/gi;

    const engagementHits = (textContent.match(engagementBaitPatterns) || []).length;
    const loadedWordHits = (textContent.match(loadedWordsPattern) || []).length;
    const toxicityWordHits = (textContent.match(toxicityWordsPattern) || []).length;
    const capsBursts = (textContent.match(/[A-Z]{5,}/g) || []).length;
    const punctuationBursts = (textContent.match(/[!?]{2,}/g) || []).length;
    const wordCount = textContent.trim() ? textContent.trim().split(/\s+/).length : 0;

    const containsEngagementBait = engagementHits > 0;
    const containsShoutyText = capsBursts + punctuationBursts > 0;
    const containsLoadedWords = loadedWordHits > 0;

    let signalScore = 0;
    signalScore += Math.min(20, engagementHits * 10);
    signalScore += Math.min(14, loadedWordHits * 7);
    signalScore += Math.min(16, toxicityWordHits * 8);
    signalScore += Math.min(10, (capsBursts * 4) + (punctuationBursts * 3));
    signalScore += Math.min(8, Math.floor(wordCount / 24));

    if (containsEngagementBait && !isToxic) {
      alertFlag = 'Engagement Baiting';
    } else if ((containsLoadedWords || containsShoutyText) && !isToxic) {
      alertFlag = 'Sensational Framing';
    }

    // Keep default tuning near 1.0 so scores do not skew too low at startup.
    const tuningMultiplier = 0.75 + ((algorithmTuning / 100) * 0.6);
    const toxicityScore = maxProb * 100;
    const calibratedBase = 28;
    let score = Math.round((calibratedBase + (toxicityScore * 0.45) + signalScore) * tuningMultiplier);

    if (score >= 70 || isToxic || containsLoadedWords || containsShoutyText) {
      highlightTag = 'High Engagement Profile';
    } else if (score >= 45) {
      highlightTag = 'Mixed Engagement Signals';
    }

    let ocrFlag = '';
    if (ocrText) {
      ocrFlag = ' + Thumbnail Text Scanned';
    }

    return {
      postId: hashCode(combinedText.substring(0, 100)).toString(36),
      score: Math.max(1, Math.min(score, 99)),
      alertFlag: alertFlag + ocrFlag,
      highlightTag,
      isToxic,
      hasOCR: !!ocrText,
    };
  }, [toxicityModel, algorithmTuning, platform]);

  // ─── Create and inject badge ────────────────────────────────────────
  const injectBadge = useCallback((element, analysisData, badgeTarget) => {
    const badge = document.createElement('div');
    badge.className = 'clarity-post-badge';

    if (analysisData.isToxic) {
      badge.innerHTML = '⚠️ Toxicity Detected by AI';
      badge.style.color = '#ff6b6b';
    } else if (analysisData.hasOCR) {
      badge.innerHTML = '🔍 Analyzed by Clarity AI (Title + Thumbnail)';
    } else {
      badge.innerHTML = '🔍 Analyzed by Clarity AI';
    }

    badge.style.cursor = 'pointer';
    badge.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.dispatchEvent(new CustomEvent('clarity-badge-clicked', {
        detail: analysisData,
      }));
    };

    if (badgeTarget) {
      badgeTarget.appendChild(badge);
    } else {
      element.insertBefore(badge, element.firstChild);
    }

    // Apply outrage filter
    if (analysisData.score > (100 - outrageFilter) && outrageFilter > 0) {
      element.classList.add('clarity-filtered-post');
    }
  }, [outrageFilter]);

  // ─── Instagram analysis ─────────────────────────────────────────────
  const analyzeInstagramPost = useCallback(async (article) => {
    if (article.querySelector('.clarity-post-badge')) return;

    const textContent = extractInstagramCaption(article);

    let ocrText = '';
    if (ocrReady.current) {
      const postImage = getPostImage(article);
      if (postImage && postImage.src && !postImage.src.startsWith('data:image/svg')) {
        ocrText = await performOCR(postImage);
      }
    }

    const combinedText = [textContent, ocrText].filter(Boolean).join(' ');
    if (!combinedText.trim()) return;

    const analysisData = await runAnalysis(combinedText, textContent, ocrText);
    const header = article.querySelector('header');
    injectBadge(article, analysisData, header);
    setPostsAnalyzed(prev => prev + 1);
  }, [performOCR, runAnalysis, injectBadge]);

  // ─── YouTube analysis ───────────────────────────────────────────────
  const analyzeYouTubeVideo = useCallback(async (element) => {
    if (element.querySelector('.clarity-post-badge')) return;

    // Extract the video title
    const titleText = extractYouTubeTitle(element);
    const metaText = extractYouTubeMetadata(element);
    const ariaText = element.getAttribute('aria-label') || '';
    const fallbackText = (element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 220);

    // OCR intentionally disabled on YouTube.
    const ocrText = '';

    // Combine title + metadata + thumbnail OCR
    const textContent = [titleText, metaText, ariaText, fallbackText].filter(Boolean).join(' ');
    const combinedText = [textContent, ocrText].filter(Boolean).join(' ');
    if (!combinedText.trim() || combinedText.length < 5) return;

    try {
      const analysisData = await runAnalysis(combinedText, textContent, ocrText);

      // Place badge near the title for YouTube
      const titleContainer =
        element.querySelector('#meta, #details, .details, #text-container, #main-link') ||
        element.querySelector('#dismissible, #content, #contents');

      injectBadge(element, analysisData, titleContainer);
      setPostsAnalyzed(prev => prev + 1);
    } catch (error) {
      console.error('Clarity Lens YouTube Error:', error);
    }
  }, [runAnalysis, injectBadge]);

  // ─── Main scan engine ───────────────────────────────────────────────
  useEffect(() => {
    if (!analysisReady) return;

    const processElements = () => {
      if (platform === 'instagram') {
        const articles = document.querySelectorAll('article:not([data-clarity-analyzed])');
        articles.forEach(article => {
          article.setAttribute('data-clarity-analyzed', 'pending');
          analyzeInstagramPost(article).then(() => {
            article.setAttribute('data-clarity-analyzed', 'complete');
          }).catch(() => {
            article.setAttribute('data-clarity-analyzed', 'error');
          });
        });
      } else if (platform === 'youtube') {
        const videos = getYouTubeCandidates();
        videos.forEach(video => {
          if (video.hasAttribute('data-clarity-analyzed')) return;
          // Ensure the video renderer has a title before analyzing
          const hasText = [
            extractYouTubeTitle(video),
            extractYouTubeMetadata(video),
            video.getAttribute('aria-label'),
            (video.textContent || '').trim(),
          ].some(Boolean);
          if (!hasText) return;

          video.setAttribute('data-clarity-analyzed', 'pending');
          analyzeYouTubeVideo(video).then(() => {
            video.setAttribute('data-clarity-analyzed', 'complete');
          }).catch(() => {
            video.setAttribute('data-clarity-analyzed', 'error');
          });
        });
      }
    };

    // Initial scan
    processElements();

    // Debounced MutationObserver — YouTube loads content dynamically
    const debouncedProcess = debounce(processElements, platform === 'youtube' ? 800 : 500);
    const observer = new MutationObserver(debouncedProcess);
    observer.observe(document.body, { childList: true, subtree: true });

    // YouTube also uses SPAs with navigation — re-scan on URL changes
    let lastUrl = location.href;
    const urlCheckInterval = platform === 'youtube' ? setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        console.log('Clarity Lens: YouTube navigation detected, re-scanning...');
        // Small delay to let YouTube render new content
        setTimeout(processElements, 1500);
      }
    }, 1000) : null;

    return () => {
      observer.disconnect();
      if (urlCheckInterval) clearInterval(urlCheckInterval);
    };
  }, [analysisReady, algorithmTuning, outrageFilter, platform, analyzeInstagramPost, analyzeYouTubeVideo]);

  // ─── Render ─────────────────────────────────────────────────────────
  const platformLabel = platform === 'youtube' ? 'Videos' : 'Posts';

  return (
    <>
      <div className={`clarity-hud ${platform === 'youtube' ? 'clarity-hud-youtube' : ''}`}>
        <div className="hud-panel">
          <span className="hud-icon">👁️</span>
          <div className="hud-stats">
            <strong>Clarity HUD</strong>
            <span>{postsAnalyzed} {platformLabel} Analyzed</span>
          </div>
          
          {tfReady && <div className="tf-indicator">TF.js Active</div>}
          {ocrReady.current && <div className="tf-indicator">OCR Active</div>}
          {detoxMode && <div className="detox-badge">Detox Mode On</div>}
        </div>
      </div>

      {selectedPost && (
        <div className="clarity-modal-backdrop" onClick={() => setSelectedPost(null)}>
          <div className="clarity-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Algorithmic X-Ray</h3>
              <button className="close-btn" onClick={() => setSelectedPost(null)}>×</button>
            </div>
            <div className="modal-body">
              <p className="modal-intro">
                {platform === 'youtube'
                  ? 'This video was recommended algorithmically. Here\'s what Clarity found:'
                  : 'This post was surfaced algorithmically for the following reasons:'}
              </p>
              
              <div className="stat-row">
                <span>Targeting Demographics</span>
                <span className="highlight-tag">{selectedPost.highlightTag}</span>
              </div>
              
              <div className="stat-row">
                <span>Toxicity / Outrage Score</span>
                <span className="negative-score">{selectedPost.score}%</span>
              </div>
              
              <div className="stat-row">
                <span>Manipulation Alerts</span>
                <span className={selectedPost.alertFlag.includes('None') ? 'highlight-tag' : 'alert-flag'}>
                  {selectedPost.alertFlag}
                </span>
              </div>
              
              <p className="modal-note">
                Clarity Lens has isolated this {platform === 'youtube' ? 'video' : 'post'} to warn you of potential emotional manipulation. Consider your interactions carefully.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ContentOverlay;
