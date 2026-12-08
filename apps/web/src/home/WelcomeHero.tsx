import { Race } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { TitleLogo } from "../ui/Logo.tsx";
import { RaceArt } from "../ui/RaceArt.tsx";
import { slogan } from "./welcomeText.ts";

/** The face-off at the top of the welcome page: the name of the game and its slogan, you against a rival, and the clock. */
export function WelcomeHero() {
  return (
    <section className="vs-hero" aria-label="King of the Mine: you against a rival">
      <div className="vs-top" />
      <div className="vs-bot" />
      <div className="vs-head">
        <h1 className="vs-logo">
          <TitleLogo />
        </h1>
        <p className="vs-slogan">{slogan}</p>
      </div>
      <svg className="vs-bolt" viewBox="0 0 390 140" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0 112 L120 64 L105 88 L250 34 L232 62 L390 6"
          fill="none"
          stroke="#ffd86b"
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <path d="M0 112 L120 64 L105 88 L250 34 L232 62 L390 6" fill="none" stroke="#fff" strokeWidth="2" />
      </svg>
      <div className="vs-goblin" aria-hidden="true">
        <RaceArt race={Race.Goblin} size={124} />
      </div>
      <div className="vs-gnome" aria-hidden="true">
        <RaceArt race={Race.Gnome} size={124} />
      </div>
      <div className="vs-name rival">
        Rival<small>a player, or a bot</small>
        <span className="vs-pile">
          <Art name="gem" size={16} />
          100
        </span>
      </div>
      <div className="vs-name you">
        You<small>pick your race</small>
        <span className="vs-pile">
          <Art name="gem" size={16} />
          100
        </span>
      </div>
      <div className="vs-vs" aria-hidden="true">
        VS
      </div>
      <div className="vs-clock">⏱ 3:00</div>
    </section>
  );
}
