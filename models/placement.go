package models

import "time"

type Placement struct {
	ID        int64     `json:"id"`
	RoundID   int64     `json:"round_id"`
	X         int       `json:"x"`
	Y         int       `json:"y"`
	Color     int       `json:"color"`
	Painter   string    `json:"painter"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
