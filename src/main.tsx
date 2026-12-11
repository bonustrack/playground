import './polyfill';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Guard } from './components/Guard';
import { prepareNetwork } from './net/connection';
import './styles.css';

(window as Window & { pgBooted?: boolean }).pgBooted = true;
void prepareNetwork();

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Guard label="Playground" look="page">
        <App />
      </Guard>
    </StrictMode>,
  );
}
