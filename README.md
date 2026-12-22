[![TrendPulse AI Pro | YouTube India trend research and channel analytics](assets/trendpulse.jpg)](https://trendpulseaipro-production.up.railway.app/)

<p align="center">
  <a href="https://trendpulseaipro-production.up.railway.app/channels/compare/"><img alt="Launch the live comparison dashboard" src="https://img.shields.io/badge/Live_Demo-6D46C8?style=flat-square&amp;logo=railway&amp;logoColor=white"></a>
  <a href="https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/actions/workflows/youtube-refresh.yml"><img alt="YouTube collection workflow status" src="https://img.shields.io/github/actions/workflow/status/shreyashkaushal42111-beep/TrendPulse_AI_Pro/youtube-refresh.yml?branch=main&amp;style=flat-square&amp;label=Collection&amp;logo=githubactions&amp;logoColor=white"></a>
  <a href="#run-locally"><img alt="Python 3.12 or 3.13" src="https://img.shields.io/badge/Python-3.12_%7C_3.13-3776AB?style=flat-square&amp;logo=python&amp;logoColor=white"></a>
  <a href="requirements.txt"><img alt="Django 6.1" src="https://img.shields.io/badge/Django-6.1-11664D?style=flat-square&amp;logo=django&amp;logoColor=white"></a>
  <a href="#project-architecture"><img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-336791?style=flat-square&amp;logo=postgresql&amp;logoColor=white"></a>
  <a href="#data-and-methods"><img alt="YouTube Data API" src="https://img.shields.io/badge/YouTube_Data_API-C02035?style=flat-square&amp;logo=youtube&amp;logoColor=white"></a>
</p>

# TrendPulse AI Pro

**Which YouTube channel gets the most interaction per view?** Compare up to five channels, see when one popular video skews the average, and ask questions about the uploads behind each chart. You can also explore changing topics in YouTube India or analyze a private YouTube Studio export.

**[Open the live demo](https://trendpulseaipro-production.up.railway.app/channels/compare/)** · [Explore India trends](https://trendpulseaipro-production.up.railway.app/) · [Analyze one channel](https://trendpulseaipro-production.up.railway.app/channels/) · [Download app ZIP](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/archive/refs/heads/main.zip) · [Run locally](#run-locally)

## Watch the demo

The walkthrough starts with **60 public uploads** from three channels. Selecting **Monday** narrows the comparison to **12 uploads**. The charts, AI insights, chat and downloadable report all use that selection.

[![TrendPulse walkthrough showing public channel lookup, interaction rates, a Monday chart filter, a chat answer with two graphs and the two-page PDF](assets/compare-demo.gif)](https://trendpulseaipro-production.up.railway.app/channels/compare/)

**Android Developers** had the highest average interaction rate, **2.98%** across seven Monday uploads. **Google for Developers** led on comments, averaging **87.5** across just two Monday uploads. The sample is too small to draw a conclusion about the best day to publish.

[View the example PDF](assets/monday-comparison.pdf) · [Open the GIF](assets/compare-demo.gif) · [View dashboard screenshots](#dashboard-screenshots)

### Try the app without an account

[Open the interactive demo](https://trendpulseaipro-production.up.railway.app/channels/compare/?demo=1) to compare three fictional channels. Select **Charts** to filter by video, or **Ask AI** and try “Which channel has the highest average views?” Download a PDF of the current selection.

On [Overview](https://trendpulseaipro-production.up.railway.app/), select a channel bar, then choose **Likes** to see which uploads earned the most likes. Use **Ask AI** to explore the filtered videos, or download a PDF with the charts and findings. Choose **Undo** to remove the last filter.

The report covers up to 300 recently collected videos. Publication dates group recorded totals by the day a video was published. **Keyword trends** shows the share of titles on each India list. Pick a point to see the matching videos still in the report.

Open the [interactive single-channel demo](https://trendpulseaipro-production.up.railway.app/channels/?demo=1). Under **Publish weekday**, select **Mon**. The two Monday uploads total **24,300 views**. Select **12,300+** in the ring to isolate the Mumbai itinerary. Choose **Undo** to bring both uploads back, then ask **“Compare views and likes”**. The chart, metric cards, insights, chat and exports share the selection.

Use **Save group** to revisit up to eight public or archived comparisons on the same browser. Reopening a group loads the latest available data. Only channel names and references are saved. CSV files, chat messages and filters stay out of saved groups.

See the [database recovery guide](BACKUPS.md) for the backup schedule, automatic restore checks and recovery procedures.

### Try the same comparison

1. Open [Compare](https://trendpulseaipro-production.up.railway.app/channels/compare/), paste `@GoogleDevelopers, @AndroidDevelopers, @Google` and select **Compare**.
2. Choose **Interaction rate** under **Recent uploads**. Select **Mon** in **Uploads by weekday** to compare Monday releases.
3. Open **Ask AI** and ask “Compare interaction rates and comments”. Select a bar in the answer to inspect the underlying data.
4. Choose **Download PDF** to save the current selection. **Clear selection** removes chart filters and keeps the date, title and upload limits.

The comparison walkthrough and screenshots use public data captured on December 20, 2026. Live values change as channels publish and viewers respond.

## Dashboard screenshots

[![Three channel averages next to per-upload interaction rates and a weekday heatmap for 60 videos](assets/screenshots/comparison.jpg)](assets/screenshots/comparison.jpg)

| [Trend overview](assets/screenshots/overview.jpg) | [Channel analytics](assets/screenshots/channel.jpg) |
| :---: | :---: |
| [![YouTube India dashboard with linked KPIs, publish dates, channels, keywords and insights](assets/screenshots/overview.jpg)](assets/screenshots/overview.jpg) | [![Interactive single-channel report with views, upload dates, view ranges, weekday breakdown and insights](assets/screenshots/channel.jpg)](assets/screenshots/channel.jpg) |
| **[AI comparison insights](assets/screenshots/insights.jpg)** | **[Chat with the filtered data](assets/screenshots/chat.jpg)** |
| [![Metric leaders and a warning that one video accounts for most of a channel's views](assets/screenshots/insights.jpg)](assets/screenshots/insights.jpg) | [![Monday chat answer comparing average interaction rates and comments with sample counts](assets/screenshots/chat.jpg)](assets/screenshots/chat.jpg) |

## Features

| Workflow | What you can do |
| --- | --- |
| [Trend discovery](https://trendpulseaipro-production.up.railway.app/discover/) | Track recurring title words, inspect dated captures and find related videos. |
| [Channel analytics](https://trendpulseaipro-production.up.railway.app/channels/) | Explore up to 20 recent public uploads, archived videos or a Studio CSV. Select a bar, weekday, view range or historical point to filter the report. Lifetime channel figures stay separate from the selected upload totals. |
| [Interactive comparison](https://trendpulseaipro-production.up.railway.app/channels/compare/) | Compare two to five channels. Select a bar or line for one channel, a point for one upload, or a weekday across channels. Use the letter buttons to include several channels. |
| Automatic insights | See leaders, gaps, ties and missing measurements. Compare average and median views, then check standout videos against uploads with similar reach. |
| Dashboard assistant | Ask questions in English, Hindi or Hinglish and receive English answers with charts. Follow up with “And likes?” or “Show their comments”. Changing the selection starts a fresh conversation. |
| Reports and research | Download a one-page overview PDF, a two-page channel comparison or the filtered CSV. Sign in to save private research briefs with source links and follow-up questions. |

<details>
<summary><strong>Analyze your own Studio CSV</strong></summary>

Open [Channels](https://trendpulseaipro-production.up.railway.app/channels/) and choose **Open Studio CSV**. Try the [fictional sample CSV](https://raw.githubusercontent.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/main/dashboard/static/studio/example-channel.csv) and ask “Compare Jaipur vs Mumbai by views”. The two Jaipur videos total 26,000 views and the two Mumbai videos total 23,800.

For comparisons, choose **Studio CSVs** and open one distinctly named video table per channel. Each file needs `Video title` and `Views`. Add `Video publish time` for weekday filters and `Likes` and `Comments` for interaction rates. The limit is 8 MB and 20,000 rows per file.

Studio files and dashboard chat questions stay in the browser. Check the file names and video titles included in a report before sharing it.

</details>

<details>
<summary><strong>Watch a topic investigation</strong></summary>

[![Explore a rising keyword, inspect its capture history and open a related video](assets/trendpulse.gif)](https://trendpulseaipro-production.up.railway.app/discover/)

Choose **Rising** in Explore, select a keyword, then inspect **Related videos** and **Snapshots**. In this earlier recording, the word “song” rose from 18 to 23 mentions between captures.

</details>

## Project architecture

A scheduled GitHub Actions workflow triggers a YouTube India refresh every six hours. Public handle lookups run on demand. Studio files go directly to the browser’s analysis code.

```mermaid
flowchart TD
    W[GitHub Actions] --> C[Scheduled collection]
    Y[YouTube Data API] --> C
    C --> S[(PostgreSQL snapshots)]
    S --> D[Django on Railway]
    Y --> L[Public channel lookup]
    L --> D
    D --> O[YouTube dashboards]
    D --> R[Research and forecasting]
    R --> B[Private briefs with sources]
    O --> X[Browser filters and chart selections]
    F[Local Studio CSV] --> X
    X --> K[KPIs and insights]
    X --> A[Dashboard chat and charts]
    X --> P[PDF and CSV exports]
    classDef source fill:#282348,stroke:#a58aff,color:#ffffff
    classDef app fill:#183f40,stroke:#56ccb5,color:#ffffff
    classDef result fill:#ecf4ff,stroke:#7396be,color:#193252
    class W,Y,F source
    class D,X app
    class B,K,A,P result
```

| Component | Implementation |
| --- | --- |
| Data collection | [Refresh workflow](.github/workflows/youtube-refresh.yml) · [Scheduled endpoint](dashboard/scheduled_refresh.py) · [Collector](youtube_collector.py) |
| Django and storage | [URL routes](dashboard/urls.py) · [Channel lookup](dashboard/channel_lookup.py) · [Data models](api/models.py) |
| Browser analytics | [Cross-filtering](dashboard/static/studio/channel-data.js) · [Insights](dashboard/static/studio/channel-insights.js) · [Chat analysis](dashboard/static/studio/ask-analysis.js) · [PDF generation](dashboard/static/studio/channel-report.js) |
| Research and ML | [Forecasts](ml/forecast.py) · [Research](ml/research.py) · [Retrieval](ml/vectors.py) |

## Data and methods

- **Public coverage.** A lookup returns channel totals and up to 20 recent public uploads. Video filters leave channel-wide counts unchanged. Upload charts follow publication order. Measuring growth requires repeated observations of the same video.
- **Interaction rate.** For each upload, the dashboard calculates `100 × (likes + comments) / views`. Comparison cards average the individual rates. Videos with zero views or missing likes or comments are excluded from that calculation.
- **Insights.** Where the sample permits, the app compares a video's interaction rate with the median of three to five uploads from the same channel with similar view counts.
- **Keyword momentum.** The chart tracks the share of captured YouTube India titles containing a term. The next-collection estimate compares ridge regression with carrying forward the previous share. These counts describe the captured list and cannot establish platform-wide search volume.

## Run locally

Use Python 3.12 or 3.13. The default `main` branch includes the Django application, migrations, dashboards, tests, sample data and deployment configuration.

**Download ZIP** from GitHub’s **Code** menu or [download the complete project](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/archive/refs/heads/main.zip). Extract it and open a terminal in `TrendPulse_AI_Pro-main`.

**Clone with Git** to get the same project and its history.

```sh
git clone https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro.git
cd TrendPulse_AI_Pro
```

From the application folder, create a virtual environment.

```sh
python -m venv .venv
```

Activate the environment with `source .venv/bin/activate` on macOS or Linux, or `.\.venv\Scripts\Activate.ps1` in Windows PowerShell.

```sh
python -m pip install -r requirements.txt
python manage.py migrate --noinput
python manage.py runserver
```

Open [the local dashboard](http://127.0.0.1:8000/). A fresh installation defaults to SQLite and starts with an empty archive. You can try the sample CSV immediately. To enable public channel lookup and populate the archive, set `YOUTUBE_API_KEY` in the local environment and run `python youtube_collector.py`.

Every push to `main` starts [Deploy to Railway](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/actions/workflows/railway-deploy.yml). GitHub tests the dashboard, Django, PostgreSQL migrations and recovery logic. It also checks the production build through Gunicorn. Only the latest commit that passes both jobs can ship.

[Railway health and recovery](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/actions/workflows/railway-recovery.yml) checks deployment results and monitors the live pages, scripts and API. On a failed deployment or three consecutive failed live checks, it requests a rebuild of the last verified code. See the [recovery guide](APPLICATION.md#automatic-recovery) for timing and limits. The [YouTube refresh](.github/workflows/youtube-refresh.yml) runs separately.

<details>
<summary><strong>Run the dashboard tests</strong></summary>

From the project root, run the Django and dashboard suites with Python and Node.js 24.

```sh
python manage.py makemigrations --check --dry-run
python manage.py test --noinput
python -m unittest discover -s ops -p "test_*.py"
node --test "dashboard/*.test.cjs"
```

</details>
