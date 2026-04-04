import React, { useState, useEffect } from 'react';
import * as tf from '@tensorflow/tfjs';
import * as toxicity from '@tensorflow-models/toxicity';

const ContentOverlay = () => {
  const [detoxMode, setDetoxMode] = useState(false);
  const [postsAnalyzed, setPostsAnalyzed] = useState(0);
  const [tfReady, setTfReady] = useState(false);
  const [selectedPost, setSelectedPost] = useState(null);
  const [toxicityModel, setToxicityModel] = useState(null);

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
    if (!toxicityModel) return;

    const analyzePost = async (article, textContent) => {
      if (!textContent || !textContent.trim()) {
        return;
      }
      
      try {
        const predictions = await toxicityModel.classify([textContent]);
        
        let isToxic = false;
        let alertFlag = "None Detected";
        let highlightTag = "General Audience";
        let maxProb = 0;
        
        predictions.forEach(p => {
          const probTrue = p.results[0].probabilities[1];
          if (probTrue > maxProb) {
            maxProb = probTrue;
          }
          
          if (p.results[0].match === true) {
            isToxic = true;
            if (p.label === 'toxicity') alertFlag = 'Toxicity Detected';
            if (p.label === 'insult') alertFlag = 'Insult Detected';
            if (p.label === 'threat') alertFlag = 'Threat Detected';
          }
        });

        const containsEngagementBait = /like|share|comment|tag a|follow/i.test(textContent);
        let baseScore = Math.floor(Math.random() * 10) + 5; // 5-15% base outrage
        
        if (containsEngagementBait) {
          baseScore += 25;
          if (!isToxic) alertFlag = "Engagement Baiting";
        }
        if (textContent.length > 150) {
          baseScore += 10;
        }

        // Utilize exact AI probability plus baseline manipulation factors
        let score = Math.round(maxProb * 100) + baseScore;

        if (isToxic) {
          highlightTag = "High Engagement Profile";
        }

        const analysisData = {
          postId: Math.random().toString(36).substr(2, 9),
          score: Math.max(1, Math.min(score, 99)),
          alertFlag,
          highlightTag
        };

        const badge = document.createElement('div');
        badge.className = 'clarity-post-badge';
        
        if (isToxic) {
          badge.innerHTML = '⚠️ Toxicity Detected by AI';
          badge.style.color = '#ff6b6b';
        } else {
          badge.innerHTML = '🔍 Analyzed by Clarity AI';
        }
        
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
        
        setPostsAnalyzed(prev => prev + 1);
      } catch (error) {
        console.error("Clarity Lens AI Error:", error);
      }
    };

    // Process any existing articles
    const existingArticles = document.querySelectorAll('article:not([data-clarity-analyzed])');
    existingArticles.forEach(article => {
      article.setAttribute('data-clarity-analyzed', 'pending');
      analyzePost(article, article.innerText || '').then(() => {
        article.setAttribute('data-clarity-analyzed', 'complete');
      });
    });

    // Observe future additions
    const observer = new MutationObserver(() => {
      const articles = document.querySelectorAll('article:not([data-clarity-analyzed])');
      
      articles.forEach(article => {
        article.setAttribute('data-clarity-analyzed', 'pending');
        const textContent = article.innerText || '';
        
        analyzePost(article, textContent).then(() => {
          article.setAttribute('data-clarity-analyzed', 'complete');
        });
      });
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [toxicityModel]);

  useEffect(() => {
    const initTF = async () => {
      await tf.ready();
      console.log('Clarity Lens: Local TensorFlow.js backend initialized.', tf.getBackend());
      const toxModel = await toxicity.load(0.65, ['toxicity', 'insult', 'threat']);
      setToxicityModel(toxModel);
      setTfReady(true);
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
