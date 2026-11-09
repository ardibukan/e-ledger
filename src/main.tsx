// import {createRoot} from 'react-dom/client';
// import "@fontsource-variable/google-sans-flex";
// import App from './App.tsx';
// import './index.css';

// createRoot(document.getElementById('root')!).render(<App />);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import '@fontsource-variable/google-sans-flex';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);