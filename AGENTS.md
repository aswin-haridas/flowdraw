# Flowdraw — agent API

Flowdraw (https://aswin-haridas.github.io/flowdraw/) turns a small text language into a flowchart.
Opening the site creates a session and puts its ID in the URL. Share that URL to edit the same flow.
Use the last path segment as the session ID in the API.
No key or login is needed.

## Endpoint

    https://flowdraw-yjfag-default-rtdb.firebaseio.com/sessions/<id>.json

The body is a single **JSON string** holding the whole flow text (newlines as `\n`).

| Action  | Request                                          | Notes                                     |
|---------|--------------------------------------------------|-------------------------------------------|
| Read    | `GET /sessions/<id>.json`                                 | Returns `"…flow text…"`, or `null` if empty |
| Replace | `PUT /sessions/<id>.json` with the JSON string as body    | Open browsers redraw within a second      |
| Watch   | `GET /sessions/<id>.json` with `Accept: text/event-stream` | Server-sent events: `put` → `{"path":"/","data":"…"}` |

```bash
# set id to the session ID from your browser URL
# read
curl -s "https://flowdraw-yjfag-default-rtdb.firebaseio.com/sessions/${id}.json"

# replace (body must be a JSON-encoded string)
curl -s -X PUT "https://flowdraw-yjfag-default-rtdb.firebaseio.com/sessions/${id}.json" \
  -d '"title: Hello\nStart [dark]\n  Step one\n  Step two\nStep two -> Done"'
```

```js
// any JS runtime with fetch
const URL = 'https://flowdraw-yjfag-default-rtdb.firebaseio.com/sessions/<id>.json';
const flow = await (await fetch(URL)).json();
await fetch(URL, { method: 'PUT', body: JSON.stringify(flow + '\nDone -> Ship it') });
```

Rules for agents:
- A PUT replaces the flow for everyone using that session. Read first and edit the text, unless asked to start over.
- Max 49,999 characters, and the body must be a string. Anything else is rejected with `Permission denied`.
- Session IDs allow 1–64 ASCII letters, digits, hyphens or underscores. Listing sessions is denied. The original shared flow remains available at `/flow.json`.

## Flow language

```
# comment
tag: User flow                small label above the title
title: Road trip planner      big heading
subtitle: One line of context
shape: pill | rounded         node shape (default rounded)
edges: elbow | curve          connector style (default elbow)
arrows: on | off              arrowheads on links (default on)
shimmer: on | off             moving highlight along links (default on)

Home [dark]                   each line is a node; indent 2 spaces = child of the line above
  Book a Stay [blue]          styles: dark, muted, blue, indigo, orange, green, red, purple, #hex
    Hotels
  Settings
Webhook [input]               entry point: INPUT badge + incoming stub (also [in])
Weekly Report [output green]  exit point: OUTPUT badge + outgoing stub (also [out]); tags combine
group: Agents [blue]          tinted, labelled frame around every node until "end"
  Writer                      (group/end lines don't change nesting; one group at a time)
end
Hotels -> Advanced Search     extra link between nodes, matched by label (first match)
Hotels => Advanced Search     same, drawn as a highlighted blue link
A -> B -> C                   chains work; unknown labels become new nodes
A -> B -> C -> A              loop back from C to A below the chart
Retry -> Retry                loop back to the same node
```

Charts lay out left to right. Repeating a label on another indented line creates a separate node.

## Repo notes

- `src/parse.js`: parser and layout (`npm test` runs `src/parse.test.mjs`). `src/main.js`: rendering and live sync.
- Database rules: `database.rules.json`, deploy with `firebase deploy --only database` (project `flowdraw-yjfag`).
- This file is also published at https://aswin-haridas.github.io/flowdraw/llms.txt by the build.
