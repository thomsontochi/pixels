package art

import (
	"fmt"
	"image"
	"image/draw"
	"strconv"
	"strings"

	"github.com/srwiley/oksvg"
	"github.com/srwiley/rasterx"
)

// samples is how many pixels per side are rendered for each square before
// the square takes the colour most of them landed on.
const samples = 4

// Rasterize renders an SVG into a Width x Height target string, snapping each
// square to its most common palette colour.
func Rasterize(svg string) (string, error) {
	icon, err := oksvg.ReadIconStream(strings.NewReader(svg), oksvg.IgnoreErrorMode)
	if err != nil {
		return "", fmt.Errorf("art: reading svg: %w", err)
	}

	w, h := Width*samples, Height*samples
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.Draw(img, img.Bounds(), &image.Uniform{rgb[0]}, image.Point{}, draw.Src)

	icon.SetTarget(0, 0, float64(w), float64(h))
	scanner := rasterx.NewScannerGV(w, h, img, img.Bounds())
	icon.Draw(rasterx.NewDasher(w, h, scanner), 1)

	var target strings.Builder
	for y := 0; y < Height; y++ {
		for x := 0; x < Width; x++ {
			votes := [16]int{}
			for sy := 0; sy < samples; sy++ {
				for sx := 0; sx < samples; sx++ {
					votes[Nearest(img.RGBAAt(x*samples+sx, y*samples+sy))]++
				}
			}
			best := 0
			for i, v := range votes {
				if v > votes[best] {
					best = i
				}
			}
			target.WriteString(strconv.FormatInt(int64(best), 16))
		}
	}
	return target.String(), nil
}
