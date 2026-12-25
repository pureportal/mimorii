# Website traffic

Mimorii measures visits to websites that are already resources. Open **Insights → Traffic** and choose **Track website**. The **Setup** tab then shows two ways to send data, which complement each other:

|               | Web server reports page loads                                                         | Tracking script                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Covers        | Every page load                                                                       | Visitors who agree                                                                                                  |
| Shows         | Visits, pageviews, pages, sources, campaigns, countries, languages, devices, browsers | Also visitors, returning visitors, time on page, scroll depth, events, heatmaps, Core Web Vitals, JavaScript errors |
| In the report | **Everyone**                                                                          | **With consent**                                                                                                    |

Data is accepted only from the domains listed for the site. New sites start with the hostnames of the resource's HTTP checks.

## Tracking script

```html
<script
  defer
  src="https://mimorii.example.com/api/traffic/script.js"
  data-site="<site key>"
  data-consent="ask"
  data-name="Example"
  data-privacy="/privacy"
></script>
```

| Attribute                                              | Effect                                                                                              |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `data-consent="ask"`, with `data-name`, `data-privacy` | Shows a small notice in English or German, following the page's `lang`, and measures after consent. |
| `data-consent`                                         | Waits for the site's own banner to call `mimorii.consent(true)` or `mimorii.consent(false)`.        |
| No `data-consent`                                      | Measures at once, without a visitor ID and without storing anything in the browser.                 |

Every site that asks needs a way back to the choice. Put this next to the privacy policy link:

```html
<button type="button" data-analytics-settings>Privacy settings</button>
```

The notice follows the page's font and `color-scheme`. Match it with the CSS variables `--analytics-background`, `--analytics-text`, `--analytics-border`, `--analytics-accent`, `--analytics-radius`, and `--analytics-font`.

React apps can use [`@pureportal/analytics`](https://github.com/pureportal/pureportal-kit) instead of the script.

### Events

Outbound links, downloads, and contact links are recorded automatically. Name anything else with attributes:

| Attribute                         | Records                                               |
| --------------------------------- | ----------------------------------------------------- |
| `data-analytics-event="Signup"`   | A click on the element                                |
| `data-analytics-section="prices"` | That the section was seen                             |
| `data-analytics-form="contact"`   | That the form was started and sent, never its content |

Or send an event with up to ten properties from code:

```js
window.mimorii?.track("Checkout completed", { plan: "Plus" });
```

### Heatmaps

Heatmaps record which element was clicked and where inside it, so the overlay stays correct when the layout changes between screen sizes. **Open heatmap** shows the overlay on the live page through a link that expires after one hour.

Clicks inside elements marked with `data-analytics-mask` are not recorded. Text typed into fields is never recorded, and the label of a click is taken only from links and buttons. Turning heatmaps off for a site deletes its recorded clicks.

## Page loads from the web server

The web server sends one request per page load to Mimorii:

```
POST /api/traffic/count/<site key>
X-Original-URL: https://example.com/pricing?utm_source=newsletter
```

It passes on the visitor's `User-Agent`, `Referer`, `Accept-Language`, and `Sec-Fetch-*` headers, and the country in `X-Visitor-Country` if the server or its CDN knows it. It must remove `X-Forwarded-For`, `X-Real-IP`, `Cookie`, and `Authorization`. The **Setup** tab shows the finished configuration for nginx.

Mimorii adds the page load to separate hourly totals per page, source, campaign, country, language, device, browser, and operating system, and keeps nothing else. A page load counts as a visit when the visitor came from outside the site. Prefetches, embedded pages, and known bots are left out. Pages that an app switches without loading are counted only by the script.

## Serving the script from your own domain

Forward a path on the website's domain to Mimorii, and use it as the script's address, for example `src="/mimorii/script.js"`:

```nginx
location ^~ /mimorii/ {
  proxy_pass https://mimorii.example.com/api/traffic/;
  proxy_ssl_server_name on;
  proxy_set_header Cookie "";
  proxy_set_header X-Forwarded-For $remote_addr;
}
```

Mimorii accepts `MIMORII_TRAFFIC_RATE_LIMIT` requests per minute and address (default 600). Raise it if Mimorii does not trust this proxy (`MIMORII_TRUST_PROXY`) and therefore sees one address for all visitors.

## Privacy

- Page loads from the web server hold no visitor, address, or identifier, and nothing is stored in or read from the browser for them
- The script stores a random ID in the browser for six months after consent. Mimorii keeps a hash of it, so returning visitors are recognized on this one site only
- Withdrawing consent deletes the ID and every visit recorded with it
- Without consent mode, visitors are counted with a hash of the site, IP address, and user agent salted with a random value that is deleted after the day ends
- IP addresses are never stored. The script derives the country from the browser's time zone
- The script does not measure browsers that send Do Not Track or Global Privacy Control, unless the visitor agrees in the privacy settings
- Query strings and fragments are removed from page addresses; only campaign parameters are kept, and ad click IDs are reduced to the name of the ad platform
- Path segments that look like IDs or tokens are stored as `:id`. Email addresses, tokens, and long numbers in events, errors, and click labels are masked
- Page loads and visits are deleted after `MIMORII_TRAFFIC_RETENTION_DAYS` (default 395) and heatmap clicks after `MIMORII_HEATMAP_RETENTION_DAYS` (default 90)

In the EU, the script needs consent: it reads the browser's settings and stores an ID (§ 25 (1) TDDDG in Germany). Describe both measurements in the website's privacy policy. If someone else runs your Mimorii server, conclude a data processing agreement with them.

## Measuring Mimorii itself

Track the deployment as a website and set these variables on the server. No rebuild is needed.

| Variable             | Value                                                                        |
| -------------------- | ---------------------------------------------------------------------------- |
| `ANALYTICS_PROVIDER` | `mimorii` or `swetrix`                                                       |
| `ANALYTICS_URL`      | `/api/traffic` for this server, or the address of another Mimorii or Swetrix |
| `ANALYTICS_SITE`     | The site key or Swetrix project ID                                           |

Without them, nothing is measured and no notice appears.
