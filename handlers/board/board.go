package board

import (
	"errors"
	"fmt"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/handlers/pixels"
	"app/models"
)

// square is the slice of a pixel the board needs, to keep the page small.
type square struct {
	X       int    `json:"x"`
	Y       int    `json:"y"`
	Color   int    `json:"color"`
	Painter string `json:"painter"`
}

func Show(r *web.Request) *web.Response {
	round, err := models.ActiveRound(r)
	if nf := (*db.NotFoundError)(nil); errors.As(err, &nf) {
		// Nothing to paint right now: show the last finished picture instead.
		last, err := model.Query[models.Round]().WhereEq("status", models.RoundSealed).Latest("id").First(r)
		if err != nil {
			return web.Fail(err)
		}
		return web.Redirect(fmt.Sprintf("/rounds/%d", last.ID))
	}
	if err != nil {
		return web.Fail(err)
	}

	rows, err := model.Query[models.Pixel]().WhereEq("round_id", round.ID).Get(r)
	if err != nil {
		return web.Fail(err)
	}
	squares := make([]square, len(rows))
	for i, p := range rows {
		squares[i] = square{X: p.X, Y: p.Y, Color: p.Color, Painter: p.Painter}
	}

	nickname, _ := r.Session().Value[string]("nickname")

	return inertia.Render("Board", inertia.Props{
		"round":     round,
		"pixels":    squares,
		"nickname":  nickname,
		"ink":       pixels.Ink(r),
		"inkMax":    pixels.InkMax,
		"inkPerSec": pixels.InkPerSec,
	})
}
