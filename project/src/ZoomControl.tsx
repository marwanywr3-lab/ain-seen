import { useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "./Dialog";
import { setZoom, useZoom, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from "./zoom";

const text = (n: number) => `${n.toLocaleString("ar-SA")}٪`;
/** Changes the size of the page. The button and its window keep their own size, so they are always there to go back with. */
export function ZoomControl() {
  const zoom = useZoom();
  const [open, setOpen] = useState(false);
  const own = { zoom: 100 / zoom, "--page-zoom": 1 } as CSSProperties;
  return (
    <>
      <button type="button" className="zoom-button" style={zoom < 100 ? own : undefined} aria-label={`حجم العرض ${text(zoom)}`} onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" aria-hidden="true"><circle cx="10.500" cy="10.500" r="6.500" /><path d="M15.500 15.500L21 21M7.500 10.500h6M10.500 7.500v6" /></svg>
        {text(zoom)}
      </button>
      {open && createPortal(
        <div style={own}>
          <Dialog title="حجم العرض" onClose={() => setOpen(false)}>
            <div className="zoom-editor">
              <strong role="status">{text(zoom)}</strong>
              <div className="zoom-row">
                <button type="button" aria-label="تصغير" disabled={zoom <= ZOOM_MIN} onClick={() => setZoom(zoom - ZOOM_STEP)}>−</button>
                <input type="range" aria-label="حجم العرض" min={ZOOM_MIN} max={ZOOM_MAX} step={ZOOM_STEP} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
                <button type="button" aria-label="تكبير" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom(zoom + ZOOM_STEP)}>+</button>
              </div>
              <button type="button" className="primary" disabled={zoom === 100} onClick={() => setZoom(100)}>رجوع ١٠٠٪</button>
            </div>
          </Dialog>
        </div>,
        document.body,
      )}
    </>
  );
}
