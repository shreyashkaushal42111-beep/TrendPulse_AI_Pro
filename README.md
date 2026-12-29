[![TrendPulse AI Pro | YouTube India trend research and channel analytics](assets/trendpulse.jpg)](https://trendpulseaipro-production.up.railway.app/)

<p align="center">
  <a href="https://trendpulseaipro-production.up.railway.app/channels/compare/"><img alt="Launch the live comparison dashboard" src="https://img.shields.io/badge/Live_App-6D46C8?style=flat-square&amp;logo=railway&amp;logoColor=white"></a>
  <a href="https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/actions/workflows/youtube-refresh.yml"><img alt="YouTube collection workflow status" src="https://img.shields.io/github/actions/workflow/status/shreyashkaushal42111-beep/TrendPulse_AI_Pro/youtube-refresh.yml?branch=main&amp;style=flat-square&amp;label=Collection&amp;logo=githubactions&amp;logoColor=white"></a>
  <a href="#run-locally"><img alt="Python 3.12 or 3.13" src="https://img.shields.io/badge/Python-3.12_%7C_3.13-3776AB?style=flat-square&amp;logo=python&amp;logoColor=white"></a>
  <a href="requirements.txt"><img alt="Django 6.1" src="https://img.shields.io/badge/Django-6.1-11664D?style=flat-square&amp;logo=django&amp;logoColor=white"></a>
  <a href="#project-architecture"><img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-336791?style=flat-square&amp;logo=postgresql&amp;logoColor=white"></a>
  <a href="#data-and-methods"><img alt="YouTube Data API" src="https://img.shields.io/badge/YouTube_Data_API-C02035?style=flat-square&amp;logo=youtube&amp;logoColor=white"></a>
</p>

# TrendPulse AI Pro

**Which YouTube channel gets the most interaction per view?** Compare up to five channels, see when one popular video skews the average, and ask questions about the uploads behind each chart. You can also explore changing topics in YouTube India or analyze a private YouTube Studio export.

**[Compare channels](https://trendpulseaipro-production.up.railway.app/channels/compare/)** · [Explore India trends](https://trendpulseaipro-production.up.railway.app/) · [Analyze one channel](https://trendpulseaipro-production.up.railway.app/channels/) · [Download app ZIP](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/archive/refs/heads/main.zip) · [Run locally](#run-locally)

**Project presentation** · [Download PowerPoint (.pptx)](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/raw/refs/heads/main/assets/TrendPulse-AI-Pro.pptx) · [Download PDF](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/raw/refs/heads/main/assets/TrendPulse-AI-Pro.pdf)

The 11 slides cover the project goals, dashboard screenshots, system architecture and AI models.

**[Download the detailed project report (PDF, 14 pages)](https://github.com/shreyashkaushal42111-beep/TrendPulse_AI_Pro/raw/refs/heads/main/assets/TrendPulse-AI-Pro-Project-Report.pdf)**

The report compares two channels, explains the engagement metrics and keyword forecast, and includes the data behind the charts. It also covers deployment, testing and database recovery.

## Start here

The [home page](https://trendpulseaipro-production.up.railway.app/) opens with ranked videos and channel charts. Select a title, keyword or channel for a filtered report. **Full dashboard** includes date filters, AI chat, the complete video table and PDF or CSV downloads. **Back to trends** restores the short overview.

**Customize** saves your role, interests and default chart after sign-in. **For you** ranks suggestions using those choices, saved topics and channel feedback. Use the three-dot menu to prioritize a channel or hide it from recommendations. Reset these choices in Preferences. Feedback uses the displayed channel name and leaves public rankings unchanged.

**Country trends** preserve positions on [YouTube’s regional chart](https://developers.google.com/youtube/v3/docs/videos/list). Positions can skip numbers when a channel or format is filtered out. Public Shorts use tagged clips up to three minutes long from local trending channels in the last 14 days. Chart entries appear first, followed by unranked clips in publication order. Top channels are ordered by how many uploads they have in the list. Global stats opens a separate worldwide report.

**[My YouTube](https://trendpulseaipro-production.up.railway.app/channels/mine/)** lets you connect multiple YouTube channels to one TrendPulse account. Choose **Add channel**, then switch channels while keeping the same viewer country, period and format. Videos and Shorts have separate rankings based on reported views from that country. See [setup and privacy](YOUTUBE.md).

**Studio CSV** uses your channel’s [YouTube Studio export](https://support.google.com/youtube/answer/9717005?hl=en). Select a country, then choose **Rank by views**. In Studio Advanced mode, set the date range, filter Geography and content type, and export the Content table. Confirm those filters when the CSV omits them. A file with Country, Video ID, Video title, Content type and Views supports switching countries and formats without reloading. Use a single reporting period with no overlapping totals. The file stays in the tab. Missing or withheld counts are excluded. These rankings cover the exported uploads only.

Type a country name or code in the chart selector to narrow 250 countries and territories. The list supports partial names and aliases such as UK and UAE. A single-country chart keeps channels that publicly list that country. Channel search shows local matches first, followed by other matches. Your choice carries over to channel analysis and comparison. Chart availability varies by region.

Select the red play icon beside a video to open it on YouTube in a new tab. Select the chart bar to filter the report. For Studio CSVs, include a Content or Video ID column, or a YouTube URL. Rows without a valid ID keep their analytics but have no watch link.

**[Browse by country](https://trendpulseaipro-production.up.railway.app/channels/#countries)** to find channels represented on a country's YouTube chart. You can pick each side of a comparison from a different country. A channel's listed country is a separate, optional profile field. Name search includes channels without a listed country.

The [International dashboard](https://trendpulseaipro-production.up.railway.app/?market=international#trends) combines up to 50 videos each from the US, UK, Brazil, Japan and South Korea. Each video counts once. The page identifies the available charts. Counts cover the video's global audience. Current charts are cached for 30 minutes with a fallback of up to three hours. Historical keyword analysis continues to use the India archive.

**[Shorts planner](https://trendpulseaipro-production.up.railway.app/shorts/)** saves titles, channels, stages, links, target dates and notes to your signed-in account. Sign in on any device to see your plans. Open tabs refresh when you return, or select **Refresh**. If two devices edit the same Short, the second can save a separate copy.

Guest plans stay in their original browser. Sign in there and choose **Review and move** to select your existing plans. The browser removes only the selected entries confirmed in your account. CSV export is available in either mode. Use **Analyze Studio CSV** to filter a Studio export by its Shorts content type. Publishing and scheduling happen in YouTube Studio.

| What do you want to do? | Where to start |
| --- | --- |
| Find popular topics in India | Open [Overview](https://trendpulseaipro-production.up.railway.app/) and choose **Full dashboard** to filter by keyword or date. |
| Understand one channel | Open [Channels](https://trendpulseaipro-production.up.railway.app/channels/) and type part of a name. Check the profile photo, handle and public counts, then select a channel. You can also paste a channel link or open a Studio CSV. |
| Compare channels | Use [Compare](https://trendpulseaipro-production.up.railway.app/channels/compare/) to select two channels by name. Add up to five channels or paste multiple @handles separated by commas. |

**Focus mode** hides setup controls while you explore a chart or share your screen. Choose **Reset** to clear filters or **Exit** to return to your workspace.

**Save channel** adds a shortcut to Channels and Compare under the same source tab. This browser stores up to 20 channel references. Select the × beside a shortcut to remove it. Public channels use their YouTube IDs, while India archive entries use the recorded channel name. Opening a shortcut requests the latest available data. The shortcuts never store CSVs, earnings, chats or report rows.

**[Video history](https://trendpulseaipro-production.up.railway.app/analytics/)** lets you search the India archive by video title or channel. Choose a timestamped result to open its timeline. Counts are cumulative at each observation.

Select a bar or weekday to update the charts and insights. Open **Ask AI** to explore the selection. **Save group** stores public or archived channel references on this device so you can reopen a comparison with fresh data.

## Dashboard screenshots

[![Side-by-side channel metrics and interactive upload charts](assets/screenshots/comparison.jpg)](assets/screenshots/comparison.jpg)

| [Trend overview](assets/screenshots/overview.jpg) | [Channel analytics](assets/screenshots/channel.jpg) |
| :---: | :---: |
| [![YouTube India dashboard with linked KPIs, publish dates, channels, keywords and insights](assets/screenshots/overview.jpg)](assets/screenshots/overview.jpg) | [![Interactive single-channel report with views, upload dates, view ranges, weekday breakdown and insights](assets/screenshots/channel.jpg)](assets/screenshots/channel.jpg) |
| **[AI comparison insights](assets/screenshots/insights.jpg)** | **[Chat with the filtered data](assets/screenshots/chat.jpg)** |
| [![Insights calculated from public uploads](assets/screenshots/insights.jpg)](assets/screenshots/insights.jpg) | [![Answers and charts for the selected channels](assets/screenshots/chat.jpg)](assets/screenshots/chat.jpg) |

## Features

| Workflow | What you can do |
| --- | --- |
| [Trend discovery](https://trendpulseaipro-production.up.railway.app/discover/) | Track recurring title words, inspect dated captures and find related videos. |
| [Channel analytics](https://trendpulseaipro-production.up.railway.app/channels/) | Explore up to 20 recent public uploads, archived videos or a Studio CSV. Select a bar, weekday, view range or historical point to filter the report. Lifetime channel figures stay separate from the selected upload totals. |
| [Earnings and Shorts](https://trendpulseaipro-production.up.railway.app/channels/#earnings) | Enter your own views and RPM or open a Studio CSV. Adjust the RPM range, filter to Shorts and export low and high estimates by upload. |
| [Interactive comparison](https://trendpulseaipro-production.up.railway.app/channels/compare/) | Compare two to five channels. Select a bar or line for one channel, a point for one upload, or a weekday across channels. Use the letter buttons to include several channels. |
| Automatic insights | See leaders, gaps, ties and missing measurements. Compare average and median views, then check standout videos against uploads with similar reach. |
| Dashboard assistant | Ask questions in English, Hindi or Hinglish and receive English answers with charts. Follow up with “And likes?” or “Show their comments”. Changing the selection starts a fresh conversation. |
| Reports and research | Download a one-page overview PDF, a two-page channel comparison or the filtered CSV. Sign in to save private research briefs with source links and follow-up questions. |

<details>
<summary><strong>Analyze your own Studio CSV</strong></summary>

Open [Channels](https://trendpulseaipro-production.up.railway.app/channels/) and choose **Studio CSV**. Select **Open Studio CSV** and load a video table or daily totals file. Include **Views** and either **Video title** or **Date**.

For comparisons, choose **Studio CSVs** and open one distinctly named video table per channel. Each file needs `Video title` and `Views`. Add `Video publish time` for weekday filters and `Likes` and `Comments` for interaction rates. The limit is 8 MB and 20,000 rows per file.

Studio files and dashboard chat questions stay in the browser. Check the file names and video titles included in a report before sharing it.

#### Earnings and Shorts

Use a video table for per-upload totals. Select **Lifetime** in Studio before exporting if you want the full period available there. A shorter export stays limited to its reporting period. Filtering by upload date changes which videos are included.

| Optional Studio field | How TrendPulse uses it |
| --- | --- |
| `Content type` | Separates Shorts, videos and live streams. If a file contains a single format, use **Rows without a format** to label unclassified rows. |
| `Engaged views` | Supplies the Shorts RPM calculation and a separate chart metric. Ordinary Shorts views stay visible. |
| `Estimated revenue (INR)` | Uses the Studio amount first, including zero. Each file must use one currency. Comparison amounts remain in the original units. |
| `RPM (INR)` | Fills gaps using the row’s RPM or the rate you enter. Regular videos use views × RPM ÷ 1,000. Shorts use engaged views × RPM ÷ 1,000. See [YouTube’s RPM definition](https://support.google.com/youtube/answer/9314357?hl=en). |

Without a CSV, open **Earnings calculator**. Enter one row per upload or a separate total for each format. Combining the two would count views twice. Select **View breakdown**, click a format card, or ask **How much did Shorts earn?** in chat. Unavailable amounts stay blank and the dashboard shows how many rows contributed. **Export CSV** saves the low and high amounts, base estimate, applied rates and sources. Private data stays in the browser until you export it.

**RPM variation** sets an illustrative low and high rate. With 10,000 video views, a hypothetical ₹40 RPM and ±25% variation, the calculator uses ₹30 to ₹50 per thousand views, giving ₹300 to ₹500. The default ±25% is an adjustable scenario. It carries no probability or guarantee. Studio revenue stays fixed at both ends. Totals sum each end across the covered rows. Chart bars and rankings use the base rates.

Public and archived channel data cannot establish earnings. The **#Shorts in title** search only matches the literal hashtag. It can miss untagged Shorts and include regular videos. Use Studio for a format breakdown. See [YouTube API developer policies](https://developers.google.com/youtube/terms/developer-policies-guide).

</details>

## Project architecture

A scheduled GitHub Actions workflow triggers a YouTube India refresh every six hours. Studio files go directly to the browser’s analysis code.

**Channel search** starts after two characters and a short pause. Press Enter to search for a shorter name. On Channels and Compare, each visible result loads up to three recent public video thumbnails and titles. Select any thumbnail to choose its channel, or use the arrow keys and Enter. Similar names remain separate because the dashboard opens the selected channel ID. Recorded India archive suggestions are labelled separately and grouped by recorded name.

Previews load separately from search and are cached for up to 15 minutes. TrendPulse checks the ten most recent upload entries per channel, skips upcoming and non-public videos, and shows the newest three with available thumbnails. You can still choose a channel if previews are unavailable.

When a name matches the India archive, select the name above the results to check the public channel IDs behind its latest 50 recorded uploads. Choose the recorded count to open the archive sample itself. Private or deleted uploads may be unavailable.

Public name queries go to YouTube via the Django server. Search results are cached for up to an hour, and direct profile lookups for 15 minutes. If YouTube limits name searches, try a channel link, ID or exact @handle. The India archive and Studio CSV tools work independently.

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

Use Python 3.12 or 3.13. The default `main` branch includes the Django application, migrations, dashboards, tests and deployment configuration.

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

Open [the local dashboard](http://127.0.0.1:8000/). A fresh installation defaults to SQLite and starts with an empty archive. You can analyze a private Studio CSV immediately. To enable public channel lookup and populate the archive, set `YOUTUBE_API_KEY` in the local environment and run `python youtube_collector.py`.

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
