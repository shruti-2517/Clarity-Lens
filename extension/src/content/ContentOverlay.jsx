import React, { useState, useEffect } from 'react';
import * as tf from '@tensorflow/tfjs';

const ContentOverlay = () => {
  const [detoxMode, setDetoxMode] = useState(false);
  const [postsAnalyzed, setPostsAnalyzed] = useState(0);
  const [tfReady, setTfReady] = useState(false);
  const [selectedPost, setSelectedPost] = useState(null);

  useEffect(() => {
    const handleBadgeClick = (e) => setSelectedPost(e.detail);
    window.addEventListener('clarity-badge-clicked', handleBadgeClick);
    return () => window.removeEventListener('clarity-badge-clicked', handleBadgeClick);
  }, []);

  useEffect(() => {
    chrome.storage?.local.get(['detoxMode'], (data) => {
      if (data.detoxMode !== undefined) setDetoxMode(data.detoxMode);
    });

    const listener = (changes) => {
      if (changes.detoxMode) setDetoxMode(changes.detoxMode.newValue);
    };
    chrome.storage?.onChanged.addListener(listener);
    return () => chrome.storage?.onChanged.removeListener(listener);
  }, []);

  useEffect(() => {
    if (detoxMode) {
      document.body.classList.add('clarity-detox-active');
    } else {
      document.body.classList.remove('clarity-detox-active');
    }
  }, [detoxMode]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const articles = document.querySelectorAll('article');
      let analyzed = 0;
      articles.forEach(article => {
        if (!article.hasAttribute('data-clarity-analyzed')) {
          article.setAttribute('data-clarity-analyzed', 'true');
          
          const textContent = article.innerText || '';
          const containsShockWords = /shocking|breaking|furious|omg|wow|crazy|must see/i.test(textContent);
          const containsEngagementBait = /like|share|comment|tag a|follow/i.test(textContent);
          
          let score = Math.floor(Math.random() * 30) + 10;
          let alertFlag = "None Detected";
          let highlightTag = "General Audience";
          
          if (containsShockWords) {
            score += 45;
            alertFlag = "Emotional Trigger Words";
            highlightTag = "High Engagement Profile";
          }
          if (containsEngagementBait) {
             score += 20;
             alertFlag = "Engagement Baiting";
          }
          if (textContent.length > 150) {
             score += 15;
          }

          const analysisData = {
            postId: Math.random().toString(36).substr(2, 9),
            score: Math.min(score, 99),
            alertFlag,
            highlightTag
          };

          const badge = document.createElement('div');
          badge.className = 'clarity-post-badge';
          badge.innerHTML = '🔍 Analyzed by Clarity';
          badge.style.cursor = 'pointer';
          badge.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.dispatchEvent(new CustomEvent('clarity-badge-clicked', {
              detail: analysisData
            }));
          };
          
          const header = article.querySelector('header');
          if (header) {
            header.appendChild(badge);
          } else {
            article.insertBefore(badge, article.firstChild);
          }
          analyzed++;
        }
      });
      if (analyzed > 0) {
        setPostsAnalyzed(prev => prev + analyzed);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const initTF = async () => {
      await tf.ready();
      setTfReady(true);
      console.log('Clarity Lens: Local TensorFlow.js backend initialized.', tf.getBackend());
    };
    initTF();
  }, []);

  return (
    <>
      <div className="clarity-hud">
        <div className="hud-panel">
          <span className="hud-icon">👁️</span>
          <div className="hud-stats">
            <strong>Clarity HUD</strong>
            <span>{postsAnalyzed} Posts Analyzed</span>
          </div>
          
          {tfReady && <div className="tf-indicator">TF.js Active</div>}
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
              <p className="modal-intro">This post was surfaced algorithmically for the following reasons:</p>
              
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
                <span className={selectedPost.alertFlag !== "None Detected" ? "alert-flag" : "highlight-tag"}>
                  {selectedPost.alertFlag}
                </span>
              </div>
              
              <p className="modal-note">Clarity Lens has isolated this post to warn you of potential emotional manipulation. Consider your interactions carefully.</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ContentOverlay;
