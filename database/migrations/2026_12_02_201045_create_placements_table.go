package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createPlacementsTable(ctx context.Context) error {
	return schema.Create(ctx, "placements", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("round_id").Constrained().CascadeOnDelete()
		table.SmallInteger("x")
		table.SmallInteger("y")
		table.TinyInteger("color")
		table.String("painter").Length(16)
		table.Timestamps()
	})
}
