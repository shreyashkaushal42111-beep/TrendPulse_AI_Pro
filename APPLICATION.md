# TrendPulse AI

A Django workspace for researching YouTube India trends. Explore keyword histories, inspect video engagement, save topics and build private research briefs with traceable evidence.

The [product requirements](PRODUCT_REQUIREMENTS.md) map the six user roles, feature scope, evidence definitions and outstanding release work.

## Channel analytics

[Open channel analytics](https://trendpulseaipro-production.up.railway.app/channels/) and choose a source. Existing links to `/creators/` still work.

| Source | What you can inspect |
| --- | --- |
| Recorded channel | Search the India archive for a channel. Select a video to see its recorded history or a comparison with the median from the same collection when only one capture is available. Channel names can overlap. |
| Public YouTube handle | Enter an @handle, channel ID or channel link. Inspect public channel totals and up to 20 recent uploads, then select an upload for its views, likes and comments. |
| Private Studio CSV | Open a video table or daily totals file. The browser processes the file locally and clears it on reload. |

Choose a metric card to reorder the bars. Select a video to update the charts and inspect its details. In the archive and CSV modes, compare videos with similar reach, look for recurring title terms and export the selected rows.

For a CSV, use English headers with **Views** and either **Video title** or **Date**. You can also include **Video publish time**, **Likes**, **Comments**, **Watch time (hours)**, **Subscribers** and **Impressions**. Use one channel per file, up to 8 MB and 20,000 data rows. The date filter ends at the newest date in the source.

Public lookup uses the configured server-side `YOUTUBE_API_KEY` and the YouTube Data API for [channels](https://developers.google.com/youtube/v3/docs/channels/list), [uploads](https://developers.google.com/youtube/v3/docs/playlistItems/list) and [video statistics](https://developers.google.com/youtube/v3/docs/videos/list). It never adds lookup results to the India archive. Results are cached for 15 minutes. The lookup budget is 12 cache misses per UTC hour per cache backend, per worker with local memory. The dashboard works with archive records and CSV files even without a key.

## Presentation mode

Once you have results on Overview, Channels or Compare, select **Present**. Your current selection stays active. Choose **Reset** for the whole report, or press **Esc** to leave the presentation. The browser may keep the report inside the tab if full screen is unavailable.

## Compare channels

**Filter from a chart.** Select a bar or line to focus on its channel, a point to inspect one video, or a weekday to compare that day across the current samples. Select the same mark again to undo it. Use the letter buttons to choose several channels. Ctrl-click or Command-click also works on bars. The original channel letters stay the same while the dashboard is filtered.

KPIs, charts, video lists, AI insights, chat and PDF export use the same selection. The chart you clicked keeps context so you can change your choice. Click a chat bar or date point to focus the dashboard on its underlying uploads. Changing the selection clears the old conversation. For one video, insights can compare its views with the other filtered uploads from that channel. Public profile totals remain channel-wide.

**Clear selection** removes chart filters while keeping the date range, title search and per-channel limit. **Reset filters** restores the initial view. Weekday filters apply after the upload limit and exclude undated rows.

**AI comparison insights** update whenever the selection or filters change. The cards show the highest reported averages, the gap to the next channel, ties and missing coverage. Select a card to inspect the corresponding videos. The summary checks how much a single video contributes to the leading channel’s views and whether another channel has a higher median. When enough comparable videos exist, it checks the strongest interaction rate against the median of three to five nearby uploads from the same channel by log view count.

**Download PDF** saves a two-page report with the active filters, sample sizes, metric leaders, insights, average charts and top videos. The selected metric drives the per-channel lines. Each line uses a separate scale so an unusually popular upload on one channel cannot obscure another channel’s data. Use the bars for direct comparisons. Private Studio exports are processed in the browser. Review video titles and file names before sharing.

[Open the comparison dashboard](https://trendpulseaipro-production.up.railway.app/channels/compare/). Enter one public @handle or channel link in each field. Add more by separating handles with commas, up to five channels. You can add more channels or remove one using its chip. The comparison keeps successful lookups when another fails, rejects duplicates by channel ID, and uses the same 15-minute cache and lookup budget as the single-channel page.

Use one source at a time. Choose two to five channel names from the latest 1,500 archived uploads. The report includes up to 20 per channel. Studio mode accepts separate video-table CSVs named for their channels. Your files and chat stay in this tab.

Profile totals remain channel-wide. The publication window ends on the newest upload in the selected set, followed by a common per-channel limit. The lines align each channel’s latest uploads on the right, so a slope describes different uploads. Measuring growth requires repeated observations. Missing counts stay missing.

Open **Ask AI** and try “Compare average views for A vs B in the last 7 days” followed by “And likes?”. For video-level detail, try “Top 3 by comments per channel”. You can also refer to channels by display name or @handle. Unavailable metrics are marked and each channel keeps its own sample.

## Ask TrendPulse

On the [overview](https://trendpulseaipro-production.up.railway.app/) or [channel page](https://trendpulseaipro-production.up.railway.app/channels/), open **Ask AI**. The assistant uses the selected source, dashboard filters and focused video or day. Only the last 12 turns are displayed. Changing scope or reloading the tab clears the chat. Public channel totals are labeled separately from video counts.

- Explore the selection with “Top 3 by views” followed by “Compare their comments”. Select a bar to inspect that result or a title to open the original record.
- After a public lookup, ask “Channel profile” or “When was this channel created?” for the channel’s [reported details](https://developers.google.com/youtube/v3/docs/channels). You can mention its @handle in a question. To switch channels, use the search box.
- Use double quotes around specific title fragments, especially dates or words such as “views”.
- Try “Which topics get the most comments?” for repeated title terms. Each word needs two measured examples, and one video can match several terms. A comparison alone cannot establish cause.
- Try “Show monthly views” or “Compare last 7 days vs previous 7 days”. A time window ends on the latest available date. A month in a rolling window uses 30 days, while named calendar months use the recorded dates. A video table groups cumulative counts by publication date. Only repeated captures or daily exports support observations over time.

The browser uses a small local intent classifier with TF-IDF features from words and character trigrams. A constrained parser resolves dates, metrics, conditions and references in English, Hindi and Hinglish. Calculations and charts use the dashboard rows directly. Unsupported phrasing may need clarification. The assistant cannot infer earnings, retention or private audience characteristics.

If an on-device language model is already available through the [browser Prompt API](https://developer.chrome.com/docs/ai/prompt-api), an unrecognized question may get a suggested rephrasing. The optional helper receives only the question, returns an allowed operation and field, and cannot supply numerical answers. It never initiates a model download. No server chat credentials are required.

## Interactive overview

Filter by title or channel, then click a keyword to narrow the selection. Switch between views, likes and comments to rank the same selection. Select a video bar to find up to three related titles or export the filtered rows as CSV.

The browser analyzes up to 300 recently collected public videos. The full archive totals below the workspace stay unfiltered. Recorded counts are cumulative, so use the growth report to compare observations over time.

- **Keyword momentum** plots the keyword's share of the entire India list at each capture. Select a point to inspect its count, timestamp and linked collection comparison. The forecast compares one-lag ridge regression with carrying forward the latest share using three rolling checks. It requires at least eight captures and three appearances. Treat it as an exploratory next-list estimate.
- **Pattern finder** standardizes log-transformed views, likes and comments. With at least ten videos, it highlights the largest mean distance to five nearest neighbors when scores differ. An isolated video may be unusually small or large.
- **Related titles** ranks shared words by TF-IDF cosine similarity within the selection. It can miss paraphrases or translations. This runs locally in the browser without model downloads or API keys.

Run `node dashboard/pulse.test.cjs`, `node dashboard/creator.test.cjs` and `node --test dashboard/assistant.test.cjs dashboard/channel-compare.test.cjs dashboard/channel-report.test.cjs` for the analysis checks and `python manage.py test dashboard` for the Django suite.

PDF export loads the bundled [pdf-lib 1.17.1](https://github.com/Hopding/pdf-lib) browser build on demand. Its MIT license is in `dashboard/static/studio/vendor/pdf-lib-LICENSE.md`. The checked-in PDF background can be regenerated with `python ops/build_comparison_sheet.py` using ReportLab 4.4.9. The web service does not need ReportLab at runtime.

## Discovery and reporting changes in the development checkout

Apply the Django migrations before starting this version. Future successful refreshes capture the list of video IDs and titles together. The first list establishes a baseline. The second enables comparison. Pre-existing archive counts cannot reconstruct historical lists and are not backfilled.

- **[Explore → 24-hour growth](#observed-24-hour-video-growth)** shows which videos met the recorded growth rule and which lacked follow-up data. Save a private brief for the list or an individual video.
- **Explore → Collection changes** shows how a keyword’s share of the captured list changed, plus source titles. Open Research from a comparison to bind the brief to that collection. The read-only API is `GET /api/collection-shifts/`; supply `?snapshot=<id>` for an earlier comparison.
- **Explore → Video themes** groups similar videos after `manage.py index_videos`. The command uses complete-linkage clustering on up to 2,000 recent normalized embeddings, with a cosine distance threshold of 0.32. Only groups of two or more are shown. Theme links identify a membership set in the current index.
- **Research** can combine keyword history with related videos, or retrieve evidence from the signed-in user’s most recent 250 saved briefs. Try “Find my saved briefs about trailer.” Private report text never enters the shared video index.
- **Saved briefs** support question search and plain-text download with observation dates and source links.
- **Research → Saved briefs → Follow up** lets the owner continue from a saved observation set. Ask which example had the most comments, follow with “and the lowest?”, or use “source 2” to focus the next answer. Each turn is saved separately and links back to its parent. Start another follow-up from any earlier answer to branch. New research from the Ask tab uses the current collection. API clients can supply an owned brief's integer `parent_id` with the question in `POST /api/research/`. Apply the accounts migration before using follow-ups.

## Run locally

Use Python 3.12 or 3.13. The P0 checks used Python 3.12, Django 6.1 and SQLite. Open PowerShell in the directory containing `manage.py`. Choose your database before migrating. An empty checkout defaults to SQLite. To use PostgreSQL, set `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST` and `DB_PORT` in an untracked `.env`, and leave `TRENDPULSE_SQLITE` unset.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip check
python manage.py check
python manage.py migrate --noinput
python manage.py migrate --check
python manage.py runserver
```

If you have Python 3.13, use `py -3.13` for the first command. If activation is disabled, call `.\.venv\Scripts\python.exe` in place of `python`. On an existing installation, back up the database and apply migrations normally, including `accounts.0004_align_researchbrief_parent`. Keep the original migration history.

Open http://127.0.0.1:8000/, register and choose a role. The archive starts empty. Set `YOUTUBE_API_KEY` locally and run `python youtube_collector.py` for a real collection, or use the staff dashboard refresh. Explore a topic, save it and open the role prompt on Overview. Use Research → Saved briefs for private sources, follow-ups and downloads.

For semantic retrieval and local model ranking, run `python manage.py prepare_models` once with network access and `python manage.py index_videos` after collecting data. Without weights, word matching and cited rule-based actions remain available. Stored evidence is required for a substantive brief.

### Release checks

Run these commands in a separate activated PowerShell session to keep the SQLite override out of the application session.

```powershell
$env:TRENDPULSE_SQLITE = "1"
python manage.py makemigrations --check --dry-run
python manage.py test
Remove-Item Env:TRENDPULSE_SQLITE
```

For deployment, set a stable random `SECRET_KEY`, `DEBUG=false` and a comma-separated `ALLOWED_HOSTS` list. Serve HTTPS, run `python manage.py check --deploy`, migrate the target database and run `python manage.py collectstatic --noinput`. Serve `staticfiles/` at `/static/` and use the `trendpulse.wsgi:application` entry point. The development server is for local use.

## Automatic deployments

Push or merge into `main`. The [Deploy to Railway workflow](.github/workflows/railway-deploy.yml) runs two required jobs in parallel. Manual runs from `main` use the same checks.

| Job | Checks |
| --- | --- |
| Dashboard tests | Node.js 24 checks script syntax and runs every dashboard test file, including CSV analysis, chat, comparisons and PDF export. |
| Django tests and production startup | Python 3.12 installs the production dependencies, checks migrations, migrates a fresh PostgreSQL database and runs the full Django suite. With debugging off, the job collects static files, starts Gunicorn and checks health, overview, discovery, channel analytics and comparison pages. |

Both jobs have read-only repository access. They use a temporary database and need no production secrets. If either fails, is skipped or is cancelled, the deployment branch stays unchanged. Inspect the failed step under **Actions → Deploy to Railway**, fix the problem and push again. Retry a transient failure from the same run.

**Update Railway source** verifies the current app before publishing the latest tested commit from `main`. If Railway reports success and the live probes pass, the workflow saves the outgoing revision on `railway-stable`. Otherwise it retains the earlier verified checkpoint. Publishing requires a checkpoint. The two branch updates are atomic. Railway watches `render-deploy` and builds the service using `railway.toml`. Make changes on `main` and leave both deployment branches to the workflows.

1. Check **Actions → Deploy to Railway → Update Railway source** for the deployed commit. Superseded commits are skipped.
2. Check the Railway status on the same commit for the deployment result. Open [Health](https://trendpulseaipro-production.up.railway.app/health/) and [Compare](https://trendpulseaipro-production.up.railway.app/channels/compare/) to verify the app.
3. If the branch update fails, inspect the failed step and retry **Run workflow** on `main` for transient errors. The workflow skips outdated commits and refuses to overwrite independent changes on `render-deploy`.

## Automatic recovery

For user records, see [Database backup and recovery](BACKUPS.md). The procedure below covers application releases.

[Railway health and recovery](.github/workflows/railway-recovery.yml) runs on Railway status updates, on a ten-minute schedule and on demand from **Actions**. GitHub can delay scheduled runs. The workflow checks the current deployment branch and verifies the latest status from Railway's GitHub app. It ignores older deployments and waits for pending builds.

- A failed deployment triggers recovery immediately after confirmation.
- For a running app, the monitor checks the health response and available revision, overview API, four public pages and scripts for comparisons and chat. Three failed rounds, 30 seconds apart, trigger recovery. The same probes run on the local Gunicorn build before release.
- Recovery creates a new commit on `render-deploy` with the exact tree from `railway-stable`. Railway rebuilds that code. Its next status event and the scheduled monitor check the result. Recovery preserves Git history and leaves `main` unchanged.
- If the restored version also fails, the job stops with an error instead of repeatedly redeploying. Check Railway build logs, database availability and service limits. Repair or revert the faulty change on `main` and push a new commit. The next passing build can deploy even after a recovery.

Recovery covers code. Database migrations, data, provider outages and Railway environment variables require separate recovery procedures. Keep migrations backward compatible and maintain independent backups. Scheduled checks use GitHub Actions and can wake a sleeping service. Run `python -m unittest discover -s ops -p "test_*.py"` to simulate recovery with temporary Git repositories.

## Railway Free with Neon PostgreSQL

Use an empty Free project with one GitHub service. Grant access only to this repository and select `render-deploy`. Check that the account permits outbound connections to Neon. Stay on the no-card tier and do not add paid resources. Free compute can sleep or pause at the usage limit.

Before deploying, set a stable random `SECRET_KEY`, the direct Neon TLS connection string as `DATABASE_URL`, `DEBUG=false`, `TRENDPULSE_TRUST_PROXY=1`, `GUNICORN_CMD_ARGS=--preload` and `OPENBLAS_NUM_THREADS=1`. Set `YOUTUBE_API_KEY` privately for live collection. Keep all credentials out of Git. Railway supplies `PORT` and the generated domain. Generate a public domain under Networking and redeploy after changes to the domain. Django accepts the assigned hostname and the Railway health probe. Use `ALLOWED_HOSTS` for any additional trusted domains.

Railpack uses Python 3.12. The root `railway.toml` collects assets, migrates at startup and checks `/health/`. Check migration logs and verify the signed-in workflow described below. A healthy probe alone does not test the database.

## Render deployment with Neon Free

Create a dedicated Neon Free project in AWS Singapore. In **Connect**, select the direct PostgreSQL connection for the application database. Keep the TLS parameters in the URL. Use the connection string only in the Render secret field. Never put it in the repository, a screenshot or logs.

[Deploy the render-deploy branch](https://render.com/deploy?repo=https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/tree/render-deploy) or choose **New → Blueprint** and select `render-deploy` with the root `render.yaml`. Confirm one Free web service in Singapore and no Render database. Enter the Neon URL as `DATABASE_URL` and the YouTube Data API key as `YOUTUBE_API_KEY`. Set these manually in Environment for an existing service. Stop if the dashboard requests billing details or shows a paid plan.

The Blueprint generates a stable `SECRET_KEY` and sets `DEBUG=false`, `ALLOWED_HOSTS=.onrender.com` and `TRENDPULSE_TRUST_PROXY=1`. Django requires TLS in production and checks reused database connections after idle periods. The free service and database can sleep, so the first request may take longer. Monitor free quotas and keep independent backups.

Build on Python 3.12.16 with `pip install -r requirements.txt && python manage.py collectstatic --noinput`. WhiteNoise serves hashed assets. Start with `python manage.py migrate --noinput && gunicorn trendpulse.wsgi:application --log-file - --workers 2 --timeout 120`. Gunicorn reads Render's PORT. Check migration logs and confirm `/health/` returns HTTP 200 with `ok`. This probe checks the web process only. Verify database access by registering, signing out and signing in, opening Explore, creating a Research brief, following up from Saved briefs and downloading the result. A new database has no YouTube history until a successful staff refresh or collection.

The CPU build uses lexical retrieval and evidence-linked rules without weights. On a host with sufficient memory and persistent storage, run `python manage.py prepare_models` once, then `python manage.py index_videos` after collection. Keep weights and indexes outside Git. The free web service has ephemeral storage, so neither command runs at startup.

Production requires secure cookies and redirects HTTP to HTTPS. Set `TRENDPULSE_TRUST_PROXY=1` only behind a trusted proxy that overwrites X-Forwarded-Proto and blocks direct access. HSTS starts at 300 seconds on the application host. Review W005 and W021 with the domain owner before enabling subdomain coverage or preload. Verify live ingestion, sign-in, private downloads and static assets on the target host.

## Research workflow

```mermaid
flowchart LR
 A[Question and workspace role] --> B[LangGraph tool router]
 B --> C[Trend snapshots]
 B --> I[Video growth from two captured lists]
 I -->|Dated counts and role guidance| H
 B --> D[Video retrieval]
 C -->|Specific topic missing| D
 D --> E[Rank fusion of TF-IDF and MiniLM vectors]
 C --> F[Cited observations]
 E --> F
 F --> G[LangChain and local instruction model]
 G --> H[Private saved brief and suggested action]
```

MiniLM uses masked mean pooling and cosine search over a local SQLite vector index. Research considers up to 2,000 recent video records. Model files and indexes stay outside Git. The local SmolLM2 model ranks a bounded set of source-linked actions and helps select tools for ambiguous queries. Report numbers come from the database. If the model is unavailable, the first eligible cited action is shown with its rule-based provenance. To use a running Ollama service instead for action selection, set TRENDPULSE_OLLAMA_MODEL to its installed model name.

The PyTorch forecaster estimates next-snapshot keyword frequency. It fits ridge regression to the two previous counts and compares its rolling absolute error against persistence over three held-out observations. Nine snapshots are required. Video sentiment describes title and description text. Current cumulative engagement counts are observations, not unique audience reach.

## APIs and operations

Open **Explore → Topics → Forecast track record** for walk-forward error on a keyword’s share of the YouTube India list. Choose 6 or 24 hours to compare a ridge estimate with carrying the latest share forward. The benchmark uses up to 180 recent collection snapshots. Each estimate learns from earlier examples whose entire follow-up window has closed. Both methods are scored on the same observations in percentage points. The separate next-snapshot forecast on the Forecast tab still measures archive mentions.

To export comparable dated results for several keywords, run `python manage.py benchmark_topics --topic cricket --topic gaming`. The JSON output includes both horizons, the observed period, eligible and matched counts, cadence breakdowns and each scored estimate with its source snapshot IDs. Specify `--hours 24` for a single horizon.

- Explore offers collection-to-collection keyword changes at `/discover/changes/` and groups of related videos at `/discover/themes/`. Use `/api/collection-shifts/` for the measured changes. Topic and video history views include range selection and a keyboard-accessible chart.
- `manage.py collection_cycle --key SLOT --digests` captures a list, refreshes the index and prepares private briefs for watched changes. Supply one stable key per intended run and reuse the key and options when retrying. Staff can review the recorded stage and error type in Django admin. A scheduler must invoke the command.
- `manage.py export_growth_cohort --output growth.csv` exports observed baseline metrics, follow-up counts and label status to a new file. The default 24-hour growth event requires both double the baseline views and at least 10,000 additional views. Use the label coverage to assess whether the available data supports model evaluation.

- GET /api/videos/, /api/trends/, /api/predictions/ and /api/overview/ expose collection data.
- GET and POST /api/research/ use Django session authentication. POST accepts a JSON question. Browser writes require CSRF. Private results are scoped to the signed-in user.
- `manage.py workspace_digest` generates dated research briefs for watched topics. Run through a scheduler for periodic monitoring.
- `manage.py test` covers page rendering, registration, access control, collection updates, retrieval and forecasting. Set TRENDPULSE_SQLITE=1 to isolate tests from PostgreSQL.
- `manage.py evaluate_research` reports fixture retrieval hit@1 and walk-forward forecasting errors. These diagnostics do not measure production accuracy.
- `manage.py check` validates Django configuration.

## Hosted six-hour YouTube refresh

The GitHub Actions workflow `.github/workflows/youtube-refresh.yml` runs from the default branch (`main`). The deployed Django service stays on `render-deploy`. The workflow calls `POST /ops/youtube-refresh/` at 00:07, 06:07, 12:07 and 18:07 UTC (05:37, 11:37, 17:37 and 23:37 IST). GitHub can delay or skip scheduled jobs. Inspect Actions → YouTube refresh for results or use Run workflow on main to retry the current slot. Only changes to the workflow itself also trigger a verification run.

The runner uses a short-lived GitHub OIDC token, with no repository checkout or database or YouTube credentials. Only this repository, workflow, audience and main branch are accepted. The server chooses the UTC slot and ignores request data. It reuses any real capture already in that slot. A row lock and the unique run key prevent concurrent retries from duplicating history. Empty responses roll back. Actual captures append video counters, keyword history and dated snapshots. Missed periods remain gaps. This capture-only job does not load model weights or generate private digests. Do not run the Windows scheduler against this hosted database at the same time.

Check **Explore → Collection changes** after two successful captures. On Railway Free, Neon Free and GitHub Actions, monitor included compute, storage and minutes. Free tiers can pause when quotas run out. Keep paid overages disabled.

## Scheduled collection on Windows

After applying migrations and configuring the collector and local models, run the installer once from the deployment checkout. It registers a task for the signed-in Windows user. The computer must be awake and that user must be logged in for it to run.

```powershell
.\ops\install-collection-task.ps1 -PythonPath .\venv\Scripts\python.exe
```

The task calls `manage.py collection_tick` every ten minutes. Each six-hour UTC slot can produce one scheduled capture. The slots start at 05:30, 11:30, 17:30 and 23:30 India time. The first tick after startup processes the current slot. Missed collections stay missing. Each snapshot retains its actual capture time.

Failed stages become eligible for retry after 10, 30 and 60 minutes from their respective attempt starts. An empty upstream list counts as a failed collection. A completed capture can resume unfinished indexing or private digest generation even after its slot ends. To use another host scheduler, invoke the same command every ten minutes with one worker per database.

Open **Django admin → Collection runs** for missing-run warnings, error types, stages and retry times. After fixing a failure, use `manage.py collection_cycle --key SLOT_KEY --digests --require-data` to resume a captured slot or retry collection within its original slot. For an expired slot without a capture, leave the gap intact. To pause the Windows worker, use `Disable-ScheduledTask -TaskName 'TrendPulse YouTube collection'`.


## Verified local run before the growth report

The December 10, 2026 verification used the existing PostgreSQL database. A live YouTube refresh returned 49 records (40 new, 9 updated). The resulting collection had 216 videos, 36 keywords and 76 historical observations. The local MiniLM index covered 216 videos. LangGraph, the embedding model and the local instruction model were exercised on stored video data.

Ten Django tests passed on a separate test database. Four exact-word retrieval fixtures placed the expected document first. On the synthetic increasing-count series, rolling ridge MAE was 0.26 mentions versus 1.00 for persistence across three validation points. Real keywords had at most three observations, below the nine required to evaluate a forecast.

Personal preferences are available at /api/me/preferences/ (GET, PATCH). Use /api/me/watchlist/ to list saved topics and PUT or DELETE /api/me/watchlist/<id>/ to change the list.

## Observed 24-hour video growth

Open **Explore → 24-hour growth** or start with the list on **Collection changes**. The default is the most recent closed baseline, including periods without a usable follow-up. Until the first window closes, the oldest pending list is shown. Use Earlier and Later to navigate collections. Filters apply to the video list only. Expand a title to inspect both view counts or open YouTube.

Use the baseline selector to jump to one of the latest 28 actual captures. Earlier and Later step through the archive. The distribution bar counts videos meeting both thresholds, those below either threshold and unmeasured videos. The text labels provide the same counts.

A video qualifies if it gains at least 10,000 views and the later count is at least twice the starting count. Each baseline video uses the same follow-up list. The closest capture to 24 hours wins within an inclusive 18–30 hour window. An exact tie goes to the earlier list. Missing counters, absent videos and counter decreases remain unknown. Coverage is measured videos divided by all baseline IDs. This is a historical comparison, not a calibrated prediction.

The growth report and CSV exporter share the nearest-collection rule and default thresholds in `ml/cohorts.py`. The report waits until the baseline is 30 hours old so an earlier candidate cannot be displaced by an on-time capture. The CSV remains an export of the data available at export time and can include open windows. Use closed windows for final comparisons.

### Private research

**Save full-list brief** creates a private report over the full baseline, regardless of the active display filter. **View this evidence → Save video brief** focuses on one baseline ID and keeps the cohort for context. The existing Sources, Follow up and Download actions work on the saved evidence. No migrations, new secrets or index refresh are required.

In Research, ask “Show 24-hour video growth”, “Which video gained the most views in 24 hours?” or “What was the 24-hour growth coverage?” to use the default window. The growth node retrieves immutable snapshots directly. Source 1 describes the full baseline. The next sources are up to three examples sorted by measured gain, then video ID, with unknowns last. A follow-up such as “Which example gained the most views?” compares only the examples saved in that brief. Use the original report for the full list. Role guidance is selected from fixed, cited actions, so this route requires no language model weights.

Use “Which example had the highest baseline views?” or “Which had the highest follow-up views?” to inspect a particular count. “And the lowest?” keeps that metric. Ask “Which outcomes are unknown?” for the recorded reasons behind gaps in coverage. Asking during a pending window saves a dated status with a link back to that baseline. Its follow-ups retain the original status. Reopen the window to see later data. Pending lists cannot be submitted as completed comparisons.

Video evidence from regular Research searches includes a **24-hour outcome** link when the video ID and its exact capture timestamp match a stored snapshot. That link starts from the cited capture even when a more recent video record exists. Unavailable snapshot counts are shown as unavailable and cannot enter a rate. Older archive-only records keep their recorded counters and have no inferred outcome link.

### API contract

`GET /api/video-growth/` returns the public cohort, capture IDs, ISO timestamps, coverage, reason counts and all baseline videos. Choose a baseline with `?snapshot=<id>`. A returned evidence URL includes the expected follow-up ID or `none`. The same guard is available on the API. A different pair returns 400 and an unknown baseline returns 404. Without a baseline, the response contains a null snapshot and empty rows. A null event means unclassified. A measured event is 1 or 0.

For an authenticated client, send a single `growth` object to `POST /api/research/`. Copy `snapshot` and `followup` from the closed report, passing JSON `null` for a missing follow-up (the browser also accepts `none`). Optionally include `video` with a baseline video ID. Send no question or parent with this request. The server reads the observations again, validates the pair, saves a new private brief and returns 201. To ask a follow-up, use the existing question and parent_id request. Private HTML and research API responses disable caching.

### API request flow

1. Read the public report. Use the returned `closed` flag to determine whether the comparison is ready.
2. Submit the identifiers with the session cookie and CSRF token. The response includes a private brief ID, `growth` summary, source links, observations and role guidance.
3. Send the returned ID as `parent_id` with a follow-up question. The server resolves it inside the signed-in account.

The following browser example uses the CSRF field on the signed-in growth page. It creates a private brief only when you run it with a closed list.

```js
const selection = new URLSearchParams(location.search);
const report = await fetch("/api/video-growth/?" + selection).then(r => r.json());
if (report.closed && report.total) {
  const growth = {snapshot: report.snapshot, followup: report.followup};
  if (selection.has("video")) growth.video = selection.get("video");
  const response = await fetch("/api/research/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": document.querySelector("[name=csrfmiddlewaretoken]").value
    },
    body: JSON.stringify({growth})
  });
  console.log(response.status, await response.json());
}
```

A closed window may have no valid follow-up capture. Keep `followup` present with a null value in that case. Invalid IDs, open windows on save and changed pairs return 400. Unknown baselines and video IDs outside the selected list return 404. When a pair changes, inspect the baseline again before saving.

## Compare saved video evidence

A comparison keeps one original video observation as source 1, then searches public video metadata for up to three other videos. All video IDs in the selected parent brief are excluded before ranking. A new match means a different video, not necessarily a newer upload. The search uses the entered title or channel terms only. The saved brief never enters the shared index. The response is computed from stored evidence without sending the anchor to a model provider.

Use **Research → Saved briefs → Compare videos** on a brief with a structured video observation. Select the original citation (or use **Compare this video** on Sources), enter search terms, then choose views, likes, comments or engagement. Each successful submission creates a child brief. Original evidence remains unchanged.

For `POST /api/research/`, send the owned `parent_id` and a `compare` object containing the one-based `source` number, `query` (2–120 characters) and `metric` (`views`, `likes`, `comments` or `engagement`). Invalid choices return 400. An inaccessible parent returns 404. The response includes comparison rows, original links and a separate measured count for new results.

Findings shows the saved item first, followed by the matching videos and their observation dates. Use Sources for full citations, including the link to the original brief. Engagement compares likes plus comments per 100 views using unrounded ratios. Missing numerators and zero denominators leave the rate unavailable. Role suggestions require both a measured anchor and a measured match. If the search finds nothing, the saved observation remains accessible and the comparison offers a new search.

Sources and text downloads show whether each new result came from words, semantic similarity or both. Research steps identify a lexical fallback when the optional vector store or model fails. The saved video is never reranked. Similarity describes the metadata match only.
