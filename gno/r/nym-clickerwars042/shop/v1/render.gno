package shop

import (
	"strconv"
	"strings"
)

// Render shows the catalogue: each item, its price in euros and in GNOT.
func Render(_ string) string {
	var b strings.Builder
	b.WriteString("# Clicker Wars — Shop\n\n")
	b.WriteString("Premium cosmetics of Clicker Wars: they change how the game looks, never how it plays. ")
	b.WriteString("**Test mode**: on this testnet, no real money. Wallets pay in test GNOT; other players get items from a demo page.\n\n")
	b.WriteString("- One euro: " + gnot(rate) + "\n\n")
	b.WriteString("| Item | Price | In GNOT | Gives |\n|---|---|---|---|\n")
	items.Iterate("", "", func(_ string, v any) bool {
		it := v.(*item)
		price, inGnot := "not for sale", "—"
		if it.cents > 0 {
			price = euros(it.cents)
			inGnot = gnot(ugnotOf(it.cents))
		}
		gives := "itself"
		if len(it.contents) > 0 {
			gives = strings.Join(it.contents, ", ")
		}
		b.WriteString("| " + it.id + " | " + price + " | " + inGnot + " | " + gives + " |\n")
		return false
	})
	return b.String()
}

func euros(cents int64) string {
	c := strconv.FormatInt(cents%100, 10)
	if len(c) == 1 {
		c = "0" + c
	}
	return "€" + strconv.FormatInt(cents/100, 10) + "." + c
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
