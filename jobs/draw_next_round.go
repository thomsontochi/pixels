package jobs

import (
	"context"
	"errors"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/db"
	"go.laravel.com/event"
	"go.laravel.com/model"

	"app/art"
	"app/events"
	"app/models"
)

// DrawNextRound has Claude choose and draw the next picture, then starts it straight away.
type DrawNextRound struct{}

func (DrawNextRound) Handle(ctx context.Context) error {
	if _, err := models.ActiveRound(ctx); err == nil {
		return nil // someone already started one
	} else if nf := (*db.NotFoundError)(nil); !errors.As(err, &nf) {
		return err
	}

	recent, err := model.Query[models.Round]().Latest("id").Limit(12).Get(ctx)
	if err != nil {
		return err
	}
	avoid := make([]string, len(recent))
	for i, r := range recent {
		avoid[i] = r.Name
	}

	title, target, err := art.Board(ctx, "", avoid)
	if err != nil {
		return err
	}

	round := models.Round{Name: title, Width: art.Width, Height: art.Height, Target: target, EndsAt: time.Now().Add(24 * time.Hour)}
	if err := model.Create(ctx, &round); err != nil {
		return err
	}

	if err := event.Dispatch(ctx, events.RoundStarted{RoundID: round.ID, Name: round.Name}); err != nil {
		laravel.Report(ctx, err)
	}
	return nil
}
