// The first story campaign, for the mockups (campaign.html): 12 levels in
// 3 chapters. Starting values, to set with the balance simulator; nothing
// here is the game's rules. On chain, the realm campaign/v1 would keep each
// level's settings; the game server plays the levels and keeps the stars.

export const CHAPTERS = [
  { n: 1, name: "The Crystal", depth: 0, art: "gem", blurb: "Learn to mine: tap, build, reach your first milestone." },
  { n: 2, name: "Rats in the Walls", depth: 40, art: "rats", blurb: "They come for your mine: chase the rats, catch the thieves." },
  { n: 3, name: "Traps and Trolls", depth: 90, art: "troll", blurb: "Deeper still: traps, trolls, and the king of the deep." },
];

const pip = { name: "Pip", race: "Gnome Tinkerers", art: "gnome-tinkerer" };
const nib = { name: "Nib", race: "Goblin Raiders", art: "goblin-raider" };
const flint = { name: "Flint", race: "Goblin Raiders", art: "goblin-raider" };
const moss = { name: "Moss", race: "Sprite Swarm", art: "sprite-swarm" };
const king = { name: "The Deep King", race: "Dwarf Wardens", art: "dwarf-warden" };

/**
 * Each level: what you must do to clear it (goal), who you face and how well
 * they play (bot), what is open and what they send (rules), how long it lasts,
 * the hoard at the end for 1, 2 and 3 stars, and what the first clear gives.
 */
export const LEVELS = [
  { n: 1, ch: 1, name: "First Swing", line: "The crystal hums. Give it a tap.", goal: "Mine 120 gems by hand", foe: pip, bot: "Easy", minutes: 2, rules: ["Tap only", "No attacks"], stars: [200, 260, 320], nuggets: 10 },
  { n: 2, ch: 1, name: "Dig In", line: "One Prospector mines while you tap. Six mine a lot.", goal: "Own 6 Prospectors", foe: pip, bot: "Easy", minutes: 2, rules: ["Prospectors only", "No attacks"], stars: [250, 350, 450], nuggets: 10 },
  { n: 3, ch: 1, name: "Ten Strong", line: "At ten, every Prospector mines twice as much, and you pick a path.", goal: "Own 10 Prospectors", foe: pip, bot: "Easy", minutes: 3, rules: ["No attacks", "Upgrades open"], stars: [500, 700, 900], nuggets: 15 },
  { n: 4, ch: 1, name: "Pip the Tinkerer", boss: true, line: "Pip wants your crystal too. Out-mine him.", goal: "Win the duel", foe: pip, bot: "Easy", minutes: 3, rules: ["No attacks", "Heroes open"], stars: [700, 900, 1200], nuggets: 20, title: "Crystal Keeper" },

  { n: 5, ch: 2, name: "Squeak!", line: "Something gnaws in the walls.", goal: "Chase 12 rats", foe: nib, bot: "Easy", minutes: 3, rules: ["They send rats", "You can't attack yet"], stars: [600, 800, 1000], nuggets: 15 },
  { n: 6, ch: 2, name: "Hired Help", line: "Heroes work for gems. Hire one.", goal: "Hire a hero and win", foe: nib, bot: "Easy", minutes: 3, rules: ["They send rats", "Heroes open"], stars: [700, 900, 1200], nuggets: 15 },
  { n: 7, ch: 2, name: "Night Thieves", line: "Thieves run for the bridge. Catch them first.", goal: "Lose less than 60 gems to raids", foe: nib, bot: "Normal", minutes: 3, rules: ["They raid", "Strongboxes open"], stars: [700, 900, 1200], nuggets: 20 },
  { n: 8, ch: 2, name: "Flint the Raider", boss: true, line: "Flint steals from everyone. Not from you.", goal: "Win the duel", foe: flint, bot: "Normal", minutes: 4, rules: ["All attacks", "You attack too"], stars: [1000, 1400, 1800], nuggets: 25, title: "Rat Catcher" },

  { n: 9, ch: 3, name: "Sticky Floor", line: "Glue on the floor, jaws in the dark.", goal: "Clear 4 traps", foe: moss, bot: "Normal", minutes: 3, rules: ["They set traps", "Guard posts open"], stars: [800, 1000, 1300], nuggets: 20 },
  { n: 10, ch: 3, name: "Troll Toll", line: "Two trolls on the bridge today.", goal: "Knock out both trolls", foe: moss, bot: "Normal", minutes: 4, rules: ["Two trolls", "All attacks"], stars: [1100, 1500, 1900], nuggets: 20 },
  { n: 11, ch: 3, name: "Your Turn to Trap", line: "Now you set them.", goal: "Win with traps as your only attack", foe: moss, bot: "Normal", minutes: 4, rules: ["Traps only for you", "They attack"], stars: [1100, 1500, 1900], nuggets: 25 },
  { n: 12, ch: 3, name: "The Deep King", boss: true, line: "At the bottom of the mine, a Dwarf guards the oldest crystal.", goal: "Win the duel", foe: king, bot: "Hard", minutes: 4, rules: ["Everything open", "Hard bot"], stars: [1400, 1900, 2400], nuggets: 40, title: "Deep Delver" },
];
