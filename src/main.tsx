import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const initialTheme = localStorage.getItem('uiTheme');
if (initialTheme === 'wrb' || initialTheme === 'neu' || initialTheme === 'blackblue') {
  document.documentElement.setAttribute('data-theme', initialTheme);
} else {
  document.documentElement.setAttribute('data-theme', 'neu');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
