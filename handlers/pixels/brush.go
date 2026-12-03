package pixels

import "app/models"

// A brush decides which squares a click covers. Each square costs one drop of ink.
var brushes = map[string]func(round models.Round, painted map[int]int, x, y int) []int{
	"pixel":  onePixel,
	"brush":  threeByThree,
	"splash": splash,
}

// splashLimit caps how many squares one splash can fill.
const splashLimit = 24

func onePixel(round models.Round, _ map[int]int, x, y int) []int {
	return []int{y*round.Width + x}
}

func threeByThree(round models.Round, _ map[int]int, x, y int) []int {
	var squares []int
	for dy := -1; dy <= 1; dy++ {
		for dx := -1; dx <= 1; dx++ {
			if nx, ny := x+dx, y+dy; nx >= 0 && nx < round.Width && ny >= 0 && ny < round.Height {
				squares = append(squares, ny*round.Width+nx)
			}
		}
	}
	return squares
}

// splash flood-fills from the clicked square across neighbours that should be the same
// colour in the picture and aren't finished yet, like a paint bucket.
func splash(round models.Round, painted map[int]int, x, y int) []int {
	start := y*round.Width + x
	goal := round.TargetAt(x, y)
	seen := map[int]bool{start: true}
	queue := []int{start}
	var squares []int

	for len(queue) > 0 && len(squares) < splashLimit {
		square := queue[0]
		queue = queue[1:]
		squares = append(squares, square)

		sx, sy := square%round.Width, square/round.Width
		for _, d := range [][2]int{{1, 0}, {-1, 0}, {0, 1}, {0, -1}} {
			nx, ny := sx+d[0], sy+d[1]
			next := ny*round.Width + nx
			if nx < 0 || nx >= round.Width || ny < 0 || ny >= round.Height || seen[next] {
				continue
			}
			seen[next] = true
			if color, ok := painted[next]; round.TargetAt(nx, ny) == goal && (!ok || color != goal) {
				queue = append(queue, next)
			}
		}
	}
	return squares
}
