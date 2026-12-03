package pixels

import (
	"math"

	laravel "go.laravel.com"
	"go.laravel.com/event"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/events"
	"app/models"
)

// maxPoints caps how many brush positions one request can carry (a quick drag sends a few).
const maxPoints = 60

// Paint is one stroke: the brush is pressed at each point, in order.
type Paint struct {
	Points [][2]int `json:"points"`
	Color  int      `json:"color"`
	Brush  string   `json:"brush"`
}

func (f *Paint) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Color, rule.Between(0, 15)),
	)
}

func Store(r *web.Request) *web.Response {
	nickname, _ := r.Session().Value[string]("nickname")
	if nickname == "" {
		return web.Invalid("nickname", "Pick a nickname first.")
	}

	form, err := r.Validate[Paint]()
	if err != nil {
		return web.Fail(err)
	}
	if form.Brush == "" {
		form.Brush = "pixel"
	}
	cover, ok := brushes[form.Brush]
	if !ok {
		return web.Invalid("brush", "That brush doesn't exist.")
	}
	if len(form.Points) == 0 || len(form.Points) > maxPoints {
		return web.Invalid("points", "Paint at least one square.")
	}

	round, err := models.ActiveRound(r)
	if err != nil {
		return web.Fail(err)
	}

	rows, err := model.Query[models.Pixel]().WhereEq("round_id", round.ID).Get(r)
	if err != nil {
		return web.Fail(err)
	}
	painted := make(map[int]int, len(rows))
	for _, p := range rows {
		painted[p.Y*round.Width+p.X] = p.Color
	}

	// Every square the stroke covers, once each, in the order the brush reached it.
	var squares []int
	seen := map[int]bool{}
	for _, point := range form.Points {
		x, y := point[0], point[1]
		if x < 0 || y < 0 || x >= round.Width || y >= round.Height {
			return web.Invalid("points", "That square is outside the board.")
		}
		for _, square := range cover(round, painted, x, y) {
			// Squares already this colour are skipped: going over them again costs nothing.
			if color, ok := painted[square]; ok && color == form.Color {
				continue
			}
			if !seen[square] {
				seen[square] = true
				squares = append(squares, square)
			}
		}
	}

	ink := Ink(r)
	if len(squares) == 0 {
		return web.JSON(map[string]any{"painted": [][2]int{}, "ink": ink, "sealed": false})
	}

	// Paint as much of the stroke as the tank allows.
	if afford := int(math.Floor(ink)); afford < len(squares) {
		squares = squares[:afford]
	}
	if len(squares) == 0 {
		return web.Invalid("ink", "Out of ink. It refills in a moment.")
	}

	pixels := make([]models.Pixel, len(squares))
	placements := make([]models.Placement, len(squares))
	coords := make([][2]int, len(squares))
	for i, square := range squares {
		x, y := square%round.Width, square/round.Width
		pixels[i] = models.Pixel{RoundID: round.ID, X: x, Y: y, Color: form.Color, Painter: nickname}
		placements[i] = models.Placement{RoundID: round.ID, X: x, Y: y, Color: form.Color, Painter: nickname}
		coords[i] = [2]int{x, y}
	}

	// One row per square: painting over a square updates it instead of adding a row.
	if _, err := model.Upsert(r, pixels, []string{"round_id", "x", "y"}, "color", "painter"); err != nil {
		return web.Fail(err)
	}
	// Every paint is also logged, so the timelapse can replay the whole round.
	if err := model.InsertMany(r, placements); err != nil {
		return web.Fail(err)
	}

	left := ink - float64(len(squares))
	setInk(r, left)

	// A websocket hiccup shouldn't cost the painter their paint, so report it instead of failing.
	if err := event.Dispatch(r, events.PixelsPainted{RoundID: round.ID, Squares: coords, Color: form.Color, Painter: nickname}); err != nil {
		laravel.Report(r, err)
	}

	sealed, err := sealIfComplete(r, round)
	if err != nil {
		return web.Fail(err)
	}

	return web.JSON(map[string]any{
		"painted": coords,
		"ink":     left,
		"sealed":  sealed,
	})
}
