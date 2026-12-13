import { avatarArt, type NameCheck, type PlayerProfile } from "@kingofthemine/core";
import { nameRuleText, type NameRule } from "../lib/names.ts";
import { Avatar } from "../ui/Avatar.tsx";
import { nameCheckText, nameCheckTone, nameWaitsFor, saveCostText } from "./cardText.ts";

/** The back of one's own card: the avatars the level opens, the name and its check, and the save on chain. */
export function CardBack({
  flipped,
  level,
  profile,
  draftAvatar,
  onAvatar,
  draftName,
  onName,
  hasName,
  nameRule,
  nameChanged,
  check,
  ready,
  step,
  onSave,
  onCancel,
}: {
  flipped: boolean;
  level: number;
  profile: PlayerProfile | null;
  draftAvatar: number;
  onAvatar: (avatar: number) => void;
  draftName: string;
  onName: (name: string) => void;
  /** Whether the player has a name already: a new one costs diamonds. */
  hasName: boolean;
  /** What a name may be, from the server; null until it is read. */
  nameRule: NameRule | null;
  nameChanged: boolean;
  check: NameCheck | null;
  ready: boolean;
  /** What the save is doing now; null when it is not running. */
  step: string | null;
  onSave: () => void;
  onCancel: () => void;
}) {
  // Only the face on top takes the keyboard's focus.
  const tabIndex = flipped ? 0 : -1;
  const waitsFor = nameWaitsFor(hasName, level, nameRule);
  return (
    <section className="mcard-face mcard-back-face" aria-hidden={!flipped}>
      <h2>Your avatar</h2>
      <div className="mcard-avatars" role="radiogroup" aria-label="Avatar">
        {avatarArt.map((art, i) => {
          const need = profile?.avatarLevels[i] ?? 1;
          const locked = level < need;
          return (
            <button
              type="button"
              key={art.name}
              role="radio"
              aria-checked={draftAvatar === i}
              aria-disabled={locked}
              className={`mcard-av ${draftAvatar === i ? "on" : ""} ${locked ? "locked" : ""}`}
              onClick={() => !locked && onAvatar(i)}
              tabIndex={tabIndex}
            >
              <Avatar index={i} size={44} />
              <small>{locked ? `🔒 Lv ${need}` : art.name}</small>
            </button>
          );
        })}
      </div>
      <label className="mcard-field">
        <span>Your name</span>
        <input
          value={draftName}
          maxLength={nameRule?.max}
          autoComplete="off"
          spellCheck={false}
          placeholder={nameRule ? nameRuleText(nameRule) : undefined}
          onChange={(event) => onName(event.target.value.toLowerCase())}
          disabled={waitsFor !== null}
          tabIndex={tabIndex}
        />
        <small className={`mcard-check ${nameCheckTone(nameChanged, check)}`} aria-live="polite">
          {nameCheckText(nameChanged, draftName, check, waitsFor)}
        </small>
      </label>
      <p className="mcard-warn">
        Public and permanent on the chain, even after you change it: don't use your real name.
      </p>
      <button type="button" className="mcard-save" disabled={!ready} onClick={onSave} tabIndex={tabIndex}>
        {step ?? "Save on chain"}
      </button>
      <p className="mcard-cost">{saveCostText(nameChanged, check)}</p>
      <button
        type="button"
        className="ranking-link mcard-cancel"
        disabled={!!step}
        onClick={onCancel}
        tabIndex={tabIndex}
      >
        Cancel
      </button>
    </section>
  );
}
