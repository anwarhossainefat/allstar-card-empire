import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/work-sans';
import './styles.css';
import { App } from './App';
import { unlockAudio } from './ui/sound';
import { preloadCards } from './cards/PlayingCard';
import { preloadAvatars } from './ui/avatars';

// Browsers only allow sound after a tap or click; get the audio ready on the first one.
window.addEventListener('pointerdown', unlockAudio, { once: true });

// Fetch the card and avatar images once the page has loaded, so the first deal shows no gaps.
window.addEventListener(
  'load',
  () => {
    preloadCards();
    preloadAvatars();
  },
  { once: true },
);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element in index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
