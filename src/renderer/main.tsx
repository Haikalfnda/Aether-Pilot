import React from 'react';
import ReactDOM from 'react-dom/client';
import { DockApp } from './dock/DockApp';
import { OverlayApp } from './overlay/OverlayApp';
import './styles.css';

const params = new URLSearchParams(window.location.search);
const view = params.get('view') === 'overlay' ? 'overlay' : 'dock';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{view === 'overlay' ? <OverlayApp /> : <DockApp />}</React.StrictMode>
);
