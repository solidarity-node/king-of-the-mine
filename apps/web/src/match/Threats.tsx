import { useState } from "react";
import { Art } from "../ui/Art.tsx";
import { ActionButtons, HelpButton } from "./ActionButtons.tsx";
import type { ActionProps } from "./actions/rows.ts";
import { threatsOf } from "./actions/threats.ts";

/** The attacks coming at me, as red bars that say what to do (green once I am safe). */
export function Threats(props: ActionProps) {
  const [help, setHelp] = useState<string | null>(null);
  const threats = threatsOf(props);
  if (threats.length === 0) return null;
  return (
    <section className="threats" aria-label="Under attack">
      {threats.map((x) => (
        <div key={x.key} className={`threat-bar ${x.tone}`}>
          <Art name={x.art} size={34} />
          <span className="threat-text">
            <b>
              {x.text}
              {x.help && (
                <HelpButton
                  name={x.button?.label ?? x.text}
                  open={help === x.key}
                  onToggle={() => setHelp(help === x.key ? null : x.key)}
                />
              )}
            </b>
            {x.detail && <small>{x.detail}</small>}
          </span>
          {x.button && <ActionButtons buttons={[x.button]} act={props.act} />}
          {x.help && help === x.key && <p className="action-help">{x.help}</p>}
        </div>
      ))}
    </section>
  );
}
