import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './progress.css';
import './results.css';
import './account.css';
import './feedback.css';
import './media.css';
import './classroom.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

