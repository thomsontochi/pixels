package painters

import (
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"
)

type Join struct {
	Nickname string `json:"nickname"`
}

func (f *Join) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Nickname, rule.Required, rule.Min(2), rule.Max(16), rule.AlphaDash),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[Join]()
	if err != nil {
		return web.Fail(err)
	}

	r.Session().Put("nickname", form.Nickname)

	return web.Redirect("/")
}
