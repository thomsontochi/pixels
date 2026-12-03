package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createRoundsTable(ctx context.Context) error {
	return schema.Create(ctx, "rounds", func(table *schema.Blueprint) {
		table.ID()
		table.String("name")
		table.SmallInteger("width")
		table.SmallInteger("height")
		table.Text("target")
		table.Enum("status", "active", "sealed").Default("active")
		table.Timestamp("ends_at")
		table.Timestamp("sealed_at").Nullable()
		table.Timestamps()
	})
}
