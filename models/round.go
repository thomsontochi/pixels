package models

import (
	"context"
	"strconv"
	"time"

	"go.laravel.com/model"
)

const (
	RoundActive = "active"
	RoundSealed = "sealed"
)

type Round struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	Width     int        `json:"width"`
	Height    int        `json:"height"`
	Target    string     `json:"target"`
	Status    string     `json:"status" db:",default"`
	Prompt    *string    `json:"prompt"`
	Caption   *string    `json:"caption"`
	EndsAt    time.Time  `json:"ends_at"`
	SealedAt  *time.Time `json:"sealed_at"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
}

// ActiveRound returns the round people are painting right now.
func ActiveRound(ctx context.Context) (Round, error) {
	return model.Query[Round]().
		WhereEq("status", RoundActive).
		Latest("id").
		First(ctx)
}

// TargetAt returns the palette colour (0-15) the picture expects at x, y.
func (r Round) TargetAt(x, y int) int {
	i := y*r.Width + x
	color, _ := strconv.ParseUint(r.Target[i:i+1], 16, 8)

	return int(color)
}

// Matches reports how many of the given pixels already have their target colour.
func (r Round) Matches(pixels []Pixel) int {
	matches := 0
	for _, p := range pixels {
		if p.Color == r.TargetAt(p.X, p.Y) {
			matches++
		}
	}

	return matches
}

// Size is the number of squares on the board.
func (r Round) Size() int {
	return r.Width * r.Height
}
