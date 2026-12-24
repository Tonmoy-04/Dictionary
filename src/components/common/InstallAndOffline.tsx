import { useEffect, useState } from 'react'
import { Download, WifiOff, X } from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function isIOS() {
  return /iPad|iPhone|iPod/i.test(navigator.userAgent)
}

export function InstallAndOffline() {
  const [offline, setOffline] = useState(!navigator.onLine)
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent>()
  const [installed, setInstalled] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('install-prompt-dismissed') === 'true')

  useEffect(() => {
    const updateNetwork = () => setOffline(!navigator.onLine)
    const updateInstalled = () => setInstalled(window.matchMedia('(display-mode: standalone)').matches)
    const capturePrompt = (event: Event) => {
      event.preventDefault()
      const installEvent = event as BeforeInstallPromptEvent
      if (!dismissed) setPromptEvent(installEvent)
    }
    window.addEventListener('online', updateNetwork)
    window.addEventListener('offline', updateNetwork)
    window.addEventListener('beforeinstallprompt', capturePrompt)
    window.addEventListener('appinstalled', updateInstalled)
    updateInstalled()
    return () => {
      window.removeEventListener('online', updateNetwork)
      window.removeEventListener('offline', updateNetwork)
      window.removeEventListener('beforeinstallprompt', capturePrompt)
      window.removeEventListener('appinstalled', updateInstalled)
    }
  }, [dismissed])

  async function installApp() {
    if (!promptEvent) {
      setShowGuide(true)
      return
    }
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    if (choice.outcome === 'dismissed') {
      localStorage.setItem('install-prompt-dismissed', 'true')
      setDismissed(true)
    }
    setPromptEvent(undefined)
  }

  function dismissGuide() {
    localStorage.setItem('install-prompt-dismissed', 'true')
    setDismissed(true)
    setShowGuide(false)
  }

  return (
    <>
      {offline && <div className="offline-banner" role="status"><WifiOff size={16} /> Offline - progress is saved locally</div>}
      {!installed && !dismissed && (
        <button className="install-fab" onClick={installApp}><Download size={18} /> Install App</button>
      )}
      {showGuide && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="install-title">
          <div className="install-modal">
            <button className="modal-close" onClick={dismissGuide} aria-label="Close"><X size={18} /></button>
            <h2 id="install-title">Install BCS Vocabulary Master</h2>
            {isIOS() ? (
              <ol>
                <li>Open this app in Safari.</li>
                <li>Tap the Share button at the bottom of the screen.</li>
                <li>Select <strong>Add to Home Screen</strong>.</li>
                <li>Confirm the name and tap <strong>Add</strong>.</li>
                <li>Open the app from your Home Screen.</li>
              </ol>
            ) : (
              <ol>
                <li>Open the app menu in Chrome.</li>
                <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Confirm the installation.</li>
              </ol>
            )}
          </div>
        </div>
      )}
    </>
  )
}
