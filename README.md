# Local SEO Scan

Give Claude one business website. Get an HTML report and a CSV showing how often its Google Maps listing appears near the top for a local service, which competitors appear most often and what to fix on the site.

This is a private preview. The code is free under the MIT licence. Google can charge for some lookups.

## Install

With Node.js 22 or later, Claude Code and GitHub access to this private repository, run the following command.

```sh
claude plugin install local-seo-scan --marketplace Ianc8647/local-seo-scan
```

If you already have a local copy, you can install from its root folder.

```sh
claude plugin install local-seo-scan --marketplace .
```

Restart Claude Code. For another MCP app, set the server command to `node` and give it the absolute path to `cli.mjs` as its only argument. Use standard input and output.

## Connect once

1. Use a billing-enabled Google Cloud project with [Places API (New)](https://console.cloud.google.com/apis/library/places.googleapis.com) enabled. Restrict the key to that API.
2. On a Mac, open `Connect Maps.command` and paste the key into the hidden prompt. On other systems run `node cli.mjs key` in a private terminal. The server also reads GOOGLE_MAPS_API_KEY. Never paste a key into chat.
3. For a client, optionally enable the [Search Console API](https://console.cloud.google.com/apis/library/searchconsole.googleapis.com) in the project that owns your desktop OAuth client. If the app is in testing, use an approved test account. Run `node cli.mjs login "/path/to/desktop-client.json"` and approve read-only access in your browser. The account needs access to the property. A separate connection in another app or on another computer does not carry over.

## Run a scan

> Scan example.com.au

The plugin reads public pages and shows the name, main service, area and expected Google calls. Correct any missing detail before approving. If several profiles share the domain, choose a branch using the Google Maps links. A missing website match means an unknown rank. The rest of the report still runs.

The default area is 30 km. Results are saved under `Documents/Local SEO Reports` on the computer running the server. Open report.html on a phone or print it. The CSV has a section name at the start of each row. To add agency details, include an agency name and the local path to a PNG or JPEG under 2 MB in your request.

## How to read the figures

- Each town uses a GeoNames point and a service query without the town name. Google Maps Places uses that point as a bias. Results can differ from a customer's screen. Outside 20 means the listing was absent from the 20 results returned. It does not mean position 21.
- The top three come from the same search. The five most frequent competing listings are checked for websites. Numbered listings stand for place IDs. Business names and street addresses from Maps are not saved.
- Site checks cover up to 80 pages for the business and 40 per rival. The crawler reads published HTML, checks robots.txt and skips private addresses. It does not run site scripts. A page may exist even when it was not seen. Confirm the service area before adding a town page.
- Search Console compares two 90-day periods, ending three days ago. Town counts are impressions from reported searches, with likely brand searches excluded. Rare queries can be missing. A zero is inconclusive. Check any shared queries before merging pages. Index checks cover at most ten URLs.

## Cost and privacy

The [Google price list](https://developers.google.com/maps/billing-and-pricing/pricing) lists unlimited free ID-only text searches. A scan requests up to three pages of 20 per town. It also uses one Enterprise Text Search and up to five Enterprise Place Details calls for websites. Standard global pricing includes 1,000 free calls per month for each of those two types. The plugin cannot see the billing account's remaining allowance. No separate name lookups are needed.

Keys and tokens stay in the local configuration folder, normally `~/.config/local-seo-scan`. They go only to Google. Report files can contain private search data. Review them before sharing. See [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) and [Search Console coverage](https://developers.google.com/webmaster-tools/v1/searchanalytics/query).

## What was checked

Claude Code installed the plugin from a local folder on macOS. A live prospect run matched the business by website and checked 117 towns. Direct checks of the published HTML confirmed nine broken destinations and an email link that dialled a phone number. The phone layout was reviewed at 390 pixels.

A second live run covered 405 town centres after a slower ID-only retry. The client had no verified profile match. Its sitemap and homepage index status were checked in Search Console by hand. Performance figures were still processing. The client API connection did not pass the live test. Automated tests use stand-ins for Google. Run them with `npm test`.

## Credits

Town points come from [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The separate area tool uses [Overture Maps](https://overturemaps.org/). Bundled library licences are in vendor/LICENSES.txt. Stephen Burns' [burns-gsc](https://github.com/burnszilla/burns-gsc) informed the read-only workflow. No source code was copied from that project.
