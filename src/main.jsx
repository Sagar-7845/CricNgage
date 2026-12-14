import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { StatusBar } from './components/StatusBar.jsx';
import { startPwa } from './net/pwa.js';
import { TipProvider } from './components/ui/Tip.jsx';
import './styles/fonts.css';
import './styles/theme.css';
import './styles/app.css';
import './styles/shell.css';
import './styles/stadium.css';
import './styles/matchday.css';
import './styles/catchup.css';
import './styles/experiences.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <TipProvider>
      <StatusBar />
      <App />
    </TipProvider>
  </StrictMode>,
);

if (import.meta.env.PROD) startPwa();
