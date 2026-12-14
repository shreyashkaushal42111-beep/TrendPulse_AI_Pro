# TrendPulse AI

A Django workspace for researching YouTube India trends. Explore keyword histories, inspect video engagement, save topics and build private research briefs with traceable evidence.

The [product requirements](PRODUCT_REQUIREMENTS.md) map the six user roles, feature scope, evidence definitions and outstanding release work.

## Discovery and reporting changes in the development checkout

Apply the Django migrations before starting this version. Future successful refreshes capture the list of video IDs and titles together. The first list establishes a baseline. The second enables comparison. Pre-existing archive counts cannot reconstruct historical lists and are not backfilled.

- **Explore → Collection changes** shows how a keyword’s share of the captured list changed, plus source titles. Open Research from a comparison to bind the brief to that collection. The read-only API is `GET /api/collection-shifts/`; supply `?snapshot=<id>` for an earlier comparison.
- **Explore → Video themes** groups similar videos after `manage.py index_videos`. The command uses complete-linkage clustering on up to 2,000 recent normalized embeddings, with a cosine distance threshold of 0.32. Only groups of two or more are shown. Theme links identify a membership set in the current index.
- **Research** can combine keyword history with related videos, or retrieve evidence from the signed-in user’s most recent 250 saved briefs. Try “Find my saved briefs about trailer.” Private report text never enters the shared video index.
- **Saved briefs** support question search and plain-text download with observation dates and source links.
- **Research → Saved briefs → Follow up** lets the owner continue from a saved observation set. Ask which example had the most comments, follow with “and the lowest?”, or use “source 2” to focus the next answer. Each turn is saved separately and links back to its parent. Start another follow-up from any earlier answer to branch. New research from the Ask tab uses the current collection. API clients can supply an owned brief's integer `parent_id` with the question in `POST /api/research/`. Apply the accounts migration before using follow-ups.

## Run locally

Use Python 3.13. From the project directory in PowerShell:

```powershell
py -3.13 -m venv venv
.\venv\Scripts\python -m pip install -r requirements.txt
.\venv\Scripts\python manage.py migrate
.\venv\Scripts\python manage.py prepare_models
.\venv\Scripts\python manage.py index_videos
.\venv\Scripts\python manage.py runserver
```

Open http://127.0.0.1:8000/. Create an account for private briefs and watchlists. A fresh installation starts with an empty SQLite database. Set DB_NAME, DB_USER, DB_PASSWORD, DB_HOST and DB_PORT in a local .env to use PostgreSQL. For live ingestion, set YOUTUBE_API_KEY and run `python youtube_collector.py`. The dashboard refresh action is available to staff accounts. Run `manage.py index_videos` after collection to update semantic vectors. Exact-word retrieval works for new records immediately. Set SECRET_KEY, DEBUG=false and ALLOWED_HOSTS before deploying.

## Research workflow

```mermaid
flowchart LR
 A[Question and workspace role] --> B[LangGraph tool router]
 B --> C[Trend snapshots]
 B --> D[Video retrieval]
 C -->|Specific topic missing| D
 D --> E[Rank fusion of TF-IDF and MiniLM vectors]
 C --> F[Cited observations]
 E --> F
 F --> G[LangChain and local instruction model]
 G --> H[Private saved brief and suggested action]
```

MiniLM uses masked mean pooling and cosine search over a local SQLite vector index. Research considers up to 2,000 recent video records. Model files and indexes stay outside Git. The local SmolLM2 model ranks a bounded set of source-linked actions and helps select tools for ambiguous queries. Report numbers come from the database. A missing LLM leaves the cited observations available. To use a running Ollama service instead for action selection, set TRENDPULSE_OLLAMA_MODEL to its installed model name.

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

## Scheduled collection on Windows

After applying migrations and configuring the collector and local models, run the installer once from the deployment checkout. It registers a task for the signed-in Windows user. The computer must be awake and that user must be logged in for it to run.

```powershell
.\ops\install-collection-task.ps1 -PythonPath .\venv\Scripts\python.exe
```

The task calls `manage.py collection_tick` every ten minutes. Each six-hour UTC slot can produce one scheduled capture. The slots start at 05:30, 11:30, 17:30 and 23:30 India time. The first tick after startup processes the current slot. Missed collections stay missing. Each snapshot retains its actual capture time.

Failed stages become eligible for retry after 10, 30 and 60 minutes from their respective attempt starts. An empty upstream list counts as a failed collection. A completed capture can resume unfinished indexing or private digest generation even after its slot ends. To use another host scheduler, invoke the same command every ten minutes with one worker per database.

Open **Django admin → Collection runs** for missing-run warnings, error types, stages and retry times. After fixing a failure, use `manage.py collection_cycle --key SLOT_KEY --digests --require-data` to resume a captured slot or retry collection within its original slot. For an expired slot without a capture, leave the gap intact. To pause the Windows worker, use `Disable-ScheduledTask -TaskName 'TrendPulse YouTube collection'`.


## Verified local run

The December 10, 2026 verification used the existing PostgreSQL database. A live YouTube refresh returned 49 records (40 new, 9 updated). The resulting collection had 216 videos, 36 keywords and 76 historical observations. The local MiniLM index covered 216 videos. LangGraph, the embedding model and the local instruction model were exercised on stored video data.

Ten Django tests passed on a separate test database. Four exact-word retrieval fixtures placed the expected document first. On the synthetic increasing-count series, rolling ridge MAE was 0.26 mentions versus 1.00 for persistence across three validation points. Real keywords had at most three observations, below the nine required to evaluate a forecast.

Personal preferences are available at /api/me/preferences/ (GET, PATCH). Use /api/me/watchlist/ to list saved topics and PUT or DELETE /api/me/watchlist/<id>/ to change the list.
