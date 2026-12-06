package shop

import (
	"strconv"
	"strings"
)

// Render shows the packs of diamonds, in dollars and in GNOT, then the
// catalogue in diamonds. It reads no path: the page is the same for everyone.
func Render(_ string) string {
	var b strings.Builder
	b.WriteString("# King of the Mine — Shop\n\n")
	b.WriteString("Premium items of King of the Mine: skins, collections of skins, emotes, and No ads, which removes the ad break between matches. None of them changes how the game plays. ")
	b.WriteString("They cost **diamonds**, bought in packs: the bigger the pack, the more diamonds per dollar. Diamonds can only be spent here. ")
	b.WriteString("**Test mode**: on this testnet, no real money. Wallets pay in test GNOT; other players get diamonds from a demo page.\n\n")
	b.WriteString("## Diamonds\n\n- One dollar: " + gnot(rate) + "\n\n")
	b.WriteString("| Pack | Diamonds | Price | In GNOT |\n|---|---|---|---|\n")
	for _, p := range packs {
		price, inGnot := "not for sale", "—"
		if p.cents > 0 {
			price = dollars(p.cents)
			inGnot = gnot(ugnotOf(p.cents))
		}
		b.WriteString("| " + p.id + " | " + strconv.FormatInt(p.diamonds, 10) + " | " + price + " | " + inGnot + " |\n")
	}
	b.WriteString("\n## Items\n\n| Item | Diamonds | Gives |\n|---|---|---|\n")
	for _, it := range items {
		price := "not for sale"
		if it.diamonds > 0 {
			price = strconv.FormatInt(it.diamonds, 10)
		}
		gives := "itself"
		if it.contents != 0 {
			gives = strings.Join(idsOf(it.contents, func(id string) string { return id }), ", ")
		}
		b.WriteString("| " + it.id + " | " + price + " | " + gives + " |\n")
	}
	return b.String()
}

func dollars(cents int64) string {
	c := strconv.FormatInt(cents%100, 10)
	if len(c) == 1 {
		c = "0" + c
	}
	return "$" + strconv.FormatInt(cents/100, 10) + "." + c
}

// gnot writes ugnot as GNOT with up to 2 decimals.
func gnot(ugnot int64) string {
	whole := ugnot / 1_000_000
	frac := (ugnot % 1_000_000) / 10_000
	if frac == 0 {
		return strconv.FormatInt(whole, 10) + " GNOT"
	}
	f := strconv.FormatInt(frac, 10)
	if len(f) == 1 {
		f = "0" + f
	}
	return strconv.FormatInt(whole, 10) + "." + strings.TrimRight(f, "0") + " GNOT"
}
