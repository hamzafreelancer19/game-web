import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Initialize Playgama Bridge SDK if available on window
if (typeof window !== 'undefined' && (window as any).bridge) {
  (window as any).bridge.initialize().then(() => {
    console.log('Playgama Bridge SDK initialized successfully.');
  }).catch((err: any) => {
    console.log('Playgama Bridge init error:', err);
  });
}

createRoot(document.getElementById('root')!).render(<App />);


