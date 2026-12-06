# ThinkWise parallel work map

You own the backend tickets. Your teammate owns the frontend tickets. Start [#2](https://github.com/youssefamouri-dev/mindshift/issues/2) and [#7](https://github.com/youssefamouri-dev/mindshift/issues/7) together. Agree on a sample comparison response first so the frontend can build while the backend connects OpenAI.

## Backend tickets

| Ticket | Work | Blocked by |
| --- | --- | --- |
| [#2 First comparison route](https://github.com/youssefamouri-dev/mindshift/issues/2) | Define the response, connect OpenAI, and return the first live or mock comparison. | None |
| [#3 Harder and custom prompt selection](https://github.com/youssefamouri-dev/mindshift/issues/3) | Extend the route and selector to harder and custom text. Return partial outcomes on failure. | #2 |
| [#4 Supabase saves and verdicts](https://github.com/youssefamouri-dev/mindshift/issues/4) | Persist live runs and allow per-answer verdict updates. | #3 |
| [#5 Replay and mock data](https://github.com/youssefamouri-dev/mindshift/issues/5) | Supply complete captured pairs or labeled mock fixtures for both prepared prompts. | #3 |
| [#6 Rehearsals and replay evidence](https://github.com/youssefamouri-dev/mindshift/issues/6) | Run the fixture checks and measured rehearsals. Produce replay data and verify stored results. | #4, #5, #8 |

## Frontend tickets

| Ticket | Work | Blocked by |
| --- | --- | --- |
| [#7 First comparison screen](https://github.com/youssefamouri-dev/mindshift/issues/7) | Build the shadcn/ui screen and result cards against a sample response. | None |
| [#8 Harder and custom prompt UI](https://github.com/youssefamouri-dev/mindshift/issues/8) | Add prompt choices, custom input, high-versus-high messaging, and partial failure and retry states. | #7 |
| [#9 Saved-run verdict controls](https://github.com/youssefamouri-dev/mindshift/issues/9) | Show save status and add Pending, Pass, and Fail states for each answer. | #8 |
| [#10 Replay UI and historical benchmark](https://github.com/youssefamouri-dev/mindshift/issues/10) | Show complete replay or mock pairs and the sourced historical benchmark card. | #8 |
| [#11 Demo verification, recording, and submission](https://github.com/youssefamouri-dev/mindshift/issues/11) | Verify the integrated jury walkthrough, record the demo, and prepare the submission. | #6, #9, #10 |

```mermaid
flowchart LR
    subgraph BE["Backend · You"]
        B2["#2 Comparison route"] --> B3["#3 Prompt selection"]
        B3 --> B4["#4 Supabase saves"]
        B3 --> B5["#5 Replay data"]
        B4 --> B6["#6 Measured rehearsals"]
        B5 --> B6
    end
    subgraph FE["Frontend · Teammate"]
        F7["#7 Comparison screen"] --> F8["#8 Prompt UI"]
        F8 --> F9["#9 Verdict controls"]
        F8 --> F10["#10 Replay and benchmark"]
        F9 --> F11["#11 Verify and submit"]
        F10 --> F11
    end
    F8 --> B6
    B6 --> F11
```

## Suggested schedule

| Window | Backend · You | Frontend · Teammate |
| --- | --- | --- |
| First 45 minutes | Build #2. Share the sample response before completing the route. | Build #7 against the sample response, then connect the screen to the route. |
| Next 45 minutes | Build #3. Verify selector behavior and partial failure. | Build #8 against sample outcomes while the route is extended. |
| Rest of the three-hour build | Build #4 and #5. Share the save status and replay shapes early. | Build #9 and #10 against sample results, then verify against the real routes. |
| Final 75 minutes | Lead #6. Hand over measured results and one complete replay pair per prompt when live access works. | Lead #11. Verify the integrated walkthrough, record the jury demo, and package the submission. |

[Parent spec and acceptance criteria](https://github.com/youssefamouri-dev/mindshift/issues/1)