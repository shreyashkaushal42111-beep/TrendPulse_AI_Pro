# TrendPulse AI Pro handoff

This project is a Django application for YouTube India trend research. Continue from the current source tree. Do not replace the existing application wholesale.

## Current state

- Six role-aware workspaces are supported: Creator, Marketer, Brand, Agency, Social media manager and Researcher.
- Explore has topic/video discovery, collection-share changes and semantic video themes.
- Topic and video pages have compact panel navigation, historical charts and forecast views.
- Research Studio has collection-pinned briefs, private saved-brief retrieval, plain-text downloads and linked follow-up questions over the previous brief's saved sources.
- Collection snapshots preserve observed video IDs, titles and engagement counts.
- Collection cycle, retry state, Windows task installer and Django admin monitoring are implemented.
- Topic forecast track record supports 6-hour and 24-hour walk-forward comparisons.
- Migrations through `api.0007_collectionrun_schedule` and `accounts.0003_researchbrief_parent` are present.

## Important files

- `PRODUCT_REQUIREMENTS.md` is the product roadmap and measurement contract.
- `README.md` contains local setup and operations.
- `dashboard/workspace.py` and `dashboard/templates/studio/` contain the main user flows.
- `ml/research.py`, `ml/followup.py`, `ml/topic_benchmark.py` contain AI research and forecast evaluation.
- `dashboard/management/commands/collection_cycle.py` and `collection_tick.py` contain collection operations.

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
