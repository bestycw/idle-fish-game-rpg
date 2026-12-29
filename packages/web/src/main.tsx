import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from '@/components/game/ErrorBoundary';
import './index.css';
import './console.css';
import './game-stage.css';
import './partner-stage.css';
import './adventure-world.css';
import './battle-recovery.css';
import './equipment-rarity.css';
import './equipment-fit.css';
import './quick-hunt.css';
import './workshop.css';
import './moon-pass.css';
import './night-pass.css';
import './workbench-ui.css';
import './unified-theme.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
