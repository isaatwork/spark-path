import './style.css';
import { initApp } from './ui/app';

const start = () => initApp();
// wait (briefly) for web fonts so Phaser text uses them
if (document.fonts?.ready) Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]).then(start);
else start();
