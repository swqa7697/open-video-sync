package main

import (
	"context"
	"strings"
)

// checks names Make targets and integration jobs. The browser and image
// exercise the combined application, even when only one module changed.
type checks struct {
	Targets []string `json:"targets"`
	Build   bool     `json:"build"`
	Browser bool     `json:"browser"`
	Image   bool     `json:"image"`
}

func fullChecks() checks {
	return checks{
		Targets: []string{"check", "test-sync", "test-sync-race", "test-web", "test-helper", "test-scripts", "test-scripts-race"},
		Build:   true, Browser: true, Image: true,
	}
}

func (a *app) topicPlan(ctx context.Context, p plan) (plan, error) {
	// Compare the tested tree to the event base. Count both sides of renames.
	raw, err := a.git(ctx, "diff", "--name-only", "-z", "--no-renames", p.Record.BaseSHA, p.Record.MergeSHA, "--")
	if err != nil {
		return p, err
	}
	var sync, web, helper, scripts, browser, image bool
	for path := range strings.SplitSeq(strings.TrimSuffix(raw, "\x00"), "\x00") {
		switch {
		case strings.HasSuffix(path, ".md"), strings.HasPrefix(path, ".agents/"), strings.HasPrefix(path, ".claude/"),
			strings.HasPrefix(path, ".greptile/"), strings.HasPrefix(path, ".vscode/"):
			continue
		case strings.HasPrefix(path, "modules/sync/"):
			sync = true
			if strings.HasSuffix(path, "_test.go") {
				continue
			}
		case strings.HasPrefix(path, "modules/web/"):
			web = true
			if strings.HasSuffix(path, ".test.ts") {
				continue
			}
			if strings.HasPrefix(path, "modules/web/playwright") {
				browser = true
				continue
			}
		case strings.HasPrefix(path, "modules/helper/"):
			helper = true
			if strings.HasSuffix(path, ".test.mjs") {
				continue
			}
			// The web package imports these public helper exports directly.
			switch strings.TrimPrefix(path, "modules/helper/") {
			case "bridge-json.js", "bridge-json.d.ts", "media-codecs.js", "media-codecs.d.ts", "package.json", "scripts/build.mjs":
				web = true
			}
		case strings.HasPrefix(path, "tests/e2e/"):
			browser = true
			continue
		case strings.HasPrefix(path, "deploy/"), strings.HasPrefix(path, "scripts/image-smoke/"),
			strings.HasPrefix(path, "scripts/proxy-smoke/"), strings.HasPrefix(path, "scripts/internal/smoke/"):
			scripts, image = true, true
			continue
		case strings.HasPrefix(path, "scripts/deploy/"), strings.HasPrefix(path, "scripts/release/"),
			strings.HasPrefix(path, "scripts/internal/releaseinfo/"), strings.HasPrefix(path, "scripts/gofmt/"):
			scripts = true
			continue
		default:
			// Workflows, shared tooling, versions, wire fixtures and unknown paths.
			return p, nil
		}
		browser, image = true, true
	}

	p.Record.Mode, p.Reason = "partial", "checks selected from the PR diff"
	p.Checks = checks{Targets: []string{"format-check"}}
	if sync || web || helper || scripts || browser || image {
		p.Checks = checks{Targets: []string{"check"}, Build: true, Browser: browser, Image: image}
	}
	if sync {
		p.Checks.Targets = append(p.Checks.Targets, "test-sync", "test-sync-race")
	}
	if web {
		p.Checks.Targets = append(p.Checks.Targets, "test-web")
	}
	if helper {
		p.Checks.Targets = append(p.Checks.Targets, "test-helper")
	}
	if scripts {
		p.Checks.Targets = append(p.Checks.Targets, "test-scripts", "test-scripts-race")
	}
	return p, nil
}
