// Package art turns ideas into boards: Claude draws, plain code does the pixel work.
package art

import (
	"fmt"
	"image/color"
	"strconv"
)

// Width and Height are the size of every board, in squares.
const (
	Width  = 48
	Height = 30
)

// Palette is the 16 colours every board is painted with. A square's colour is
// its index here, written as one hex character (0-f) in a round's target.
var Palette = []struct {
	Name string
	Hex  string
}{
	{"ink", "#1a1c2c"}, {"plum", "#5d275d"}, {"crimson", "#b13e53"}, {"orange", "#ef7d57"},
	{"gold", "#ffcd75"}, {"lime", "#a7f070"}, {"green", "#38b764"}, {"teal", "#257179"},
	{"navy", "#29366f"}, {"blue", "#3b5dc9"}, {"sky", "#41a6f6"}, {"cyan", "#73eff7"},
	{"white", "#f4f4f4"}, {"silver", "#94b0c2"}, {"slate", "#566c86"}, {"charcoal", "#333c57"},
}

var rgb = func() []color.RGBA {
	colors := make([]color.RGBA, len(Palette))
	for i, p := range Palette {
		v, _ := strconv.ParseUint(p.Hex[1:], 16, 32)
		colors[i] = color.RGBA{R: uint8(v >> 16), G: uint8(v >> 8), B: uint8(v), A: 255}
	}
	return colors
}()

// Nearest returns the index of the palette colour closest to c.
func Nearest(c color.RGBA) int {
	best, bestDistance := 0, int(^uint(0)>>1)
	for i, p := range rgb {
		dr, dg, db := int(c.R)-int(p.R), int(c.G)-int(p.G), int(c.B)-int(p.B)
		// Weighted towards green, roughly how eyes judge brightness.
		if d := 3*dr*dr + 4*dg*dg + 2*db*db; d < bestDistance {
			best, bestDistance = i, d
		}
	}
	return best
}

// Check rejects pictures that would be boring or broken to paint.
func Check(target string) error {
	if len(target) != Width*Height {
		return fmt.Errorf("art: picture has %d squares, want %d", len(target), Width*Height)
	}
	counts := map[rune]int{}
	for _, c := range target {
		counts[c]++
	}
	if len(counts) < 4 {
		return fmt.Errorf("art: picture uses only %d colours, want at least 4", len(counts))
	}
	for c, n := range counts {
		if n*100 > len(target)*70 {
			return fmt.Errorf("art: colour %c covers %d%% of the picture, want at most 70%%", c, n*100/len(target))
		}
	}
	return nil
}
