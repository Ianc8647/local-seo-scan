# Setup and costs

## Install from a local copy

If you've already downloaded the repo, you can install from its root folder with `claude plugin install local-seo-scan --marketplace .`.

## Codex, Cursor and other MCP clients

[Download the code](https://github.com/Ianc8647/local-seo-scan/archive/refs/heads/main.zip) and unzip it. Add a local MCP server using `stdio`. Set the command to `node` and the only argument to the full path of `cli.mjs`. Ask your app to run `scan_business` with the website URL.

## What does Google charge?

The plugin shows the call count before you approve. It can't see how much of your monthly allowance you've used.

| Lookup | Calls per scan | Free allowance under [Google's standard pricing](https://developers.google.com/maps/billing-and-pricing/pricing) |
| --- | --- | --- |
| Rankings by town, IDs only | Up to 3 pages of 20 results per town | Unlimited |
| Business website, Text Search Enterprise | 1 | 1,000 per month |
| Competitor websites, Place Details Enterprise | Up to 5 | 1,000 per month |

## Optional Google Search Console checks

For a client site you can access, enable the [Search Console API](https://console.cloud.google.com/apis/library/searchconsole.googleapis.com) in the project that owns your desktop OAuth client. If the app's in testing, use an approved test account. Run this from the downloaded repo.

```sh
node cli.mjs login "/path/to/desktop-client.json"
```

Approve read-only access in your browser. The plugin compares 2 consecutive 90-day periods ending 3 days ago and checks up to 10 URLs for indexing. Town counts exclude likely brand searches. [Google omits some queries](https://developers.google.com/webmaster-tools/v1/searchanalytics/query), so a zero doesn't rule out demand.

The live Maps check passed. We couldn't verify the Search Console connection end to end. The automated tests use stand-ins for Google. Run them with `npm test`.

[Back to Local SEO Scan](README.md)
