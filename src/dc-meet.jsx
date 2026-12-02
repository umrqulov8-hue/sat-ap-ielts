import { createRoot } from 'react-dom/client';
import MeetPage from './components/meet/MeetPage';
import './components/meet/meet.css';

function mount() {
  const host = document.getElementById('ufq-meet');
  if (!host || host.closest('x-dc') || !window.Ufq) {
    setTimeout(mount, 80);
    return;
  }
  if (host.dataset.ready) return;
  host.dataset.ready = '1';
  createRoot(host).render(<MeetPage />);
}

mount();
