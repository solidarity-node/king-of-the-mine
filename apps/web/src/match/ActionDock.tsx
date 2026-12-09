import { useLayoutEffect, useRef, useState } from "react";
import { Art } from "../ui/Art.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { ActionButtons, HelpButton } from "./ActionButtons.tsx";
import type { ActionProps, ActionRow, SheetItem } from "./actions/rows.ts";
import { actionSheets, dockItems, type DockKey } from "./actions/sheets.ts";
import { loadTrapSetting, saveTrapSetting } from "./actions/trapSetting.ts";
import { QuickBar } from "./QuickBar.tsx";
import { SettingPicker } from "./SettingPicker.tsx";

// The actions of the match screen: what threatens you shows as red bars on
// top (Threats.tsx); everything else sits behind a dock of four buttons
// (build, heroes, attack, tap) that opens a sheet of short rows. The sheet
// rises half way and dims nothing, so the player keeps tapping the crystal
// while choosing. Every row and every alert has a "?" that unfolds what the
// action does, in plain words.

/** The dock at the bottom of the screen, and the sheet it opens; `glow` makes one button pulse, pointed at by the story guide. */
export function ActionDock({
  glow,
  onSheet,
  ...props
}: ActionProps & {
  glow?: DockKey;
  /** Where the open sheet's top stands, in pixels from the top of the window, as it opens, grows or closes (null). */
  onSheet: (top: number | null) => void;
}) {
  const [open, setOpen] = useState<DockKey | null>(null);
  const sheet = useRef<HTMLElement>(null);
  // The sheet's top where it comes to rest: where it stands now, less how far its slide still has to go.
  useLayoutEffect(() => {
    const element = sheet.current;
    if (!open || !element) return onSheet(null);
    const report = () =>
      onSheet(element.getBoundingClientRect().top - new DOMMatrix(getComputedStyle(element).transform).m42);
    report();
    const watch = new ResizeObserver(report);
    watch.observe(element);
    return () => watch.disconnect();
  }, [open, onSheet]);
  const [help, setHelp] = useState<string | null>(null);
  const [trapSetting, setTrapSetting] = useState(loadTrapSetting);
  const pickTrap = (i: number) => {
    setTrapSetting(i);
    saveTrapSetting(i);
  };
  const { sheets, counts, title } = actionSheets(props, { chosen: trapSetting, pick: pickTrap });

  return (
    <>
      {!open && props.me.workshop && <QuickBar {...props} />}
      <Sheet
        ref={sheet}
        half
        open={!!open}
        title={open ? title(open) : ""}
        label={open ? title(open) : undefined}
        onClose={() => setOpen(null)}
      >
        {open && (
          <SheetRows
            items={sheets[open]}
            help={help}
            onHelp={(key) => setHelp(help === key ? null : key)}
            act={props.act}
          />
        )}
      </Sheet>
      <nav className="dock" aria-label="Actions">
        <div className="dock-inner">
          {dockItems.map((item) => (
            <button
              type="button"
              key={item.key}
              className={`${open === item.key ? "on" : ""} ${glow === item.key && open !== item.key ? "glow" : ""}`}
              aria-expanded={open === item.key}
              aria-label={`${title(item.key)}${counts[item.key] ? `, ${counts[item.key]} available` : ""}`}
              onClick={() => setOpen(open === item.key ? null : item.key)}
            >
              <Art name={item.art} size={30} />
              <span>{title(item.key)}</span>
              {counts[item.key] > 0 && <b className="ready">{counts[item.key]}</b>}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}

/** The rows of the open sheet, under their section titles. */
function SheetRows({
  items,
  help,
  onHelp,
  act,
}: {
  items: SheetItem[];
  /** The key of the row whose help is unfolded. */
  help: string | null;
  onHelp: (key: string) => void;
  act: ActionProps["act"];
}) {
  return (
    <div className="arows">
      {items.length === 0 && <p className="hint center">Nobody to attack right now.</p>}
      {items.map((item) =>
        "title" in item ? (
          <h4 key={`title-${item.title}`} className="arows-title">
            {item.title}
          </h4>
        ) : (
          <SheetRow key={item.key} row={item} helpOpen={help === item.key} onHelp={() => onHelp(item.key)} act={act} />
        ),
      )}
    </div>
  );
}

/** A row of a sheet: its picture, name and "?", what it does now, its buttons, its setting. */
function SheetRow({
  row,
  helpOpen,
  onHelp,
  act,
}: {
  row: ActionRow;
  helpOpen: boolean;
  onHelp: () => void;
  act: ActionProps["act"];
}) {
  return (
    <div className={`arow ${row.best ? "best" : ""}`}>
      <Art name={row.art} size={40} />
      <span className="arow-text">
        <b>
          {row.name}
          {row.badge && <small className="badge">{row.badge}</small>}
          <HelpButton name={row.name} open={helpOpen} onToggle={onHelp} />
        </b>
        <small>{row.what}</small>
      </span>
      <ActionButtons buttons={row.buttons} act={act} />
      {row.setting && <SettingPicker setting={row.setting} />}
      {helpOpen && <p className="action-help">{row.help}</p>}
    </div>
  );
}
