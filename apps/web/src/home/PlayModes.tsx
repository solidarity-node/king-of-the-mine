import type { Race } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { RaceArt } from "../ui/RaceArt.tsx";
import { races } from "../lib/names.ts";

/** The three ways to play from the home page. */
export type PlayMode = "story" | "players" | "bots";

/** The three ways to play, as tiles: the story (when it can open), online against players, or against bots. */
export function PlayModes({
  mode,
  onMode,
  race,
  storyNote,
}: {
  mode: PlayMode;
  onMode: (mode: PlayMode) => void;
  race: Race;
  /** The line under the Story tile; null hides the tile. */
  storyNote: string | null;
}) {
  return (
    <div className="home-modes" role="radiogroup" aria-label="How to play">
      {storyNote !== null && (
        <button
          type="button"
          role="radio"
          aria-checked={mode === "story"}
          className={`home-mode-tile mode-story ${mode === "story" ? "on" : ""}`}
          onClick={() => onMode("story")}
        >
          <span className="home-mode-art">
            <Art name="mine-shaft" size={46} />
          </span>
          <b>Story</b>
          <small>{storyNote}</small>
        </button>
      )}
      <button
        type="button"
        role="radio"
        aria-checked={mode === "players"}
        className={`home-mode-tile mode-online ${mode === "players" ? "on" : ""}`}
        onClick={() => onMode("players")}
      >
        <span className="home-mode-art">
          <RaceArt race={race} size={42} />
          <RaceArt race={(race + 1) % races.length} size={42} />
        </span>
        <b>Online</b>
        <small>Vs players</small>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={mode === "bots"}
        className={`home-mode-tile mode-bots ${mode === "bots" ? "on" : ""}`}
        onClick={() => onMode("bots")}
      >
        <span className="home-mode-art">
          <Art name="hero-engineer" size={46} />
        </span>
        <b>Bots</b>
        <small>Practice</small>
      </button>
    </div>
  );
}
