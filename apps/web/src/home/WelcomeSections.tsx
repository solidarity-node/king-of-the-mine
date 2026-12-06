import { Race, type HelpFacts, type PlayerProfile } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { CrownIcon } from "../ui/Logo.tsx";
import { RaceArt } from "../ui/RaceArt.tsx";
import { races } from "../lib/names.ts";
import { LevelChip } from "../profile/Progress.tsx";
import { steps, unlockText } from "./welcomeText.ts";

// The sections of the welcome page between the face-off and the sign-in.

const perks = [
  { name: "Story", text: "saved on every device", art: <Art name="mine-shaft" size={34} /> },
  { name: "Ranked", text: "climb the ranking", art: <CrownIcon size={34} /> },
  {
    name: "Friends",
    text: "play together",
    art: (
      <>
        <RaceArt race={Race.Gnome} size={30} />
        <RaceArt race={Race.Goblin} size={30} />
      </>
    ),
  },
];

/** For a guest: what signing in gives, and the button that brings the sign-in. */
export function GuestPerks({ onSignIn }: { onSignIn: () => void }) {
  return (
    <section className="vs-join" aria-label="What signing in gives">
      <h2>Sign in for the whole mine</h2>
      <ul>
        {perks.map((perk) => (
          <li key={perk.name}>
            <span className="vs-perk">{perk.art}</span>
            {perk.name}
            <small>{perk.text}</small>
          </li>
        ))}
      </ul>
      <button type="button" className="vs-go" onClick={onSignIn}>
        Sign in<small>with an email or a wallet · free</small>
      </button>
    </section>
  );
}

/** How a match goes, in four steps. */
export function MatchSteps() {
  return (
    <section className="vs-sec">
      <h2>
        How a match goes<small>Three things to do, all at once.</small>
      </h2>
      <ol className="vs-steps">
        {steps.map((step) => (
          <li key={step.title} className={step.title === "Win" ? "win" : ""}>
            <Art name={step.art} size={52} />
            <div>
              <b>{step.title}</b>
              <span>{step.text}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The player's level, the races it unlocks, and the titles it earns (the server's; empty until they are read). */
export function LevelsAndTitles({ profile, titles }: { profile: PlayerProfile | null; titles: HelpFacts["titles"] }) {
  const level = profile?.level ?? 1;
  return (
    <section className="vs-sec">
      <h2>
        Level up, unlock more<small>Every match gives experience. Levels never stop.</small>
      </h2>
      {profile && (
        <p className="vs-level">
          You are <LevelChip profile={profile} />
        </p>
      )}
      <ul className="vs-unlocks">
        {races.map(({ race, name }) => {
          const need = profile?.raceLevels[race] ?? 1;
          return (
            <li key={name} className={level < need ? "locked" : ""}>
              <RaceArt race={race} size={46} />
              {name}
              <small>{unlockText(need, level)}</small>
            </li>
          );
        })}
      </ul>
      <ol className="vs-titles" aria-label="Titles">
        {titles.map((title) => (
          <li key={title.title} className={level >= title.level ? "on" : ""}>
            <span>
              {title.title}
              <small>Lv {title.level}</small>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
