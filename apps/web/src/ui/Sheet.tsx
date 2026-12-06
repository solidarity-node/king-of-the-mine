import type { ReactNode } from "react";

/**
 * A sheet that slides up from the bottom (match/dock.css), over a backdrop
 * that closes it: its title and ✕ on top, then `children`. It stays in the
 * page while closed, so that it slides out instead of vanishing; its title
 * and children show only while it is open.
 */
export function Sheet({
  open,
  title,
  label,
  onClose,
  children,
}: {
  open: boolean;
  title: ReactNode;
  /** Its name for screen readers. */
  label: string | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <>
      {open && <div className="sheet-backdrop" onClick={onClose} />}
      <section className={`sheet ${open ? "open" : ""}`} aria-hidden={!open} aria-label={label}>
        {open && (
          <>
            <div className="sheet-head">
              <b>{title}</b>
              <button type="button" className="btn small" onClick={onClose} aria-label="Close">
                ✕
              </button>
            </div>
            {children}
          </>
        )}
      </section>
    </>
  );
}
