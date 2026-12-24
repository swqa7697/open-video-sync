package main

import (
	"context"
	"strings"
)

// Each matrix job shares its toolchain and cache across the selected Make targets.
type checkJob struct {
	Name    string `json:"name"`
	Targets string `json:"targets"`
}

type checks struct {
	Jobs    []checkJob `json:"jobs"`
	Build   bool       `json:"build"`
	Browser bool       `json:"browser"`
	Image   bool       `json:"image"`
}

type modules struct {
	sync, web, helper, scripts bool
}

func (m modules) jobs() []checkJob {
	static := "check"
	if m.web {
		static += " test-web"
	}
	if m.helper {
		static += " test-helper"
	}
	jobs := []checkJob{{"check", static}}

	var tests, race []string
	if m.sync {
		tests = append(tests, "test-sync")
		race = append(race, "test-sync-race")
	}
	if m.scripts {
		tests = append(tests, "test-scripts")
		race = append(race, "test-scripts-race")
	}
	if len(tests) > 0 {
		jobs = append(jobs,
			checkJob{"go-test", strings.Join(tests, " ")},
			checkJob{"go-race", strings.Join(race, " ")},
		)
	}
	return jobs
}

func fullChecks() checks {
	return checks{
		Jobs:  modules{sync: true, web: true, helper: true, scripts: true}.jobs(),
		Build: true, Browser: true, Image: true,
	}
}

func (a *app) topicPlan(ctx context.Context, p plan) (plan, error) {
	// Compare the tested tree to the event base. Count both sides of renames.
	raw, err := a.git(ctx, "diff", "--name-only", "-z", "--no-renames", p.Record.BaseSHA, p.Record.MergeSHA, "--")
	if err != nil {
		return p, err
	}
	var selected modules
	var browser, image bool
	for path := range strings.SplitSeq(strings.TrimSuffix(raw, "\x00"), "\x00") {
		switch {
		case strings.HasSuffix(path, ".md"), strings.HasPrefix(path, ".agents/"), strings.HasPrefix(path, ".claude/"),
			strings.HasPrefix(path, ".greptile/"), strings.HasPrefix(path, ".vscode/"):
			continue
		case strings.HasPrefix(path, "modules/sync/"):
			selected.sync = true
			if strings.HasSuffix(path, "_test.go") {
				continue
			}
		case strings.HasPrefix(path, "modules/web/"):
			selected.web = true
			if strings.HasSuffix(path, ".test.ts") {
				continue
			}
			if strings.HasPrefix(path, "modules/web/playwright") {
				browser = true
				continue
			}
		case strings.HasPrefix(path, "modules/helper/"):
			selected.helper = true
			if strings.HasSuffix(path, ".test.mjs") {
				continue
			}
			// The web package imports these public helper exports directly.
			switch strings.TrimPrefix(path, "modules/helper/") {
			case "bridge-json.js", "bridge-json.d.ts", "media-codecs.js", "media-codecs.d.ts", "package.json", "scripts/build.mjs":
				selected.web = true
			}
		case strings.HasPrefix(path, "tests/e2e/"):
			browser = true
			continue
		case strings.HasPrefix(path, "deploy/"), strings.HasPrefix(path, "scripts/image-smoke/"),
			strings.HasPrefix(path, "scripts/proxy-smoke/"), strings.HasPrefix(path, "scripts/internal/smoke/"):
			selected.scripts, image = true, true
			continue
		case strings.HasPrefix(path, "scripts/deploy/"), strings.HasPrefix(path, "scripts/release/"),
			strings.HasPrefix(path, "scripts/internal/releaseinfo/"), strings.HasPrefix(path, "scripts/gofmt/"):
			selected.scripts = true
			continue
		default:
			// Workflows, shared tooling, versions, wire fixtures and unknown paths.
			return p, nil
		}
		browser, image = true, true
	}

	p.Record.Mode, p.Reason = "partial", "checks selected from the PR diff"
	if selected == (modules{}) && !browser && !image {
		p.Checks = checks{Jobs: []checkJob{{"format-check", "format-check"}}}
	} else {
		p.Checks = checks{Jobs: selected.jobs(), Build: true, Browser: browser, Image: image}
	}
	return p, nil
}
