# Connect My YouTube

[Open My YouTube](https://trendpulseaipro-production.up.railway.app/channels/mine/) from **More → My YouTube**. Sign into TrendPulse, choose **Connect YouTube channel**, then choose the Google or Brand Account that owns your channel. Allow both read-only permissions.

## Switch between channels

1. Stay signed in to TrendPulse and choose **Add channel**. Select the Google or Brand Account for the next channel. Repeat for each channel. Approving an existing channel renews its connection.
2. Choose a channel in **Channel**, then select a viewer country, period and **Videos** or **Shorts**. Switching channels keeps those filters and fetches a separate report. Channels with matching names show their YouTube IDs.
3. Reopen **My YouTube** on any device with the same TrendPulse login to see the last selected channel. Open **Manage channel** to visit it on YouTube or disconnect it.

While Google OAuth is in [Testing](https://support.google.com/cloud/answer/15549945?hl=en), each Google login needs test access. These authorizations expire after seven days. Use **Add channel** to renew access.

## One-time setup for the site owner

1. Select your project in [Google Cloud](https://console.cloud.google.com/). Enable [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) and [YouTube Analytics API](https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com).
2. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), set up the app branding, audience, support contact and data access. Add the two read-only scopes below. For an external app in testing, add the channel owner's Google account as a test user. Complete Google's required verification before broad public use.
3. In [Clients](https://console.cloud.google.com/auth/clients), create a **Web application** client. Register this exact authorized redirect URI, including its final slash.

   ```text
   https://trendpulseaipro-production.up.railway.app/channels/mine/callback/
   ```

4. In [Railway](https://railway.com/dashboard), open the production TrendPulse web service. Under **Variables**, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from the web client. Apply the changes and deploy. Keep those values out of Git, screenshots and chats. The public `YOUTUBE_API_KEY` cannot grant access to a channel's private reports.
5. Reopen **My YouTube**. After consent, verify one country, period and upload against YouTube Studio with matching filters.

For local development, register `http://127.0.0.1:8000/channels/mine/callback/` on a development client and configure the same variables locally. Run migrations before starting Django. Use a stable, private Django `SECRET_KEY`. If the deployment hostname changes, register the new callback with Google before connecting.

## Permissions and privacy

| Scope | How TrendPulse uses it |
| --- | --- |
| `https://www.googleapis.com/auth/youtube.readonly` | Identify the authorized channel and resolve upload titles |
| `https://www.googleapis.com/auth/yt-analytics.readonly` | Read reported views by viewer country, content type and upload |

TrendPulse uses the [Google web server authorization flow](https://developers.google.com/identity/protocols/oauth2/web-server) with a one-time state and PKCE. The channel belongs to one signed-in TrendPulse account per connection. Google credentials are encrypted on the server with a key derived from the Django secret and the account and channel identifiers. The application backup excludes OAuth connections. Reconnect after a database restore or key rotation.

Under **Manage channel**, disconnect to remove the selected link and request revocation from Google. Other saved links remain. [Google revocation](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke) can also invalidate other authorizations for the same Google account and project. Reconnect any affected channels with **Add channel**. If revocation fails, remove access in [Google Account connections](https://myaccount.google.com/connections). Reports are requested on demand. The app does not save report rows in the public archive, local storage or the application database.

## Reading the report

- Select 7, 28 or 90 calendar days ending yesterday in Pacific time. YouTube may delay the last days or withhold small audiences.
- The selected dashboard country is used first. Without a selection the app starts with the leading reported country for videos and Shorts combined.
- [YouTube Analytics channel reports](https://developers.google.com/youtube/analytics/channel_reports) supply country totals and up to 200 top results across formats for the selected country. The two lists use the reported `SHORTS` and `VIDEO_ON_DEMAND` content types. Live streams are excluded. No hashtag inference or worldwide view count is used.
- Choose a country or change the period to request fresh analytics. Switching between Videos and Shorts reuses the current result. Equal view counts receive the same rank.
- For `redirect_uri_mismatch`, check the exact host, scheme and trailing slash. For denied access, check both APIs, Google test users, consent and channel ownership.
