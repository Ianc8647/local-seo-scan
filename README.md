# [![Local SEO Scan by SEO Easily. Google Maps rankings by town.](assets/local-seo-scan.png)](https://seoeasily.com.au/)

See where a business ranks on Google Maps in each nearby town. Local SEO Scan is a free Claude Code plugin and MCP server by [SEO Easily](https://seoeasily.com.au/).

> Scan example.com.au

Before a sales call, give Claude the prospect's URL. You don't need access to their Google account. You'll need your own [Google Maps key](#connect-google-maps).

## What does a scan show?

We searched for "plumber" from 117 town centres. The business we checked ranked 16th at best.

We found 9 broken links to service pages on the same site. The homepage email link was set to dial a phone number.

The report shows who made the top 3 in each town and which competitors have a page for that town. Each fix points to the page that needs work.

You get a printable HTML report and a CSV in `Documents/Local SEO Reports`. To put your agency's name and logo on the report, include the name and the path to a PNG or JPEG under 2 MB when you ask for the scan.

## Install in Claude Code

You'll need [Node.js](https://nodejs.org/) 22 or later. Run this in a terminal, then restart Claude Code.

```sh
claude plugin install local-seo-scan --marketplace Ianc8647/local-seo-scan
```

[Set up the MCP server in Codex or Cursor](SETUP.md#codex-cursor-and-other-mcp-clients) or [install from a local copy](SETUP.md#install-from-a-local-copy).

## Connect Google Maps

1. Turn on [Places API (New)](https://console.cloud.google.com/apis/library/places.googleapis.com) in a Google Cloud project with billing. Restrict your key to that API.
2. Set `GOOGLE_MAPS_API_KEY` in the environment that runs your app. If you've downloaded the repo, you can instead open `Connect Maps.command` on a Mac or run `node cli.mjs key` in the repo folder. Keep the key out of chat.
3. Ask for a scan. Check the business name, service and home town before you approve the Google calls. If several branches share the website, choose the right listing.

Rank checks use free place IDs. Google can charge for website lookups. [Check the call limits and free allowances](SETUP.md#what-does-google-charge).

## How to read the report

The scan searches for the service from each known town centre within 30 km by default. Google Maps can show customers different results. "Outside 20" means the listing didn't appear in the 20 results Google returned. If no profile matches the website, the report leaves the rank unknown.

The plugin looks for websites for the 5 competitors that make the top 3 most often. It reads up to 80 pages on your site and 40 per competitor. It respects robots.txt and skips private addresses. It can't see content that needs JavaScript, so check the site before you recommend a new page.

You can [connect Google Search Console](SETUP.md#optional-google-search-console-checks) for a client who has given you access. We haven't verified that connection end to end.

## Privacy and credits

The plugin saves local credentials in `~/.config/local-seo-scan` by default and sends them only to Google. It doesn't save listing names or street addresses from Google Maps. Check reports for private search data before sharing them.

[MIT licence](LICENSE). Town centres come from [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The separate area tool uses [Overture Maps](https://overturemaps.org/). See [library licences](vendor/LICENSES.txt) and [Google Places policies](https://developers.google.com/maps/documentation/places/web-service/policies). Stephen Burns' [burns-gsc](https://github.com/burnszilla/burns-gsc) informed the Search Console checks.
