import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ErrorScreen } from './components/ErrorScreen'
import './index.css'
import './monaco/setup'
import { NotificationsProvider } from './notifications'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>
      <NotificationsProvider>
        <App />
      </NotificationsProvider>
    </ErrorScreen>
  </StrictMode>
)
