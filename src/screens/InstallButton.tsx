import { useState } from 'react'
import { Download, MoreVertical, PlusSquare, Share } from 'lucide-react'
import { useApp } from '../app/context'
import { isIosSafari, promptInstall, useInstall } from '../app/install'
import { Sheet } from '../components/ui'

/** "Install app" button for the top bar. Hidden once the app is installed. */
export function InstallButton() {
  const { toast } = useApp()
  const { installed, canPrompt, platform } = useInstall()
  const [helpOpen, setHelpOpen] = useState(false)

  if (installed) return null

  const onClick = async () => {
    if (canPrompt) {
      const outcome = await promptInstall()
      if (outcome === 'accepted') toast('Installing Account Books…')
      if (outcome !== null) return
    }
    setHelpOpen(true)
  }

  return (
    <>
      <button type="button" className="btn btn--soft btn--sm install-btn" onClick={onClick}>
        <Download size={16} aria-hidden /> Install app
      </button>
      <Sheet
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Install Account Books"
        description="Get an icon on your home screen. It opens full-screen and works offline."
      >
        <InstallSteps platform={platform} />
      </Sheet>
    </>
  )
}

function InstallSteps({ platform }: { platform: ReturnType<typeof useInstall>['platform'] }) {
  if (platform === 'ios') {
    return (
      <div className="install">
        {!isIosSafari() && (
          <p className="info">On iPhone and iPad, apps can only be installed from <strong>Safari</strong>. Open this page in Safari first.</p>
        )}
        <ol className="install__steps">
          <li><span className="install__num">1</span><span>Tap the <strong>Share</strong> button <Share size={16} aria-label="Share icon" className="install__icon" /> at the bottom of Safari.</span></li>
          <li><span className="install__num">2</span><span>Scroll down and choose <strong>Add to Home Screen</strong> <PlusSquare size={16} aria-hidden className="install__icon" />.</span></li>
          <li><span className="install__num">3</span><span>Tap <strong>Add</strong>.</span></li>
        </ol>
        <p className="install__note">
          <strong>Install before you start recording.</strong> On iPhone, the Home Screen app keeps its own books, separate from Safari. To move books
          you already made in Safari, use Backup &amp; export → Download backup, then Restore inside the installed app.
        </p>
      </div>
    )
  }
  if (platform === 'android') {
    return (
      <div className="install">
        <ol className="install__steps">
          <li><span className="install__num">1</span><span>Open the browser menu <MoreVertical size={16} aria-label="menu icon" className="install__icon" /> (top-right in Chrome).</span></li>
          <li><span className="install__num">2</span><span>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</span></li>
          <li><span className="install__num">3</span><span>Confirm with <strong>Install</strong>.</span></li>
        </ol>
        <p className="install__note">Your books stay where they are. The installed app and this browser share the same storage on this phone.</p>
      </div>
    )
  }
  return (
    <div className="install">
      <ol className="install__steps">
        <li><span className="install__num">1</span><span>In <strong>Chrome</strong> or <strong>Edge</strong>, click the install icon at the right end of the address bar.</span></li>
        <li><span className="install__num">2</span><span>Or open the browser menu and choose <strong>Install Account Books</strong> (in Edge: Apps → Install this site as an app).</span></li>
      </ol>
      <p className="install__note">On a Mac in Safari, choose File → <strong>Add to Dock</strong>. Firefox can't install web apps: keep using it here, or open the same link in Chrome or Edge.</p>
    </div>
  )
}
