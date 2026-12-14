import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './locales/i18n'
import './index.css'
import App from './App.jsx'

const FALLBACK_MUSIC_NOTE_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#1e1b4b"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
      <linearGradient id="note" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#818cf8"/>
        <stop offset="100%" stop-color="#38bdf8"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" fill="url(#bg)"/>
    <path d="M76 32v40.5c0 8-6.7 14.5-15 14.5s-15-6.5-15-14.5S52.7 58 61 58c3.1 0 6 .9 8.4 2.4V42l-22 5.5V77c0 8-6.7 14.5-15 14.5S17.4 85 17.4 77s6.7-14.5 15-14.5c3.1 0 6 .9 8.4 2.4V38.5c0-2.8 1.9-5.3 4.6-6l24-6c3.8-.9 6.6 1.9 6.6 5.5z" transform="translate(12, 0)" fill="url(#note)"/>
  </svg>`
)}`;

// Global fallback for broken <img> (keep circular User/Artist avatars using their own initials/fallback)
window.addEventListener(
  'error',
  (event) => {
    const target = event.target;
    if (!(target instanceof HTMLImageElement)) return;
    const avatarRoot = target.closest('.MuiAvatar-root');
    if (avatarRoot && !avatarRoot.classList.contains('MuiAvatar-rounded')) return;
    if (target.dataset.mfFallbackApplied === '1') return;

    target.dataset.mfFallbackApplied = '1';
    target.src = FALLBACK_MUSIC_NOTE_SVG;
  },
  true
);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
