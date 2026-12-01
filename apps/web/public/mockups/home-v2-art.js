// New portraits of the four race mascots, for the home page mockups
// (home-v2.html): head and shoulders, big heads, thick ink outlines, in the
// flat cartoon style of the game's art. Each returns an <svg> string.

const INK = "#160f24";
const S = `stroke="${INK}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;
const s = `stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;

const eye = (x, y, iris = INK, r = 5) =>
  `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r + 1.5}" fill="#fff" ${s}/><circle cx="${x + 0.8}" cy="${y + 1}" r="${r - 1.8}" fill="${iris}"/><circle cx="${x + 2}" cy="${y - 1}" r="1.3" fill="#fff"/>`;
const blush = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="3" fill="#ff8a9a" opacity=".55"/>`;

export const portraits = {
  gnome: () => `<svg viewBox="0 0 120 120" aria-hidden="true">
    <path d="M14 122 Q16 94 60 92 Q104 94 106 122 Z" fill="#3d7be0" ${S}/>
    <path d="M50 92 L60 104 L70 92" fill="none" ${s}/>
    <circle cx="60" cy="66" r="24" fill="#f6c9a3" ${S}/>
    <path d="M36 70 Q32 104 60 110 Q88 104 84 70 Q74 84 60 84 Q46 84 36 70 Z" fill="#f4f1ea" ${S}/>
    <path d="M48 80 Q54 76 60 80 Q66 76 72 80 Q66 86 60 83 Q54 86 48 80 Z" fill="#fff" ${s}/>
    ${eye(50, 63)}${eye(70, 63)}${blush(42, 73)}${blush(78, 73)}
    <circle cx="60" cy="73" r="7" fill="#f2907e" ${s}/>
    <path d="M30 52 Q44 8 66 6 Q82 6 84 20 Q78 16 74 20 L92 52 Z" fill="#e0483e" ${S}/>
    <path d="M27 52 Q60 42 93 52 Q94 60 89 60 Q60 52 31 60 Q26 60 27 52 Z" fill="#b8322c" ${S}/>
    <circle cx="51" cy="40" r="7" fill="#9be4ff" ${s}/><circle cx="69" cy="40" r="7" fill="#9be4ff" ${s}/>
    <path d="M58 40 L62 40" ${s}/><circle cx="49" cy="38" r="2" fill="#fff"/><circle cx="67" cy="38" r="2" fill="#fff"/>
  </svg>`,

  goblin: () => `<svg viewBox="0 0 120 120" aria-hidden="true">
    <path d="M14 122 Q16 94 60 92 Q104 94 106 122 Z" fill="#7a5233" ${S}/>
    <path d="M44 94 L52 122 M76 94 L68 122" ${s}/>
    <path d="M38 58 L6 38 Q10 60 34 76 Z" fill="#6cbb4c" ${S}/>
    <path d="M82 58 L114 38 Q110 60 86 76 Z" fill="#6cbb4c" ${S}/>
    <path d="M14 46 Q22 56 30 62" fill="none" stroke="#4d8e35" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M106 46 Q98 56 90 62" fill="none" stroke="#4d8e35" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="110" cy="52" r="5" fill="none" stroke="#f2c14e" stroke-width="3"/>
    <ellipse cx="60" cy="66" rx="27" ry="25" fill="#7cc95a" ${S}/>
    <path d="M30 56 Q34 26 60 24 Q86 26 90 56 Q78 44 60 44 Q42 44 30 56 Z" fill="#5b3a8c" ${S}/>
    <ellipse cx="48" cy="63" rx="7" ry="6" fill="#ffd86b" ${s}/><ellipse cx="72" cy="63" rx="7" ry="6" fill="#ffd86b" ${s}/>
    <ellipse cx="49" cy="64" rx="2" ry="4" fill="${INK}"/><ellipse cx="73" cy="64" rx="2" ry="4" fill="${INK}"/>
    <path d="M40 55 L54 58 M80 55 L66 58" ${s}/>
    <path d="M60 68 Q56 74 60 76" fill="none" ${s}/>
    <path d="M44 80 Q60 92 76 80" fill="#3a1d2e" ${s}/>
    <path d="M52 82 L55 88 L58 83 Z" fill="#fff" ${s}/>
  </svg>`,

  dwarf: () => `<svg viewBox="0 0 120 120" aria-hidden="true">
    <path d="M12 122 Q14 92 60 90 Q106 92 108 122 Z" fill="#5d6577" ${S}/>
    <path d="M30 100 Q60 92 90 100" fill="none" ${s}/>
    <circle cx="60" cy="64" r="24" fill="#f3b994" ${S}/>
    <path d="M34 66 Q28 96 44 112 L52 104 L60 116 L68 104 L76 112 Q92 96 86 66 Q76 82 60 82 Q44 82 34 66 Z" fill="#d9792b" ${S}/>
    <path d="M46 98 L46 108 M74 98 L74 108" stroke="#f2c14e" stroke-width="5" stroke-linecap="round"/>
    <path d="M46 78 Q53 72 60 77 Q67 72 74 78 Q66 84 60 80 Q54 84 46 78 Z" fill="#b85d1c" ${s}/>
    <path d="M41 56 Q48 50 55 56 M65 56 Q72 50 79 56" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
    ${eye(49, 63, INK, 4.5)}${eye(71, 63, INK, 4.5)}
    <ellipse cx="60" cy="71" rx="8" ry="7" fill="#e8907a" ${s}/>
    <path d="M30 50 Q32 18 60 16 Q88 18 90 50 Z" fill="#9aa3b5" ${S}/>
    <path d="M26 50 L94 50 L92 58 L28 58 Z" fill="#7a8396" ${S}/>
    <circle cx="60" cy="32" r="9" fill="#ffe27a" ${S}/><circle cx="58" cy="30" r="3" fill="#fff"/>
    <path d="M44 22 L46 30 M76 22 L74 30" ${s}/>
  </svg>`,

  sprite: () => `<svg viewBox="0 0 120 120" aria-hidden="true">
    <path d="M58 66 Q20 30 16 62 Q20 84 54 74 Z" fill="#b7f5df" opacity=".85" ${s}/>
    <path d="M62 66 Q100 30 104 62 Q100 84 66 74 Z" fill="#b7f5df" opacity=".85" ${s}/>
    <path d="M34 120 Q36 98 60 96 Q84 98 86 120 Z" fill="#2fb58a" ${S}/>
    <circle cx="60" cy="70" r="22" fill="#8fe3c8" ${S}/>
    <path d="M38 62 Q40 40 60 40 Q80 40 82 62 Q74 52 66 54 Q62 46 56 52 Q46 50 38 62 Z" fill="#3aa46e" ${S}/>
    <path d="M52 42 Q46 24 38 20 M68 42 Q74 24 82 20" fill="none" ${s}/>
    <circle cx="38" cy="19" r="5" fill="#ffe27a" ${s}/><circle cx="82" cy="19" r="5" fill="#ffe27a" ${s}/>
    ${eye(51, 70, "#1a7a5c", 6)}${eye(69, 70, "#1a7a5c", 6)}${blush(44, 80)}${blush(76, 80)}
    <path d="M55 82 Q60 86 65 82" fill="none" ${s}/>
    <g transform="translate(10 92) scale(.32)"><circle cx="30" cy="30" r="22" fill="#8fe3c8" ${S}/><circle cx="23" cy="28" r="5" fill="#fff" ${s}/><circle cx="37" cy="28" r="5" fill="#fff" ${s}/><circle cx="24" cy="29" r="2.5" fill="${INK}"/><circle cx="38" cy="29" r="2.5" fill="${INK}"/></g>
    <g transform="translate(92 88) scale(.28)"><circle cx="30" cy="30" r="22" fill="#8fe3c8" ${S}/><circle cx="23" cy="28" r="5" fill="#fff" ${s}/><circle cx="37" cy="28" r="5" fill="#fff" ${s}/><circle cx="24" cy="29" r="2.5" fill="${INK}"/><circle cx="38" cy="29" r="2.5" fill="${INK}"/></g>
  </svg>`,
};

export const races = [
  { key: "gnome", name: "Gnome Tinkerers", style: "Economy", effect: "Buildings mine 3 % more. Attacks cost 25 % more." },
  { key: "goblin", name: "Goblin Raiders", style: "Attack", effect: "Raids steal 50 % more, attacks land 30 % sooner, and thieves run faster." },
  { key: "dwarf", name: "Dwarf Wardens", style: "Defense", effect: "Strongboxes protect 20 % more. Taps on intruders count 50 % more." },
  { key: "sprite", name: "Sprite Swarm", style: "Clicks", effect: "Clicks give 6.5 % more. Buildings cost 8 % more." },
];
