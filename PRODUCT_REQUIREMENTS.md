# TrendPulse AI product requirements

## Product outcome

A user should be able to choose a question, inspect the underlying observations and decide what to do next in a single workspace. The first supported source is YouTube’s most-popular video collection for India. The unit of analysis, collection time and evidence source should be visible wherever a number affects a decision.

## Users and decisions

| User | Decision the product should support | Evidence or output |
| --- | --- | --- |
| Creator | Which topic and opening should I try for my next video? | Related videos, topic movement and a creative experiment. |
| Marketer | Which channel or creative should enter a campaign pilot? | Recorded reach and interaction rates, a proposed KPI and a measurement plan. |
| Brand | Does this topic fit our voice and guidelines? | Video text tone, original examples and a review action. Audience perception needs separate audience evidence. |
| Agency | What can I credibly present to a client? | Dated figures, source links, assumptions and an exportable brief. |
| Social media manager | What should I schedule and how should I handle responses? | Discussion signals, content ideas and a moderation or follow-up action. |
| Researcher | Is a change real, reproducible and comparable? | Collection sizes, dated observations, stable citations and sample limitations. |

## Requirements and implementation position

“Workspace implementation” below describes code prepared in the current development checkout. Integration checks, migrations and promotion to the running installation are separate release steps.

| Area | Existing foundation | Workspace implementation or remaining gap |
| --- | --- | --- |
| Navigation | Compact responsive home with search, four destinations and role-specific focus. Topic and video pages have separate history and forecast views. | Explore offers collection changes, semantic themes and [observed video outcomes](#observed-video-outcomes). History views offer 7-day, 30-day and full-history ranges, keyboard point inspection and a paginated table. |
| Accounts and privacy | Registration, login, logout, role, interests, watchlist, comparison and private briefs. | Private brief retrieval and text downloads are included in this implementation. Password recovery and deployment-specific mail configuration are open. |
| Acquisition | Refresh fetches India’s most-popular videos and persists video metrics, sentiment and historical keyword counts. | Capture the complete set of observed video IDs and titles in each successful collection. Empty responses do not create comparison records. |
| Discovery | Keyword search, lifecycle filters, video/channel search and metric sorting. | Add normalized collection changes with source videos. Add groups derived from semantic embeddings, descriptive terms and a representative video. |
| Trend intelligence | Historical counts, growth heuristics, momentum functions and a next-snapshot forecaster exist. | Separate growing archive counts from a keyword’s share in a specific YouTube list. Lifecycle forecasting needs future outcomes and an explicit time horizon. |
| Sentiment | VADER/TextBlob scores are derived from video titles and descriptions. | Keep the unit explicit. A separately scoped comment collector, language coverage analysis and evaluation would be needed for audience sentiment. |
| ML forecasting | PyTorch ridge regression competes with persistence on recent held-out keyword or engagement counts. Sparse histories are gated. | Topic pages and a multi-topic export now compare a separate keyword-share ridge model with last-share persistence at 6 and 24 hours. Results include dated outcomes, follow-up coverage and errors by cadence. Running the benchmark on accumulated data and calibrating any viral probability remain pending. |
| AI research | LangGraph routes questions to data tools. MiniLM and lexical retrieval find videos. A local instruction model selects bounded role-specific actions. | Paired collection comparisons, private report retrieval and combined history/video evidence are available. A private brief can branch into linked follow-ups over saved sources, carrying metric and selection context between answers. A dedicated growth route answers list-wide 24-hour view gain and coverage questions from a dated baseline and its follow-up. An explicit comparison can combine a saved observation with fresh public video retrieval. Broader open-ended synthesis across different evidence types remains open. |
| Evidence and reporting | Private saved briefs include measured facts, sources, suggested actions and tool steps. | Collection and video outcome reports include snapshot links. Saved brief retrieval includes provenance and plain-text downloads. Keep private content out of the shared semantic index. |
| Automation | A management command produces watchlist digests. | A Windows task installer and portable scheduler command cover six-hour UTC collection slots. Retry state is persisted. Staff can inspect missing runs, failures and overdue work in Django admin. Installation and operational verification on the deployment machine remain pending. |
| API and mobile | REST collection, research, preferences and watchlist endpoints exist. | Read-only collection comparisons and historical video outcomes are available. The authenticated research endpoint saves private growth briefs. Native Android/iOS is a later client. Mobile session/token strategy and API versioning are still decisions. |
| Portfolio and release | Modular Django project, README, architecture diagram, unit/integration tests and initial retrieval/forecast diagnostics exist. | Label fixture metrics, measure retrieval and agent results on representative queries, prepare screenshots/demo and document deployment. Public hosting and GitHub publication remain release actions. |

## Measurement contract

- **Archive mentions** count keyword occurrences across stored video titles. Historical values retain their original definition.
- **Collection share** is the number of distinct videos in one captured list whose title contains the keyword, divided by that list’s observed size. Each video contributes once to a keyword. Movement is the difference in percentage points across the two linked lists. The discovery view requires at least two matching videos in either list.
- **New to this list** means absent from the previous captured list and present in the selected one. It makes no claim about the whole platform or the first appearance of a topic.
- **Engagement** uses recorded views, likes and comment counts. It cannot establish paid conversions, unique viewers, retention or campaign costs.
- **Semantic themes** group similar video metadata. Membership does not imply common audience, causal relationships or synchronized growth.
- **Forecasts** require sufficient observations for a held-out comparison. A viral probability additionally needs a defined event, a prediction horizon, independent labels and calibration evidence.
- **Experimental 24-hour growth labels** use the nearest collection to 24 hours after baseline within a six-hour tolerance. The default event requires both 10,000 additional views and double the baseline views. The export marks missing observations and decreasing counters as unlabeled. Evaluation must report follow-up coverage because videos that leave the most-popular list may lack an outcome.

## Development sequence

1. **Collection evidence and discovery** — make comparable observations available to the UI, research graph and future mobile client. Build semantic themes on the existing index.
2. **Grounded research and reports** — combine relevant sources, make old reports retrievable only by their owner and offer portable cited outputs.
3. **Operational monitoring** — reliably collect at a known cadence, refresh the index, generate private digests and expose failures. Historical depth accrues from actual collections.
4. **Predictive modeling and evaluation** — define outcomes, compare against simple baselines and publish dates, sample counts, coverage, errors and calibration.
5. **Portfolio release** — validate the assembled product, capture a representative demo, and package reproducible setup and deployment instructions.

## Technology decisions

The working Django environment is 6.1 on Python 3.13. The application uses PostgreSQL locally, SQLite for isolated development, scikit-learn for retrieval and clustering, PyTorch for model inference and forecasting, LangChain and LangGraph for research, and local MiniLM/SmolLM2 models. The current vector index uses SQLite and cosine similarity. ChromaDB was proposed in the original design and has not been integrated. Revisit the backend when corpus size or retrieval latency justifies a migration. Power BI stays outside the product.

## Observed video outcomes

The reporting unit is one distinct video ID in a baseline YouTube India collection. The comparison uses one list for the entire cohort. Choose the capture nearest 24 hours in the inclusive 18–30 hour interval, preferring the earlier capture on a tie. Never search ahead for a better result for an individual video. Keep a window pending until 30 hours have elapsed. A valid gain must be nonnegative. Both the 10,000-view gain and doubling threshold must hold for a positive event. Report measured coverage over all baseline IDs, including IDs absent from the follow-up. Missing counts, falling counters and gaps remain unclassified. The result describes observed counts only.

Explore and the read-only video growth API expose the whole cohort, exact capture times, measured coverage, reasons and individual source links. Filters never change the denominator. Links check the selected follow-up against the nearest capture so a backfill cannot silently substitute a different comparison.

A growth brief must distinguish full-list coverage from its small cited sample. Preserve the same video IDs, counters, dates and source numbering across downloads. Follow-ups operate on selected saved observations and must not retrieve later counts or feed private content to shared search.

Users can save the cohort or focus on one baseline video. Web and API submissions carry identifiers only. Sign-in preserves the selected list and video. The server resolves the comparison again, rejects changed pairs and records a private brief under the authenticated account. No new database table is required. The current scope covers observed view outcomes; training and calibration still require separate evaluation.

Preserve the requested counter across linked questions. Cite the baseline date for a baseline count, the follow-up date for a later count and both dates for gains. Give counts for each reason behind unknown outcomes when the cohort is in scope. A pending answer cites its baseline and close time without assigning outcomes. Opening the list later does not change that saved answer.

A video search may lead to the 24-hour report only through a timestamp and ID match. Prefer snapshot count availability to default zeros in mutable video records. Rates require measured numerators and positive denominators. Never infer prior list membership from an archive-only record.

Collection selection uses actual capture timestamps. The distribution view includes unknowns and pairs colours with numeric labels. Suppress the bar when no outcomes are measurable.

## Saved video comparison

Enable an explicit new search from a private brief without changing the default saved-only follow-up. Compare one cited video with the highest measured value among up to three newly retrieved examples. Preserve exact counts, dates, links, ties and missing values. Compare different videos as a sample, never as a time series. Exclude the immediate parent's video IDs before retrieval. Use the signed-in account for the parent, child and download.

The web form, paginated Sources shortcuts and authenticated API use the same one-based citation choices. Accept only structured video observations with an ID, source link and date. History, collection aggregates and unsupported legacy sources cannot be selected. The parent link and one-based original citation must survive the private text export.

The Findings panel keeps the anchor and a maximum of three search rows together. Show the metric unit, measured search count and each observation date. Unknown values must remain unavailable in the dashboard and download. A no-match answer must not assert a winner.

Preserve retrieval provenance per new result. Continue with lexical evidence when the optional local semantic backend is unavailable. Do not log the query, title or private evidence when reporting a retrieval failure.

## Hosted collection

The hosted schedule requests one YouTube India capture per six-hour UTC slot. Record actual observation times and preserve previous snapshots, engagement observations and keyword histories. Use the current slot on retry, never manufacture a missed capture, and keep secrets on the web service. Scheduled collection is independent of private digests and local model indexing.
