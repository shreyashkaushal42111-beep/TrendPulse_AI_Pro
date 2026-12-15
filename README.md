# TrendPulse AI Pro

TrendPulse is a Django research workspace for YouTube India trends. It turns dated captures of the trending list into topic histories, video engagement comparisons, and research briefs with links back to the source videos.

[Open the hosted app](https://trendpulseaipro-production.up.railway.app/) · [Browse the application source](../../tree/render-deploy) · [Local setup](../../blob/render-deploy/README.md#run-locally)

## What you can explore

- **Topic history** tracks a keyword’s share of each captured list and shows the titles behind a change.
- **24-hour video growth** compares observed view counts across captures and flags videos without enough follow-up data.
- **Research briefs** combine topic history and related videos. Signed-in users can save briefs privately, ask follow-up questions, and download the evidence and source links.
- **Forecast track record** compares six- and 24-hour estimates against carrying the latest observed value forward.

## How the data flows

```mermaid
flowchart LR
    Y[YouTube Data API] --> C[Scheduled collection]
    C --> S[Dated video and topic snapshots]
    S --> E[Explore and growth comparisons]
    S --> R[Research and source retrieval]
    R --> B[Private evidence-linked briefs]
```

The application uses Django and Python, with SQLite for local setup and PostgreSQL for hosting. The research pipeline can combine text matching and MiniLM embeddings.

## Run the application locally

The deployable Django application lives on [`render-deploy`](../../tree/render-deploy). Clone that branch to get the settings, migrations, templates, and dependencies.

```sh
git clone --branch render-deploy https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro.git
cd TrendPulse_AI_Pro
python -m venv .venv
```

Activate the virtual environment, then install the dependencies and run Django.

```sh
python -m pip install -r requirements.txt
python manage.py migrate --noinput
python manage.py runserver
```

Open [localhost:8000](http://localhost:8000/). A new database starts with an empty archive. Follow the [application setup guide](../../blob/render-deploy/README.md#run-locally) for the Python version, YouTube API key, optional model setup, and release checks.

## Repository layout

| Branch | What it contains |
| --- | --- |
| [`main`](../../tree/main) | The [scheduled GitHub Actions refresh](.github/workflows/youtube-refresh.yml) for the hosted service. |
| [`render-deploy`](../../tree/render-deploy) | The Django application, tests, product requirements, and deployment configuration. |
| [`master`](../../tree/master) | Development history and its corresponding setup notes. |
