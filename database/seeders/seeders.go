package seeders

import (
	"context"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
)

var All = []laravel.Seeder{
	{Name: "database", Run: database},
	{Name: "rounds", Run: rounds},
}

func database(ctx context.Context) error {
	// _, err := factories.User.CreateMany(ctx, 10)

	_, err := factories.User.Create(ctx, func(user *models.User) {
		user.Name = "Test User"
		user.Email = "test@example.com"
	})

	return err
}

func rounds(ctx context.Context) error {
	round := models.Round{
		Name:   "Golden hour",
		Width:  48,
		Height: 30,
		Target: goldenHour,
		EndsAt: time.Now().Add(24 * time.Hour),
	}

	return model.Create(ctx, &round)
}
