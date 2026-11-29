import { Game } from './game.js';

// Prevent browser gestures (double-tap zoom, pinch zoom, context menu) on mobile & desktop
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  },
  { passive: false }
);

const canvas = document.getElementById('game-canvas');
const rotateOverlay = document.getElementById('rotate-overlay');
const touchControls = document.getElementById('touch-controls');

const game = new Game(canvas, rotateOverlay, touchControls);
game.start();
