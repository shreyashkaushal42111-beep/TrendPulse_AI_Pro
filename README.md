[![TrendPulse AI Pro — YouTube India Trend Research](assets/trendpulse.jpg)](https://trendpulseaipro-production.up.railway.app/)

<p align="center">
  <a href="https://trendpulseaipro-production.up.railway.app/discover/"><img alt="Explore live data" src="https://img.shields.io/badge/Live_Demo-7042C1?style=flat-square&amp;logo=railway"></a>
  <a href="#run-the-application-locally"><img alt="Python 3.12 and 3.13" src="https://img.shields.io/badge/Python-3.12_%7C_3.13-3776AB?style=flat-square&amp;logo=python&amp;logoColor=white"></a>
  <a href="https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/blob/render-deploy/requirements.txt"><img alt="Django 6.1" src="https://img.shields.io/badge/Django-6.1-11664D?style=flat-square&amp;logo=django"></a>
  <a href="#how-the-data-flows"><img alt="YouTube Data API" src="https://img.shields.io/badge/YouTube_Data_API-C02035?style=flat-square&amp;logo=youtube"></a>
  <a href="https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/actions/workflows/youtube-refresh.yml"><img alt="Collection workflow status" src="https://img.shields.io/github/actions/workflow/status/shreyashkaushal42111-beep/TrendPulse_AI_Pro/youtube-refresh.yml?branch=main&amp;style=flat-square&amp;label=Collection"></a>
</p>

# TrendPulse AI Pro

**Which videos are people watching and discussing?** Use TrendPulse to find a video to watch, compare the response to a campaign, explore YouTube India trends or plan a new upload. Every dashboard starts with public data. No sign-in or channel ownership is required to ask questions.

**[Channel analytics](https://trendpulseaipro-production.up.railway.app/channels/)** · [Trend overview](https://trendpulseaipro-production.up.railway.app/) · [Django source](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/tree/render-deploy) · [Local setup](#run-the-application-locally)

## Compare YouTube channels

**[Open Compare](https://trendpulseaipro-production.up.railway.app/channels/compare/)** and enter two to five handles, such as `@GoogleDevelopers, @AndroidDevelopers, @Google`. You can also explore the India archive or open separate Studio video-table CSVs. Each source keeps its own selection.

- Compare reported channel totals alongside average views, likes, comments and interaction rates on recent uploads.
- **AI comparison insights** show who leads on each metric, the gap to the next channel, ties and missing data. See when one upload accounts for most of a channel’s views or a different channel leads on median views. Select an insight card to explore its chart.
- **Download PDF** saves two pages with your filters, channel samples, insights, bar charts, per-channel trends and top videos. The report is built in your browser, including when you use private Studio files.
- **Filter from any chart.** Select a bar or line for a channel, a point for one video, or a weekday to compare uploads across channels. Use the letter buttons to include several channels. KPIs, other charts, AI insights, chat and the PDF follow your selection.
- Choose **Clear selection** to keep the title search, date range and latest 5, 10 or 20 uploads per channel. **Reset filters** restores the starting view. The lines follow upload order and do not measure growth over time.
- Ask “Compare average views for A vs B in the last 7 days” and follow with “And likes?”. You can also ask for the top videos from each channel or refer to a channel by @handle.

## Ask TrendPulse

Select **Ask AI** on Overview, Channels or Compare. Type a question in English, Hindi or Hinglish. Replies are in English. The channel names, sample sizes and filters tell you which data the assistant can use.

| Goal | Start with | Follow up |
| --- | --- | --- |
| Find something to watch | “Show the top 3 videos by views” | “Show similar videos” |
| Compare audience response | “Most viewed videos with over 500 likes” | “Compare their comments” |
| Research trends | “Which words recur in titles?” | “Which topics average the most views?” |
| Plan content | “Which videos have the best interaction rate?” | “What should I test next?” |

Select a bar in an answer to focus the dashboard on one result. Use the points on a line chart to read exact values. Changing the channel, filters or selected video clears the conversation. Questions and uploaded files stay in the browser.

## Try channel analytics

| Start with | What to do |
| --- | --- |
| A public channel | Enter its YouTube `@handle` or channel link. Select a bar to inspect an upload’s views, likes and comments alongside channel totals. Lookup covers up to 20 recent public uploads. |
| An archived channel | Pick a channel from the YouTube India sample. Switch the metric cards, compare uploads and inspect dated observations. |
| Your own videos | Open a YouTube Studio CSV or [download a fictional sample](https://raw.githubusercontent.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/render-deploy/dashboard/static/studio/example-channel.csv). The file stays in the browser. |

For a reproducible example, open the sample and ask “Compare Jaipur vs Mumbai by views”. The two Jaipur videos have **26,000 views** in total and the two Mumbai videos have **23,800**. Switch to **Interaction rate** for a different comparison. Use **Print / PDF** to save the dashboard or export the selected rows. Read the [data and model notes](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/blob/render-deploy/README.md#channel-analytics) for coverage and limitations.

## Watch a topic investigation

[![Live walkthrough filtering for rising topics, opening the history of song and checking a related video's engagement](assets/trendpulse.gif)](https://trendpulseaipro-production.up.railway.app/discover/)

In the recording, **song** rose from 18 to 23 mentions between captures. To repeat the analysis, choose **Rising** in Explore, select a keyword, then open **Related videos** and **Snapshots**. Available topics change with each refresh.

> Counts describe titles in the captured YouTube India list. They do not measure search volume across YouTube. A single video snapshot establishes a baseline. Measuring growth requires a later observation.

## What you can explore

- **Keyword momentum** charts a keyword’s share of up to 24 captured lists. The next-list estimate compares ridge regression with repeating the last share on three rolling checks.
- **Pattern finder** highlights unusual engagement counts and recommends related titles using TF-IDF cosine similarity.
- **24-hour video growth** compares observed view counts across captures and flags videos without enough follow-up data.
- **Research briefs** combine topic history and related videos. Sign in to open Research, save briefs privately, ask follow-up questions, and download the evidence and source links.
- **Forecast track record** compares six- and 24-hour estimates against carrying the latest observed value forward.

## How the data flows

```mermaid
flowchart LR
    Y[YouTube Data API] --> C[Scheduled collection]
    Y --> U[Public channel lookup]
    U --> D[Channel charts]
    U --> M[Channel comparison]
    M --> A
    F[Local Studio CSV] --> D
    C --> S[Dated video and topic snapshots]
    S --> D
    S --> O[Trend overview]
    O --> A[Ask TrendPulse in the browser]
    D --> A
    A --> G[Answers and interactive graphs]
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
