[![TrendPulse AI Pro — YouTube India Trend Research](assets/trendpulse.jpg)](https://trendpulseaipro-production.up.railway.app/)

<p align="center">
  <a href="https://trendpulseaipro-production.up.railway.app/discover/"><img alt="Explore live data" src="https://img.shields.io/badge/Live_Demo-7042C1?style=flat-square&amp;logo=railway"></a>
  <a href="#run-the-application-locally"><img alt="Python 3.12 and 3.13" src="https://img.shields.io/badge/Python-3.12_%7C_3.13-3776AB?style=flat-square&amp;logo=python&amp;logoColor=white"></a>
  <a href="https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/blob/render-deploy/requirements.txt"><img alt="Django 6.1" src="https://img.shields.io/badge/Django-6.1-11664D?style=flat-square&amp;logo=django"></a>
  <a href="#how-the-data-flows"><img alt="YouTube Data API" src="https://img.shields.io/badge/YouTube_Data_API-C02035?style=flat-square&amp;logo=youtube"></a>
  <a href="https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/actions/workflows/youtube-refresh.yml"><img alt="Collection workflow status" src="https://img.shields.io/github/actions/workflow/status/shreyashkaushal42111-beep/TrendPulse_AI_Pro/youtube-refresh.yml?branch=main&amp;style=flat-square&amp;label=Collection"></a>
</p>

# TrendPulse AI Pro

**Which videos are driving a rising topic on YouTube India?** TrendPulse connects changes in title keywords to the videos behind them. Explore dated observations, compare engagement and build research briefs with links to the original videos.

**[Open the live app](https://trendpulseaipro-production.up.railway.app/)** · [Explore topics](https://trendpulseaipro-production.up.railway.app/discover/) · [Django source](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/tree/render-deploy) · [Local setup](#run-the-application-locally)

## Watch a topic investigation

[![Live walkthrough filtering for rising topics, opening the history of song and checking a related video's engagement](assets/trendpulse.gif)](https://trendpulseaipro-production.up.railway.app/discover/)

In the recording, **song** rose from 18 to 23 mentions between captures. To repeat the analysis, choose **Rising** in Explore, select a keyword, then open **Related videos** and **Snapshots**. Available topics change with each refresh.

> Counts describe titles in the captured YouTube India list. They do not measure search volume across YouTube. A single video snapshot establishes a baseline. Measuring growth requires a later observation.

## What you can explore

- **Topic history** tracks a keyword’s share of each captured list and shows the titles behind a change.
- **24-hour video growth** compares observed view counts across captures and flags videos without enough follow-up data.
- **Research briefs** combine topic history and related videos. Sign in to open Research, save briefs privately, ask follow-up questions, and download the evidence and source links.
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

Use Python 3.12 or 3.13. The deployable Django application lives on [`render-deploy`](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/tree/render-deploy). Clone that branch to get the settings, migrations, templates, and dependencies.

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

Open [localhost:8000](http://localhost:8000/). A new database starts with an empty archive. Follow the [application setup guide](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/blob/render-deploy/README.md#run-locally) for the Python version, YouTube API key, optional model setup, and release checks.

## Repository layout

| Branch | What it contains |
| --- | --- |
| [`main`](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/tree/main) | The [scheduled GitHub Actions refresh](.github/workflows/youtube-refresh.yml) for the hosted service. |
| [`render-deploy`](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/tree/render-deploy) | The Django application, tests, product requirements, and deployment configuration. |
| [`master`](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/tree/master) | Development history and its corresponding setup notes. |
