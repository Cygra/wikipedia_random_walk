# First Link

**Do all paths through Wikipedia lead to Philosophy or Latin?** Pick an English Wikipedia article, follow the first link in the text, and repeat. Only the starting article is random. Once two walks reach the same article, they share the rest of their route.

[Explore the map](https://cygra.github.io/wikipedia_random_walk/) · [Download the snapshot](walks.json)

Try [Banana](https://cygra.github.io/wikipedia_random_walk/#Banana) and [Train](https://cygra.github.io/wikipedia_random_walk/#Train). Banana reaches **Philosophy** in six clicks. Train goes through Physics and Science and misses Philosophy entirely. Both paths end up going back and forth between **Reality** and **Existence**.

[![The Banana walk through Philosophy to the Existence and Reality loop, with other paths in pale blue](assets/first-link.png)](https://cygra.github.io/wikipedia_random_walk/#Banana)

## Where the claim comes from

Daniel Lamprecht and colleagues studied eight Wikipedias for [OpenSym 2016](https://doi.org/10.1145/2957792.2957813). Using the English edition from February 3, 2016, they found that **97% of articles led into a cycle containing Philosophy**. That cycle also included Existence, Ontology and Reality. Other language editions had different results. See [Table 3 and section 4.3](https://opensym.org/os2016resources/proceedings-files/p502-lamprecht.pdf#page=6) and the [Wikimedia Research Newsletter](https://diff.wikimedia.org/2016/08/10/research-newsletter-july-2016/).

Why do so many paths converge? An opening sentence often defines a specific thing by naming a broader category. A banana is a fruit, for example. [Ibrahim, Danforth and Dodds](https://arxiv.org/abs/1605.00309) mapped 4.7 million English articles and found that a small number of general concepts carried a disproportionate share of paths. Their [November 2014 snapshot](https://compstorylab.org/blog/connecting-every-bit-of-knowledge) also showed the prominence of Philosophy.

The evidence supports a tendency that depends on the edition, date and link rules. **Latin** is a separate hypothesis in this project. The [original 2022 tree](tree.json) grouped Latin and several language articles into a single node. The new map keeps each article distinct. Try [Latin literature](https://cygra.github.io/wikipedia_random_walk/#Latin%20literature) to see a path that visits both targets, or [Tokyo](https://cygra.github.io/wikipedia_random_walk/#Tokyo) for a two-page loop that visits neither.

## What this crawl found

From December 31, 2026, to January 1, 2027, the crawler recorded **1,651 distinct articles** across 442 random walks and 10 handpicked examples. The random walks took 6,713 clicks in total, including the clicks that closed cycles. The longest took 31 clicks.

Of the **442 random walks**, **195** visited **Philosophy** and **247** visited neither target. None reached **Latin**. The most common ending was the Existence ↔ Reality cycle. It drew in 398 walks, 203 of which bypassed Philosophy.

| Stopping condition | Walks |
| --- | ---: |
| Existence ↔ Reality, after visiting Philosophy | 195 |
| Existence ↔ Reality, without visiting Philosophy | 203 |
| Another cycle | 17 |
| No qualifying paragraph link | 27 |
| Click limit or unfinished request | 0 |

The 10 examples are excluded from these counts. The [Latin literature walk](https://cygra.github.io/wikipedia_random_walk/#Latin%20literature) reaches Latin on the first click and Philosophy on the seventh.

The recorded revisions help explain the split. [Philosophy](https://en.wikipedia.org/w/index.php?oldid=1393893747) points to [Existence](https://en.wikipedia.org/w/index.php?oldid=1394063965). Its first link goes to [Reality](https://en.wikipedia.org/w/index.php?oldid=1393435038), whose first link goes straight back to Existence. A walk arriving from Truth can enter the same loop through Reality and skip Philosophy.

This small sample uses its own extraction rules and was collected over time, so the counts cannot establish a Wikipedia-wide rate or measure a change since 2016.

## How to read the map

- Select a starting article, shuffle the random sample, or click a dot to start there. The URL records the selection.
- Blue follows the selected walk. Orange marks cycles. Larger dots mean more saved walks passed through that article.
- Play or pause the walk. The list starts at click zero. Opening a title takes you to the recorded Wikipedia revision. Returning to a previously visited article counts as the closing click.

## How a link qualifies

1. Draw distinct, non-redirect starting pages in the English Wikipedia main namespace with the MediaWiki random API. Keep handpicked examples separate.
2. Read rendered paragraphs in document order. Start with the lead and fetch the full article if needed. Skip tables, notes, navigation, references, italic text, parenthetical text, red links, direct self-links and links outside the article namespace. A list-only disambiguation page can therefore have no eligible link.
3. Normalize the title, discard the section fragment and follow redirects to the canonical article. Keep the clicked title and its redirect mapping so the step can be checked.
4. Record visits to Philosophy and Latin independently. Continue until an article repeats, no link qualifies, or the walk reaches 100 clicks. A failed request leaves the walk pending for a later retry.

## Run locally

The map is a static site. Serve the repository over HTTP, for example with `python3 -m http.server 8000`, then open [localhost:8000](http://localhost:8000/). The page reads the bundled JSON and makes no live Wikipedia requests.

The crawler needs Node.js 20.19 or newer and npm.

```sh
npm ci
npm test
npm run crawl -- --count 10
npm run crawl -- --start "Tokyo" --start "Latin literature"
npm run crawl -- --resume
```

By default, the crawler adds ten new random starts to `walks.json`. Supplying only `--start` adds examples. Use `--resume` to finish pending walks without adding starts. To collect a fresh sample without changing the published data, choose a new file.

```sh
npm run crawl -- --file sample.json --count 25
npm run crawl -- --file sample.json --resume
```

Each snapshot stores the starting titles, redirect aliases and one first link per canonical title, together with its Wikipedia revision ID. The crawler reuses saved links across runs. It sends one request at a time, spaces requests at least one second apart and retries temporary failures with backoff. It saves progress by atomic replacement after each page. Use one writer per file. A nonzero exit code indicates a failure or unfinished work.

The website and crawler both use [walk.js](walk.js) to reconstruct paths. Each walk has its own visited set, so joining another path never counts as a cycle by itself.
