import './ui/styles.css';
import { bundledLevels } from './data/bundledLevels';
import { mountApp } from './ui/app';
import { registerServiceWorker } from './ui/pwa';

const root = document.querySelector<HTMLElement>('#app');
if (root === null) {
  throw new Error('Missing #app element');
}

mountApp(root, bundledLevels);
registerServiceWorker();
