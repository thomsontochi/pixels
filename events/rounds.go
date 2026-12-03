package events

import (
	"fmt"

	"go.laravel.com/broadcast"
)

// PixelsPainted tells every open board that one brush stroke changed some squares.
type PixelsPainted struct {
	RoundID int64    `json:"round_id"`
	Squares [][2]int `json:"squares"`
	Color   int      `json:"color"`
	Painter string   `json:"painter"`
}

func (e PixelsPainted) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Public(fmt.Sprintf("rounds.%d", e.RoundID))}
}

// BroadcastNow skips the queue: a paint should reach other painters immediately.
func (PixelsPainted) BroadcastNow() bool { return true }

// RoundSealed tells every open board that the picture is finished.
type RoundSealed struct {
	RoundID int64 `json:"round_id"`
}

func (e RoundSealed) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Public(fmt.Sprintf("rounds.%d", e.RoundID))}
}

func (RoundSealed) BroadcastNow() bool { return true }

// RoundStarted tells everyone looking at a finished picture that Claude has drawn the next one.
type RoundStarted struct {
	RoundID int64  `json:"round_id"`
	Name    string `json:"name"`
}

func (e RoundStarted) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Public("rounds")}
}

func (RoundStarted) BroadcastNow() bool { return true }
