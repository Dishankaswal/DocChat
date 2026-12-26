import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { initTheme } from './utils/theme';
import './styles/design-system.css';
import './index.css';
import './styles/sidebar.css';
import './styles/workspace.css';
import './styles/documents.css';
import './styles/settings.css';
import './styles/help.css';
import './styles/motion.css';

initTheme();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary><App /></ErrorBoundary>
  </React.StrictMode>
);
