import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router'
import './index.css'
import { App } from './App'
import { LiveAnnouncerProvider } from './components/ui/LiveAnnouncer'

const root = document.getElementById('root')
if (!root) throw new Error('Root element not found')

createRoot(root).render(
  <LiveAnnouncerProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/edit/:templateId" element={<App />} />
        <Route path="/edit/:templateId/preview" element={<App />} />
        <Route path="/edit/:templateId/print" element={<App />} />
        <Route path="/print" element={<App />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </LiveAnnouncerProvider>
)
