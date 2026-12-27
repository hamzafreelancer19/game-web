import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import bridge from '@playgama/bridge';

// Initialize Playgama Bridge SDK immediately and send game_ready signal
bridge.initialize().then(() => {
  console.log('Playgama Bridge SDK initialized successfully.');
  try {
    // Send game_ready signal to satisfy Playgama platform 30s check
    if ((bridge as any).platform?.sendMessage) {
      (bridge as any).platform.sendMessage('game_ready');
    }
  } catch (e) {
    console.log('game_ready signal exception:', e);
  }
}).catch((err) => {
  console.error('Playgama Bridge initialization failed:', err);
});

createRoot(document.getElementById('root')!).render(<App />);
