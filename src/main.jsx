import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { TipProvider } from './components/ui/Tip.jsx';
import './styles/theme.css';
import './styles/app.css';
import './styles/shell.css';
import './styles/stadium.css';
import './styles/matchday.css';
import './styles/catchup.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <TipProvider>
      <App />
    </TipProvider>
  </StrictMode>,
);
