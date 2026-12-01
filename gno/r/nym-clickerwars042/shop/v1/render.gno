package shop

import (
	"strconv"
	"strings"
)

// Render shows the catalogue: each item, its price in dollars and in GNOT.
func Render(_ string) string {
	var b strings.Builder
	b.WriteString("# Clicker Wars — Shop\n\n")
	b.WriteString("Premium items of Clicker Wars: looks, emotes, and no-ads, which removes the video ad between matches. None of them changes how the game plays. ")
	b.WriteString("**Test mode**: on this testnet, no real money. Wallets pay in test GNOT; other players get items from a demo page.\n\n")
	b.WriteString("- One dollar: " + gnot(rate) + "\n\n")
	b.WriteString("| Item | Price | In GNOT | Gives |\n|---|---|---|---|\n")
	for _, it := range items {
		price, inGnot := "not for sale", "—"
		if it.cents > 0 {
			price = dollars(it.cents)
			inGnot = gnot(ugnotOf(it.cents))
		}
		gives := "itself"
		if it.contents != 0 {
			gives = strings.Join(idsOf(it.contents, func(id string) string { return id }), ", ")
		}
		b.WriteString("| " + it.id + " | " + price + " | " + inGnot + " | " + gives + " |\n")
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
