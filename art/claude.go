package art

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strings"
	"time"

	"go.laravel.com/httpclient"
)

// Drawing is Claude's answer to a prompt, before it becomes a board.
type Drawing struct {
	Title string
	SVG   string
}

var (
	titleTag = regexp.MustCompile(`(?s)<title>(.*?)</title>`)
	svgTag   = regexp.MustCompile(`(?s)<svg.*?</svg>`)
)

// ErrRefused means Claude declined to draw the prompt.
var ErrRefused = errors.New("art: Claude declined to draw this prompt")

// Draw asks Claude for a simple 48x30 SVG in the board's palette. With an empty prompt
// Claude chooses the subject itself, avoiding the recent pictures it's given.
func Draw(ctx context.Context, prompt string, avoid []string) (Drawing, error) {
	var colors strings.Builder
	for _, p := range Palette {
		fmt.Fprintf(&colors, "- %s %s\n", p.Hex, p.Name)
	}

	system := "You design pictures for a collaborative pixel-painting game. Hundreds of strangers paint your picture together, one square at a time, on a 48 by 30 grid.\n\n" +
		"Rules for the SVG:\n" +
		"- Start with <svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 30\" width=\"48\" height=\"30\">.\n" +
		"- First element: a <rect> covering the whole 48x30 background.\n" +
		"- Use ONLY these fill colours, exactly as written:\n" + colors.String() +
		"- Bold, simple, flat shapes: rect, circle, ellipse, polygon, path. No gradients, opacity, filters, text, images or thin strokes.\n" +
		"- Every important detail must be at least 2 units wide, or it disappears on the grid.\n" +
		"- Use at least 5 colours, with clear contrast between subject and background.\n" +
		"- The subject should read instantly to anyone, anywhere.\n\n" +
		"Reply with a short title (2-4 words) in <title></title>, then the SVG. Nothing else.\n" +
		"If the prompt asks for a real person, a logo or brand, violence, or anything sexual or hateful, reply with only <refuse/>."

	request := "Draw: " + prompt
	if prompt == "" {
		request = "Choose the subject yourself: one clear thing anyone in the world recognises at a glance, " +
			"such as a person, an animal, food, a vehicle, an everyday object or a simple scene. Surprise the painters."
		if len(avoid) > 0 {
			request += " Make it clearly different from these recent pictures: " + strings.Join(avoid, ", ") + "."
		}
	}

	text, err := ask(ctx, system, request, 4000)
	if err != nil {
		return Drawing{}, err
	}
	if strings.Contains(text, "<refuse/>") {
		return Drawing{}, ErrRefused
	}

	svg := svgTag.FindString(text)
	if svg == "" {
		return Drawing{}, errors.New("art: Claude's reply had no SVG")
	}
	title := cmp.Or(prompt, "Untitled")
	if m := titleTag.FindStringSubmatch(text); m != nil {
		title = strings.TrimSpace(m[1])
	}

	return Drawing{Title: title, SVG: svg}, nil
}

// Caption asks Claude for a short, shareable line about a finished round.
func Caption(ctx context.Context, name string, painters, paints int, took time.Duration) (string, error) {
	system := "You write the caption shown under a finished picture in a collaborative pixel-painting game. " +
		"One or two short sentences, under 200 characters, warm and a little playful, ready to post on X. " +
		"Use the facts given and nothing invented. No hashtags, no emoji, no quotation marks."
	facts := fmt.Sprintf("Picture: %s\nPainters: %d\nPaints, including fixes: %d\nTime to finish: %s",
		name, painters, paints, took.Round(time.Minute))

	text, err := ask(ctx, system, facts, 300)
	if err != nil {
		return "", err
	}
	return strings.Trim(strings.TrimSpace(text), `"`), nil
}

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type request struct {
	Model     string    `json:"model"`
	MaxTokens int       `json:"max_tokens"`
	System    string    `json:"system"`
	Messages  []message `json:"messages"`
}

type response struct {
	Content []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"content"`
}

func ask(ctx context.Context, system, prompt string, maxTokens int) (string, error) {
	key := os.Getenv("ANTHROPIC_API_KEY")
	if key == "" {
		return "", errors.New("art: ANTHROPIC_API_KEY is not set in .env")
	}
	model := os.Getenv("ANTHROPIC_MODEL")
	if model == "" {
		model = "claude-sonnet-5-5"
	}

	res, err := httpclient.
		Header("x-api-key", key).
		Header("anthropic-version", "2023-06-01").
		Timeout(90*time.Second).
		JSON(request{Model: model, MaxTokens: maxTokens, System: system, Messages: []message{{Role: "user", Content: prompt}}}).
		Post(ctx, "https://api.anthropic.com/v1/messages")
	if err != nil {
		return "", err
	}
	if err := res.EnsureSuccessful(); err != nil {
		return "", fmt.Errorf("art: Claude API: %w: %s", err, res.Text())
	}

	body, err := res.JSON[response]()
	if err != nil {
		return "", err
	}
	var text strings.Builder
	for _, block := range body.Content {
		if block.Type == "text" {
			text.WriteString(block.Text)
		}
	}
	return text.String(), nil
}

// Board asks Claude for a picture and turns it into a playable target, retrying when
// a drawing comes out too flat for the grid.
func Board(ctx context.Context, prompt string, avoid []string) (title, target string, err error) {
	for attempt := 1; attempt <= 3; attempt++ {
		var drawing Drawing
		drawing, err = Draw(ctx, prompt, avoid)
		if errors.Is(err, ErrRefused) {
			return "", "", err
		}
		if err == nil {
			target, err = Rasterize(drawing.SVG)
		}
		if err == nil {
			err = Check(target)
		}
		if err == nil {
			return drawing.Title, target, nil
		}
	}
	return "", "", err
}
