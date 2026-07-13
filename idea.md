# Problems and Follow-up Notes

## Test setup

I tested the webpage-generation flow with web search enabled on a Chinese interactive page about Cantopop in Hong Kong. I picked a topic I know well so I could judge style, structure, and factual accuracy with some confidence.

## What worked

The result was generally strong:

- The page was visually polished and felt appropriate for the topic.
- The animations and interactions were reasonably complete.
- The structure was clear and easy to follow.

## What still felt weak

| Observation | What I changed or considered | Why it matters | Remaining limitation |
| --- | --- | --- | --- |
| Generated pages across multiple runs looked too similar, and the scores seems not that efficient to evaluate the output. | I capped the generation loop at two iterations and kept the top two candidates for preview selection. | This reduces cost and makes the ranking step more meaningful. | The scoring signal can still be noisy when candidate quality is close. |
| Factual mistakes were not reliably corrected, especially in search-heavy tasks. | More repeated search and verification logic can be added in the workflow. | The task depends on grounded facts, not just visual output. | Extensive searches targeting specific details may consume more tokens. |
| The system took too long and could not tell whether a request really needed a webpage. | I introduced a pre-router that can keep some requests in text-only mode, or ask the user before generating a page. | This avoids unnecessary generation work. | The router is still a heuristic layer, not a perfect task classifier. |
| Generated pages did not persist well across turns. | I changed the workflow so one conversation keeps a single HTML workspace, and subsequent turns can update that page. I also added direct HTML download and a commit flow for the selected preview. | This makes the page something the user can keep and revise instead of treating each turn as disposable. | Multi-page support is still out of scope for now. |
| Some pages still looked obviously AI-generated. | I noted a future direction for stronger visual templates or a style guide. | Better constraints would make the output more production-like. | This is still a follow-up idea, not a finished feature, and the sills of design might let in the generated webpage looking overly commercial or artistic. |

## Why this branch matters

The original system already does a good job on simple HTML generation, but complex, fact-heavy, retrieval-heavy pages still need more control. My changes are aimed at making the generation loop cheaper, more predictable, and easier to continue editing instead of treating every turn as a fresh one-off output.

## Remaining limitations

The strongest remaining gap is evidence quality: a more reliable search-and-verification phase is still needed for pages that depend on real links, images, or other grounded facts. A post-generation review step would also help, but it should stay cost-aware and narrow in scope.
