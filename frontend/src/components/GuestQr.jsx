import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'

// A QR code for the entrance: guests scan it, type their name and see their table.
export default function GuestQr({ planId, onClose }) {
  const ref = useRef(null)
  const [svg, setSvg] = useState('')
  const url = `${location.origin}${location.pathname}?find=${planId}`
  useEffect(() => { ref.current?.showModal() }, [])
  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#4a0f24', light: '#ffffff' } }).then(setSvg)
  }, [url])

  return (
    <dialog ref={ref} className="modal qr-modal" onClose={onClose} aria-labelledby="qr-title">
      <div className="qr-body">
        <header>
          <h3 id="qr-title">📱 Find your seat</h3>
          <button type="button" className="tag del" onClick={() => ref.current.close()} aria-label="Close">×</button>
        </header>
        <p className="muted">Print this for the entrance. Guests scan it, type their name, and see their table on the floor plan. No app needed.</p>
        <div className="qr" role="img" aria-label="QR code for the seat finder" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="qr-caption">Scan to find your table · <span lang="hi">अपनी टेबल खोजें</span></p>
        <a className="qr-link" href={url} target="_blank" rel="noreferrer">{url}</a>
        <footer>
          <button type="button" className="btn ghost" onClick={() => navigator.clipboard?.writeText(url)}>Copy link</button>
          <button type="button" className="btn" onClick={() => window.print()}>🖨 Print</button>
        </footer>
      </div>
    </dialog>
  )
}
