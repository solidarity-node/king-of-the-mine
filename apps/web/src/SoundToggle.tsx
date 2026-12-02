import { useEffect, useState } from "react";
import { onSoundChange, setSoundOn, soundOn, unlockSound } from "./sound.ts";

/** Turns the noises of the game on or off (sound.ts); the choice stays on the device. */
export function SoundToggle({ className = "sound-toggle" }: { className?: string }) {
  const [on, setOn] = useState(soundOn);
  useEffect(() => onSoundChange(setOn), []);
  return (
    <button
      type="button"
      className={className}
      aria-pressed={on}
      onClick={() => {
        unlockSound();
        setSoundOn(!on);
      }}
    >
      <SpeakerIcon on={on} />
      <span>
        Sound: {on ? "on" : "off"}
        <small>The noises of the cave and of the match</small>
      </span>
    </button>
  );
}

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
      <path d="M5 12.5h5l7-6v19l-7-6H5z" fill="#ffd25a" stroke="#160f24" strokeWidth="2.4" strokeLinejoin="round" />
      {on ? (
        <path d="M21 11.5c2.4 2.4 2.4 6.6 0 9M24.5 8c4.4 4.4 4.4 11.6 0 16" fill="none" stroke="#160f24" strokeWidth="2.4" strokeLinecap="round" />
      ) : (
        <path d="M21.5 12.5l7 7M28.5 12.5l-7 7" fill="none" stroke="#160f24" strokeWidth="2.6" strokeLinecap="round" />
      )}
    </svg>
  );
}
