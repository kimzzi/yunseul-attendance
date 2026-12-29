import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router';
import { AuthProvider } from './hooks/useAccount';
import { AdminGate, AuthGate, Layout } from './components/Workspace';
import { Guide, Home, Login, NotFound } from './pages/Public';
import Schedule from './pages/Schedule';
import Password from './pages/Password';
import Directory from './pages/Directory';
import { SessionDetail, SessionEditor } from './pages/Sessions';
import Settlement from './pages/Settlement';
import './style.css';

createRoot(document.getElementById('root')).render(
  <StrictMode><HashRouter><AuthProvider><Routes>
    <Route element={<Layout />}>
      <Route index element={<Home />} />
      <Route path="login" element={<Login />} />
      <Route path="guide" element={<Guide />} />
      <Route element={<AuthGate />}>
        <Route path="schedule" element={<Schedule />} />
        <Route path="account/password" element={<Password />} />
        <Route path="sessions/:id" element={<SessionDetail />} />
        <Route path="settlement/instructors" element={<Settlement mode="instructors" />} />
        <Route element={<AdminGate />}>
          <Route path="centers" element={<Directory key="centers" kind="centers" />} />
          <Route path="instructors" element={<Directory key="instructors" kind="instructors" />} />
          <Route path="sessions/new" element={<SessionEditor />} />
          <Route path="sessions/:id/edit" element={<SessionEditor edit />} />
          <Route path="settlement/centers" element={<Settlement mode="centers" />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Route>
  </Routes></AuthProvider></HashRouter></StrictMode>
);
