# TrendPulse AI Pro handoff

This project is a Django application for YouTube India trend research. Continue from the current source tree. Do not replace the existing application wholesale.

## Current state

- Six role-aware workspaces are supported: Creator, Marketer, Brand, Agency, Social media manager and Researcher.
- Explore has topic/video discovery, collection-share changes and semantic video themes.
- Topic and video pages have compact panel navigation, historical charts and forecast views.
- Research Studio has collection-pinned briefs, private saved-brief retrieval, plain-text downloads and linked follow-up questions over the previous brief's saved sources.
- Research Studio → Compare videos anchors a saved citation and retrieves up to three other public videos. Ordinary follow-ups still read frozen sources. Comparison logic lives in `ml/comparison.py` and `dashboard/compare_brief.py`. SQLite regression checks cover comparison creation and account isolation.
- Collection snapshots preserve observed video IDs, titles and engagement counts.
- Collection cycle, retry state, Windows task installer and Django admin monitoring are implemented.
- Explore → 24-hour growth exposes measured outcomes and missing-data reasons. Users can save a private cohort or video brief and ask follow-ups. No new migration is needed. SQLite smoke checks covered report and private brief creation.
- Topic forecast track record supports 6-hour and 24-hour walk-forward comparisons.
- Migrations through `api.0007_collectionrun_schedule` and `accounts.0004_align_researchbrief_parent` are present.

## Important files

- `PRODUCT_REQUIREMENTS.md` is the product roadmap and measurement contract.
- `README.md` contains local setup and operations.
- `dashboard/workspace.py` and `dashboard/templates/studio/` contain the main user flows.
- `ml/cohorts.py`, `ml/outcomes.py`, `ml/growth_research.py` and `dashboard/growth.py` share the growth rule, report and private research flow. The web report waits for closed windows. CSV exports can contain preliminary matches.
- `ml/research.py`, `ml/followup.py`, `ml/topic_benchmark.py` contain AI research and forecast evaluation.
- `dashboard/management/commands/collection_cycle.py` and `collection_tick.py` contain collection operations.

## P0 release status

Django check, migration drift checks, static collection and 16 tests passed on SQLite with CPU Torch. Target PostgreSQL, live YouTube, model weights and deployment-domain HSTS policy remain environment checks. Follow README for setup.

## Next work

Read the roadmap first. Choose the highest-value remaining feature and implement it in the existing architecture. Preserve private-user scoping, dated evidence and the compact choose-first interface. Do not fabricate metrics or claim calibrated viral probability without measured labels. Run tests only when the owner asks for testing.

## Local setup

```powershell
py -3.13 -m venv venv
.\venv\Scripts\python -m pip install -r requirements.txt
.\venv\Scripts\python manage.py migrate
.\venv\Scripts\python manage.py runserver
```

The current handoff excludes local secrets, the local database and model weights. Configure those separately in the new environment.
