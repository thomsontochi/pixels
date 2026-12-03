package jobs

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/art"
	"app/models"
)

// WriteCaption asks Claude for the line shown under a finished picture.
type WriteCaption struct {
	RoundID int64
}

func (j WriteCaption) Handle(ctx context.Context) error {
	round, err := model.Find[models.Round](ctx, j.RoundID)
	if err != nil {
		return err
	}
	if round.SealedAt == nil {
		return nil
	}

	paints, err := model.Query[models.Placement]().WhereEq("round_id", round.ID).Count(ctx)
	if err != nil {
		return err
	}
	painters, err := db.Table("placements").Where("round_id", "=", round.ID).CountDistinct(ctx, "painter")
	if err != nil {
		return err
	}

	caption, err := art.Caption(ctx, round.Name, painters, paints, round.SealedAt.Sub(round.CreatedAt))
	if err != nil {
		return err
	}

	return model.Update(ctx, &round, db.Values{"caption": caption})
}
