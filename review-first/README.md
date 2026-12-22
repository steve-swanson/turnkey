# Review First

A read-only T3 Code dashboard for the Elgato Stream Deck + XL on macOS. The 36 keys and six dials work across the local machine and paired T3 environments. A press opens the exact chat in T3 Code. Reply, approve, stop and edit there. Review First cannot send a prompt or approve a request from the deck.

This companion uses Turnkey’s T3 environment checks, pairing, WebSocket client and shell reducer from this repository. It has its own plugin ID and profile. The standard Turnkey and Logitech builds remain available.

## What you need

- A Stream Deck **+ XL** with nine columns, four rows and six dials, model `20GBX9901`. This layout does not fit the regular 32-key XL or four-dial +.
- macOS 12 or later, the Elgato Stream Deck app 7.6 or later, and an existing profile on the device. Open the app once with the deck connected.
- A running T3 Code desktop app, with the T3 CLI installed. Setup checks `~/.t3/bin/t3` and then `t3` on your PATH. Set `T3_CLI` to an absolute executable path if needed. The CLI and desktop app must use the same local environment.
- Git, Node.js 24, npm and Python 3. Run the following commands as your normal Mac user from the repository root.

## Build and discover

```sh
git clone https://github.com/steve-swanson/turnkey.git
cd turnkey
npm ci
npm run review:check
npm run review:install -- --dry-run
npm run review:pair -- --list
```

The check builds the companion, runs its tests and validates it with the Elgato CLI. The dry run checks the hardware profile and optional settings without quitting Stream Deck. Listing shows T3's local environment and linked peers with their names, IDs and reachability. It creates no sessions.

**You do not have to type computer names into a file.** T3 supplies each name. The plugin refreshes it on reconnect after verifying the environment ID. Duplicate names do not merge chats. New links need a separate pairing because knowing a name does not grant access.

## Pair and install

Choose **one** pairing command. A local-only setup requires no remote machines.

```sh
# This Mac only
npm run review:pair

# This Mac and every currently reachable T3 link
npm run review:pair -- --all

# This Mac and specific peers from --list, by exact label or environment ID
npm run review:pair -- --peer "Build Mac" --peer "Studio"
```

The example names are placeholders. Use the ID if names collide. Complete any missing or expired links in T3 first. Remote clients require a reachable HTTPS URL from T3. If a peer fails, the command reports it, exits nonzero and stages only the successful sessions. Check the list before importing. The staged set replaces the saved machine list on import.

```sh
npm run review:install
```

The installer quits Stream Deck, saves a private backup of the profiles, preferences and previous companion, adds or updates **T3 • Review First**, selects it, then reopens the app. Existing Review First key assignments are retained. With multiple + XL devices, use `npm run review:install -- --device DEVICE_UUID` with the identifier reported by the dry run. This hardware UUID is separate from a T3 environment ID.

The Machines display shows the connected count. To inspect connection state locally, run the command below. The file includes machine names and counts. Keep it private.

```sh
cat "$HOME/Library/Application Support/Review First/health.json"
```

Expect `paired`, 36 keys, six dials and a `ready` entry for each online machine. To switch back, select your other profile in Stream Deck.

## Using the deck

- **Row 1** puts questions and approvals first, then unread failures and completed results, newest first within each group. A quiet row can have empty positions. Older unread results dim after four hours.
- **Rows 2 and 3** show ongoing work and recently messaged chats. Overflow alerts take priority. Filters close gaps between rows.
- **Row 4**, left to right, holds two pins, two recent projects, Inbox, Home/Back, Projects, Previous and Next. A pinned chat with an alert also appears in the review row. Additional pins are a touch away on the Provider display.
- **Page arrows** work in every list, 27 slots per page. The active arrow shows its destination. At either end the unusable arrow dims and has no page number. Back remembers the page you came from.
- **Tap** a chat to open it. **Hold for half a second** to see its children. Hold a child to go deeper. An alert on a parent can take you to its requesting child in All machines. Some provider-native child transcripts only support viewing in T3.
- **Badges** show the machine, elapsed time, and child counts. `+8` means eight children. `3/8` means three running out of eight. An exclamation mark flags a child failure.
- **Yellow flashes** indicate an unanswered request or approval. **Red flashes** indicate an unread failure. Text remains readable throughout the 600 ms bright and 600 ms normal phases. Viewing or settling a failure clears its alert. A request stays active until answered.
- **Inbox** flashes when an alert is hidden by navigation or filtering. Tap for this machine. Hold for the combined inbox, including alerts on other machines.

| Dial | Display | Turn | Press | Touch the display |
|---|---|---|---|---|
| 1 · Status | Alerts, live and unread counts | All states, needs input, working, waiting, unread, failed, done | Reset Status | Inbox |
| 2 · Time | Page, time window and list size | Any time, 1, 4, 12 or 24 hours, 3 days, 1 week | Reset Time | Advance until the last page, or show recent chats on a single-page list |
| 3 · Machines | Connections, selected machine and activity | All machines or one machine | All machines and Home | Machine grid |
| 4 · History | Position, title, machine and outcome | Browse results in the current project, agent family or across projects | Open result | Results grid |
| 5 · Provider | Provider and counts | Choose a provider discovered from chats | All providers | All pins |
| 6 · Projects | Project, position and activity | Browse projects | Home | Project grid |

Filters combine. Time considers the latest activity or manual message and keeps ongoing work visible. **Hold Home/Back** to clear Status, Time and Provider while retaining the machine. Inbox and fixed pins remain available through these filters.

Projects with the same repository identity are grouped. Pinned projects come first, followed by recent user activity. T3's local-only groups, manual sidebar order and unsaved changes may differ. Archived and deleted chats are excluded. History can include settled chats still exposed by T3.

## Optional display settings

Skip this section to use T3 labels and automatic badges. The local machine comes first by default. Each other machine gets a distinct letter or digit. A rename in T3 appears on the next connection.

To customize the display, copy the example **once** if you do not already have local settings.

```sh
cp -n review-first/display.example.json review-first/display.local.json
```

Edit the ignored `review-first/display.local.json`. Every field is optional. These values are examples only.

```json
{
  "projectAliases": { "example-shopping-cart": "Cart" },
  "machineAliases": { "Build Mac": "Build" },
  "badges": { "Build Mac": "B" },
  "machineOrder": ["Build Mac"],
  "motion": true
}
```

- Machine keys and order entries accept **environment IDs or original T3 names**. Prefer IDs for renamed or similarly named machines. Short labels change the display only. Use one distinct character per badge.
- `machineOrder` lists machines to put first. Unlisted machines remain available. `projectAliases` maps exact T3 project titles to shorter key labels.
- Set `motion` to `false` to keep alerts steady. The plugin uses Stream Deck’s display language with English fallback.
- Run `npm run review:install` to copy these settings to `~/Library/Application Support/Review First/display.json`. Reinstalling without a local file keeps the last installed settings. To reset, use `{}` as the local file and reinstall. Display settings never belong in the plugin bundle.

## Try the controls

`npm run review:demo` builds a local guide with sample data. Open `review-first/dials.html` to try the arrows and inspect the dial controls. This needs no pairing.

With the installed dashboard on unfiltered Home, run `npm run review:alerts` to display three sample keys for up to two minutes. Allow up to 15 seconds for the next refresh. Tap a sample to dismiss it. Moving away from Home or receiving a real alert ends the demo. No sample is a T3 conversation.

## Pairing, upgrades and recovery

- The dashboard requests only `orchestration:read` for ongoing access. Remote setup briefly requests a local three-minute `access:write` grant to pair the selected peers, then revokes the grant. Local-only setup never requests that grant.
- Stream Deck saves sessions in plugin global settings. An owner-only `setup.json` in `~/Library/Application Support/Review First/` holds the handoff until Stream Deck confirms storage. Never share that file, preferences, logs or the `backups/` directory. Backups can include other plugins' settings.
- Local sessions last 30 days. Remote expiry comes from the server. To renew or change machines, list them, repeat the pairing command for the desired set and restart Stream Deck. Revoke superseded sessions in T3 Code under **Sharing & access**. If setup is pending, open the Review First profile to finish import before creating another set.
- For a normal upgrade run `git pull --ff-only`, `npm ci`, `npm run review:check` and `npm run review:install`. No new pairing is needed for a working installation.
- If a device isn't found, open its default profile in Stream Deck and retry the dry run. For a missing machine, check `--list`, T3 link status and HTTPS reachability. A disconnected machine retries automatically. Offline keys cannot open a stale destination.
- For rollback, quit Stream Deck, preserve your current profiles, and use the dated backups under `~/Library/Application Support/Review First/backups/` to recover the previous companion or profile. Restoring all profiles can overwrite newer edits. Simply switching profiles is sufficient to stop using the dashboard.
