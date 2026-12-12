import './ui/style.css';
import { App } from './ui/app';

// Keep the page itself from scrolling / bouncing on mobile browsers (panels may still scroll).
document.addEventListener(
  'touchmove',
  (e) => {
    if (!(e.target as HTMLElement).closest?.('.panel')) e.preventDefault();
  },
  { passive: false },
);
document.addEventListener('contextmenu', (e) => e.preventDefault());

const app = new App();
// ?debug exposes the app for automated playtesting
if (new URLSearchParams(location.search).has('debug')) (window as unknown as { __app: App }).__app = app;
