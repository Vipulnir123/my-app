import { useEffect } from "react";
import usePWAInstall from "./usePWAInstall";
import { useNavigate } from "react-router-dom";

export default function Home() {
  const { installApp, isInstalled, isStandalone } = usePWAInstall();
  const navigate = useNavigate();

  // Auto-redirect if running in standalone mode (opened from home screen / app launcher).
  useEffect(() => {
    if (isStandalone) {
      navigate("/app");
    }
  }, [isStandalone, navigate]);

  // Show "Open" if EITHER:
  // - The app is installed (persistent flag set after appinstalled event)
  // - The app is currently running in standalone mode
  // This prevents the mismatch where the browser URL bar says "Open" but
  // the button says "Install" (which happens after cookie clear on reload).
  const showOpen = isInstalled || isStandalone;

  return (
    <div className="page">
      {/* ── Header ── */}
      <header className="header">
        <button className="icon-btn" aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M19 12H5M12 5l-7 7 7 7" />
          </svg>
        </button>
        <span className="header-title">ChatGPT</span>
        <button className="icon-btn" aria-label="Search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
        </button>
      </header>

      <main className="content">
        {/* ── Hero card ── */}
        <section className="hero-card">
          <div className="app-identity">
            <img
              src="https://upload.wikimedia.org/wikipedia/commons/0/04/ChatGPT_logo.svg"
              alt="ChatGPT"
              className="app-logo"
            />
            <div className="app-meta">
              <h1 className="app-name">ChatGPT</h1>
              <p className="app-developer">OpenAI</p>
              <p className="app-badges">
                <span className="badge">Contains ads</span>
                <span className="badge">In-app purchases</span>
              </p>
            </div>
          </div>

          {/* ── Stats row ── */}
          <div className="stats-row">
            <div className="stat">
              <span className="stat-value">4.5 ★</span>
              <span className="stat-label">4.27Cr reviews</span>
            </div>
            <div className="stat-divider" />
            <div className="stat">
              <span className="stat-value">100Cr+</span>
              <span className="stat-label">Downloads</span>
            </div>
            <div className="stat-divider" />
            <div className="stat">
              <span className="stat-value">12+</span>
              <span className="stat-label">Rated for 12+</span>
            </div>
          </div>
        </section>

        {/* ── Install / Open button ── */}
        <div className="action-section">
          {showOpen ? (
            <button
              className="btn btn-primary btn-open"
              onClick={() => navigate("/app")}
            >
              Open
            </button>
          ) : (
            <button className="btn btn-primary btn-install" onClick={installApp}>
              Install
            </button>
          )}
        </div>

        {/* ── Screenshots ── */}
        <section className="screenshots-section">
          <h2 className="section-heading">Screenshots</h2>
          <div className="screenshots-scroll">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="screenshot-item">
                <div className="screenshot-placeholder">
                  <span>Screenshot {i}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── About section ── */}
        <section className="about-section">
          <h2 className="section-heading">About this app</h2>
          <p className="app-description">
            ChatGPT is an AI-powered conversational assistant developed by OpenAI.
            It can help you with writing, learning, brainstorming, and much more —
            all in a clean, easy-to-use interface.
          </p>
          <div className="app-info-grid">
            <span className="info-label">Updated</span>
            <span className="info-value">Mar 15, 2026</span>
            <span className="info-label">Version</span>
            <span className="info-value">1.2.0</span>
            <span className="info-label">Requires Android</span>
            <span className="info-value">8.0 and up</span>
          </div>
        </section>
      </main>
    </div>
  );
}
