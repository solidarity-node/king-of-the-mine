import { Hero } from "./types.ts";

// The names of the heroes and of their actives, as the glossary sets
// them. Every number about a hero comes from the game
// server, in SeatView.heroes.

export const heroes: Hero[] = [
  Hero.Foreman,
  Hero.Engineer,
  Hero.RatTamer,
  Hero.Pilferer,
  Hero.Sentinel,
  Hero.FerretBreeder,
];

export const heroName: Record<Hero, string> = {
  [Hero.Foreman]: "Foreman",
  [Hero.Engineer]: "Engineer",
  [Hero.RatTamer]: "Rat Tamer",
  [Hero.Pilferer]: "Pilferer",
  [Hero.Sentinel]: "Sentinel",
  [Hero.FerretBreeder]: "Ferret Breeder",
};

export const heroActive: Record<Hero, string> = {
  [Hero.Foreman]: "Overtime",
  [Hero.Engineer]: "Automaton",
  [Hero.RatTamer]: "Pack",
  [Hero.Pilferer]: "Wallwalk",
  [Hero.Sentinel]: "Return to Sender",
  [Hero.FerretBreeder]: "Hunt",
};

/** The style of each hero, for the tavern. */
export const heroStyle: Record<Hero, "economy" | "attack" | "defense"> = {
  [Hero.Foreman]: "economy",
  [Hero.Engineer]: "economy",
  [Hero.RatTamer]: "attack",
  [Hero.Pilferer]: "attack",
  [Hero.Sentinel]: "defense",
  [Hero.FerretBreeder]: "defense",
};
