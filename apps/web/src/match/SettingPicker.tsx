import type { RowSetting } from "./actions/rows.ts";

/** The options of a row's setting, as a row of buttons with their meters out of 5. */
export function SettingPicker({ setting }: { setting: RowSetting }) {
  return (
    <div className="setting" role="radiogroup" aria-label={setting.label}>
      {setting.options.map((option, i) => (
        <button
          type="button"
          key={option.name}
          role="radio"
          aria-checked={i === setting.chosen}
          className={i === setting.chosen ? "on" : ""}
          onClick={() => setting.pick(i)}
        >
          <b>{option.name}</b>
          {option.lines.map((line) => (
            <small key={line.tone}>
              {line.text}
              {line.meter > 0 && (
                <span className={`meter ${line.tone}`} aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((pip) => (
                    <i key={pip} className={pip <= line.meter ? "on" : ""} />
                  ))}
                </span>
              )}
            </small>
          ))}
        </button>
      ))}
    </div>
  );
}
