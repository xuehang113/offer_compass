import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/index.css';
import { seedIfNeeded } from './seed';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

// The stores read localStorage once, when they load, so any first-visit data has to be in place
// before App (and with it the stores) is imported.
seedIfNeeded()
  .then(() => import('./App'))
  .then(({ default: App }) => {
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
  });
