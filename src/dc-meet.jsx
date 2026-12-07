import { createRoot } from 'react-dom/client';
import MeetPage, { callOwner } from './components/meet/MeetPage';
import './components/meet/meet.css';

function mount() {
  const host = document.getElementById('ufq-meet');
  if (host && !host.closest('x-dc') && window.Ufq) {
    if (host.dataset.ready) return;
    host.dataset.ready = '1';
    createRoot(host).render(<MeetPage />);
    return;
  }

  /* a second connection from the framed page would throw the first one out of the room */
  if (!host && callOwner()) return;

  /* Mini-Meet global persistence when user is on another UFQ page */
  if (!host && window.Ufq && sessionStorage.getItem('ufq_meet_session')) {
    let miniHost = document.getElementById('ufq-meet-mini');
    if (!miniHost) {
      miniHost = document.createElement('div');
      miniHost.id = 'ufq-meet-mini';
      document.body.appendChild(miniHost);
      createRoot(miniHost).render(<MeetPage miniOnly={true} />);
    }
    return;
  }

  if (!document.getElementById('ufq-meet-mini')) {
    setTimeout(mount, 80);
  }
}

mount();
