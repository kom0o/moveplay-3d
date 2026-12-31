import React, { useEffect, useState } from 'react';
import { ExternalLink, Maximize2, Smartphone, Tv, Wifi, X } from 'lucide-react';
import { getPublicAppOrigin, isLocalDevHost, type TvConnectionState } from '../tv/tvCastClient';

interface TvCastModalProps {
  open: boolean;
  onClose: () => void;
  connectionState: TvConnectionState;
  connectionError: string | null;
  onJoinRoom: (code: string) => void;
  onEnterMirrorMode: () => void;
}

export const TvCastModal: React.FC<TvCastModalProps> = ({
  open,
  onClose,
  connectionState,
  connectionError,
  onJoinRoom,
  onEnterMirrorMode
}) => {
  const [tab, setTab] = useState<'cast' | 'mirror'>('cast');
  const [code, setCode] = useState('');
  const [tvUrl, setTvUrl] = useState(`${getPublicAppOrigin()}/?mode=tv`);

  useEffect(() => {
    if (!open) return;
    if (!isLocalDevHost()) {
      setTvUrl(`${getPublicAppOrigin()}/?mode=tv`);
      return;
    }
    fetch('/api/lan-info')
      .then((r) => r.json())
      .then((info) => {
        if (info?.lanIp) {
          const proto = window.location.protocol;
          setTvUrl(`${proto}//${info.lanIp}:${info.port}/?mode=tv`);
        }
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length === 4) {
      onJoinRoom(code.trim());
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-card__top">
          <div className="modal-card__title">
            <Tv size={24} />
            <h2>Play on Your TV!</h2>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={`modal-tab ${tab === 'cast' ? 'modal-tab--active' : ''}`}
            onClick={() => setTab('cast')}
          >
            <Wifi size={16} />
            <span>Wireless TV Cast</span>
          </button>
          <button
            type="button"
            className={`modal-tab ${tab === 'mirror' ? 'modal-tab--active' : ''}`}
            onClick={() => setTab('mirror')}
          >
            <Smartphone size={16} />
            <span>Screen Mirroring</span>
          </button>
        </div>

        {tab === 'cast' ? (
          <div className="modal-body">
            <p className="modal-lead">
              Your phone captures the kid&apos;s movements while your TV shows the big full-screen 3D
              world! Video stays private on your phone.
            </p>

            <div className="step-box">
              <div className="step-num">1</div>
              <div>
                <strong>Open TV Screen on your Smart TV or Laptop</strong>
                <div className="url-chip-row">
                  <code className="url-chip">{tvUrl}</code>
                  <a
                    href="/?mode=tv"
                    target="_blank"
                    rel="noreferrer"
                    className="open-tv-link"
                  >
                    <ExternalLink size={14} />
                    <span>Open TV Tab</span>
                  </a>
                </div>
              </div>
            </div>

            <div className="step-box">
              <div className="step-num">2</div>
              <div style={{ flex: 1 }}>
                <strong>Enter the 4-digit code shown on the TV</strong>
                <form className="code-form" onSubmit={handleSubmit}>
                  <input
                    id="tv-room-code"
                    name="tvRoomCode"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="e.g. 4829"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="code-input"
                  />
                  <button
                    type="submit"
                    className="cta-btn"
                    disabled={code.length !== 4 || connectionState === 'connecting'}
                  >
                    {connectionState === 'connecting' ? 'Pairing…' : 'Connect TV'}
                  </button>
                </form>
                {connectionError && <p className="error-text">{connectionError}</p>}
              </div>
            </div>
          </div>
        ) : (
          <div className="modal-body">
            <p className="modal-lead">
              Mirror your iPhone or Android screen directly to any Apple TV, Chromecast, Smart TV, or
              HDMI cable!
            </p>

            <div className="mirror-grid">
              <div className="mirror-card">
                <h3>📱 iPhone / iPad (AirPlay)</h3>
                <ol>
                  <li>Swipe down from top-right to open Control Center.</li>
                  <li>Tap <strong>Screen Mirroring</strong> and select your TV.</li>
                  <li>Prop your iPhone facing your child &amp; tap Fullscreen below!</li>
                </ol>
              </div>
              <div className="mirror-card">
                <h3>🤖 Android (Cast / Smart View)</h3>
                <ol>
                  <li>Swipe down from top to open Quick Settings.</li>
                  <li>Tap <strong>Cast</strong> or <strong>Smart View</strong> and pick your TV.</li>
                  <li>Prop your phone facing your child &amp; tap Fullscreen below!</li>
                </ol>
              </div>
            </div>

            <button
              type="button"
              className="cta-btn cta-btn--wide"
              onClick={() => {
                onEnterMirrorMode();
                onClose();
              }}
            >
              <Maximize2 size={18} />
              <span>Enter Clean TV Fullscreen Mode</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
