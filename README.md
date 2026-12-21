<p align="center">
  <img src="icons/icon-192.png" alt="" width="80" height="80">
</p>

<h1 align="center">Simply Pay</h1>

<p align="center">Log work, create invoices, and keep track of what people owe you.</p>

<p align="center"><a href="https://simply-pay.plexpoint.uk/"><strong>Open Simply Pay</strong></a></p>

![Simply Pay Shift Logger showing sample shifts and the unbilled total](.github/assets/shift-logger.png)

## What’s inside

| Tool | What you can do |
| --- | --- |
| **Shift Logger** | Log hours or fixed charges from the work log or calendar. Preview invoices by company, filter by payment status and export PDF or Word files. |
| **Debt Tracker** | Search outstanding balances, add debts using name suggestions, and record full or partial payments. Settled records stay available under **Settled**. |
| **PlexPoint Billing** | Filter members by due date or payment status. Select a member to manage their plan, record payments and review their history. |

Choose the product name at the top to switch between tools. The settings button opens the options for the current product. Dark mode applies across all three.

- **Shift Logger** saves changes as you type. Use Rates for your hourly and daily pay, Companies for names and colours, and Invoices for business and bank details.
- **Debt Tracker** keeps its currency separate from Shift Logger. You can manage Google sync and your ChatGPT connection from the same screen.
- **PlexPoint Billing** lets you search and manage members, select people to import from Overseerr and control demo members.

Shift Logger and Debt Tracker save to your browser. Google sign-in is available if you want to sync across devices.

In Debt Tracker, select a person and enter the payment amount. Simply Pay clears an item with that exact remaining balance first. Otherwise it pays the smallest balances first, using entry order for ties. Each part appears separately in payment history. You can also choose a specific item.

## Run locally

You need Python 3 to serve the app. From the repository root, run:

```sh
python -m http.server 8787 --bind 127.0.0.1
```

Open [http://localhost:8787](http://localhost:8787/). On Windows, you can also double-click [Start Billing App.bat](Start%20Billing%20App.bat).

The local server runs the browser app. Account sync uses Cloudflare Pages Functions and D1. PlexPoint Billing connects to the PlexPoint admin service.

## Publish the website

Cloudflare Pages builds the public GitHub `main` branch. Run the tests below, commit the site changes, then push `main` to `origin`. On Windows, [Deploy Simply Pay.bat](Deploy%20Simply%20Pay.bat) previews the commits and asks before pushing. Use `--check` to preview only.

Keep the private plugin package and workspace attachments outside the public commit history. Uploading the working folder directly can publish local files and leave the live app ahead of GitHub.

When changing cached files, update their versions in `index.html` and `sw.js` and bump the service worker cache name. Check that the production deployment matches the GitHub commit, then reopen the app online and offline.

## Tests

```sh
node --test tests/invoice-days.cjs
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node --test tests/*.cjs
```

The first command checks invoice calculations. The full suite uses sample data and mocked responses to test Shift Logger, Debt Tracker, Dots and PlexPoint billing.
