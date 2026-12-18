import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { SanctumLinkWidget } from './SanctumLinkWidget';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <SanctumLinkWidget />
  </React.StrictMode>
);