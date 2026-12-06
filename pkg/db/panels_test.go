package db

import (
	"context"
	"testing"
	"time"

	"gorm.io/gorm"
)

// assertPanels runs the dashboard panel queries against the fixtures of
// seedQueryFixtures. It is part of assertQueryHelpers so that it runs on
// every dialect: the SQL for buckets and percentiles differs on each.
func assertPanels(ctx context.Context, t *testing.T, d *gorm.DB, service string) {
	t.Helper()

	for _, w := range []struct {
		name   string
		layout string
	}{{"24h", bucketHour}, {"30d", bucketDay}} {
		vitals, err := GetVitalsPanel(ctx, d, service, ParseWindow(w.name))
		if err != nil {
			t.Fatalf("GetVitalsPanel(%s) error = %v", w.name, err)
		}
		if len(vitals.Stats) != 1 || vitals.Stats[0].P75 != 3 || vitals.Stats[0].P99 != 4 || vitals.Stats[0].Count != 4 {
			t.Fatalf("GetVitalsPanel(%s) stats = %+v, want LCP p75 3, p99 4 of 4", w.name, vitals.Stats)
		}
		if len(vitals.Series) != 1 || vitals.Series[0].Value != 3 {
			t.Fatalf("GetVitalsPanel(%s) series = %+v, want one point at 3", w.name, vitals.Series)
		}
		at, err := time.Parse(w.layout, vitals.Series[0].Bucket)
		if err != nil || time.Since(at) > 25*time.Hour || time.Since(at) < 0 {
			t.Fatalf("GetVitalsPanel(%s) bucket %q is not a current %s bucket: %v", w.name, vitals.Series[0].Bucket, w.layout, err)
		}

		net, err := GetNetworkSummary(ctx, d, service, ParseWindow(w.name))
		if err != nil {
			t.Fatalf("GetNetworkSummary(%s) error = %v", w.name, err)
		}
		// The fixtures hold one "ok" and one "abandoned" sample.
		if net.Requests != 2 || net.Failed != 0 || len(net.Buckets) != 1 || net.Elapsed == nil {
			t.Fatalf("GetNetworkSummary(%s) = %+v", w.name, net)
		}
		if _, err := time.Parse(w.layout, net.Buckets[0].Bucket); err != nil {
			t.Fatalf("GetNetworkSummary(%s) bucket %q: %v", w.name, net.Buckets[0].Bucket, err)
		}
	}

	// A report a browser extension caused, which the panel hides by default.
	noise := &SecurityReportEntry{
		CreatedAt: time.Now(), Service: service, ReportType: reportTypeCSPViolation,
		EffectiveDirective: "script-src", BlockedURI: "chrome-extension://abcdef/inject.js", RawJSON: "{}",
	}
	if err := d.Create(noise).Error; err != nil {
		t.Fatalf("creating extension report: %v", err)
	}
	defer d.Unscoped().Delete(noise)

	reports, err := GetReportsPanel(ctx, d, service, ParseWindow("7d"), false)
	if err != nil {
		t.Fatalf("GetReportsPanel() error = %v", err)
	}
	var total int64
	for _, c := range reports.Counts {
		total += c.Count
	}
	if total != 4 || reports.Extensions != 1 {
		t.Fatalf("counted %d reports and %d from extensions, want 4 and 1", total, reports.Extensions)
	}
	// script-src arrives once in each table and is one issue; img-src and
	// style-src once each.
	if len(reports.Issues) != 3 || reports.Issues[0].Directive != "script-src" || reports.Issues[0].Count != 2 {
		t.Fatalf("issues = %+v, want script-src twice first of three", reports.Issues)
	}
	if seen := reports.Issues[0].LastSeen; seen.IsZero() || time.Since(seen.Time) > time.Hour {
		t.Fatalf("issue last seen = %v, want just now", seen)
	}
	if len(reports.RecentReports) != 2 || len(reports.RecentReportTo) != 2 || len(reports.TopDirectives) != 3 {
		t.Fatalf("recent %d + %d, directives %d; want 2, 2 and 3",
			len(reports.RecentReports), len(reports.RecentReportTo), len(reports.TopDirectives))
	}

	withNoise, err := GetReportsPanel(ctx, d, service, ParseWindow("7d"), true)
	if err != nil {
		t.Fatalf("GetReportsPanel(extensions) error = %v", err)
	}
	if len(withNoise.RecentReports) != 3 || len(withNoise.Issues) != 4 {
		t.Fatalf("with extensions: recent %d issues %d, want 3 and 4", len(withNoise.RecentReports), len(withNoise.Issues))
	}
}

func TestPruneOlderThan(t *testing.T) {
	ctx := context.Background()
	d := newSchemaDB(ctx, t)
	old := time.Now().Add(-100 * 24 * time.Hour)
	for _, at := range []time.Time{old, time.Now()} {
		if err := d.Create(&WebVital{CreatedAt: at, Service: "s", Name: "LCP", Value: 1}).Error; err != nil {
			t.Fatal(err)
		}
		if err := d.Create(&ReportToEntry{CreatedAt: at, Service: "s", ReportType: reportTypeCSP, RawJSON: "{}"}).Error; err != nil {
			t.Fatal(err)
		}
	}

	deleted, err := PruneOlderThan(ctx, d, time.Now().Add(-90*24*time.Hour))
	if err != nil || deleted != 2 {
		t.Fatalf("PruneOlderThan() = %d, %v; want 2 rows", deleted, err)
	}
	var left int64
	if err := d.Unscoped().Model(&WebVital{}).Count(&left).Error; err != nil || left != 1 {
		t.Fatalf("%d web vitals left, %v; want the recent one", left, err)
	}
}

func TestBrowserName(t *testing.T) {
	for ua, want := range map[string]string{
		"": "",
		"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36":                         "Chrome 131",
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0": "Edge 131",
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15":         "Safari 18",
		"Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0":                                                        "Firefox 133",
		"curl/8.7.1": "其他",
	} {
		if got := BrowserName(ua); got != want {
			t.Errorf("BrowserName(%q) = %q, want %q", ua, got, want)
		}
	}
}

func TestEventTime(t *testing.T) {
	now := time.Now()
	if got := eventTime(now, 90_000); now.Sub(got) != 90*time.Second {
		t.Errorf("age 90 s moved the time by %s", now.Sub(got))
	}
	// No age, a negative one, and one past the bound all mean "now".
	for _, age := range []int64{0, -5, int64(30 * 24 * time.Hour / time.Millisecond)} {
		if got := eventTime(now, age); !got.Equal(now) {
			t.Errorf("age %d moved the time to %s", age, got)
		}
	}
}
