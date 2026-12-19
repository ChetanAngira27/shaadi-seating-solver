# Shaadi Seating Solver 🪔

Seat 400 guests at a winter wedding. Grandparents get a spot away from the draught, wheelchair users get
room at accessible tables, and those two uncles end up at separate tables. When a family RSVPs at the
last minute, the plan is repaired, not reshuffled, so almost nobody's place card changes.

**Live demo:** https://main.d3l4ve5xij6ie1.amplifyapp.com

Built for **WeMakeDevs Winter Hacks × AWS Builder Center** (Dec 2026) with
**AWS Amplify · AWS Step Functions · AWS Lambda · Amazon DynamoDB**.

---

## Try it in 30 seconds

1. Open the demo. A sample wedding is loaded: **400 guests, 44 tables, 74 grandparents, 5 wheelchair users,
   2 feuding uncles, 25 VIPs** (the bride's and groom's own families). The hall has a cold main door on the left,
   angithis (heaters) on the right and the stage at the front, where the ⭐ VIP tables are.
2. Press **✨ Seat everyone**. About 8 seconds later every guest has a seat.
3. Click any table to see who sits there. Type a name in **"Where is…"** to find someone.
4. Press **💌 Late RSVP** → *Use an example* → **Seat them**. The Malhotra family (6 people, Nani in a wheelchair)
   is seated, and the banner tells you how many existing place cards had to change (usually **zero**).
5. Click a table → **Can't come** next to a guest. Their seat is freed without moving anyone else.
6. **Rules** tab → switch on **🧒 Kids' table** and seat again: the 59 children sit together at their own tables.
7. **Tables** tab: it tells you whether the hall fits the guest list, and **adds or removes tables** in one click
   (keeping the warm, accessible and near-the-stage ones).
8. **💬 Tell the planner** in plain English or Hinglish: *"keep Bade Mama and Chacha ji apart"*, *"Aman aur Zoya saath"*,
   *"make the Kapoor family VIP"*, *"the Mehta family can't come"*, *"sabko bithao"*. Runs in the browser, no AI service needed.
9. Switch the hall to **Happiness heatmap**: every table shows a 0-100 score. Click a table, then **Why here?**
   on any guest for the reasons behind their seat. The **Seating quality** gauge scores the whole plan.
10. **📱 Guest QR**: print it for the entrance. Guests scan it, type their name, and see their table on their phone.

## The hard part, and how it's solved

> *Finding a workable seating plan when everyone wants the same warm tables, then adjusting it when a
> family RSVPs at the last minute.*

**1. Separate "must" from "would like".** Hard rules are never traded away. Wishes are scored, so the
solver can weigh them against each other.

| Hard rules (must) | Wishes (scored) |
|---|---|
| No table over capacity (a wheelchair takes 2 places) | Families at one table (or the fewest their size allows) |
| Wheelchair users at accessible tables | ⭐ VIP guests at tables near the stage |
| | Grandparents at warm tables |
| | 🧒 Kids' table (optional): children together at their own tables |
| Grandparents never at draughty tables | Guests who asked for warmth get it |
| "Keep apart" pairs at different tables (the uncles) | Children away from the door |
| "Keep together" pairs at the same table | **Late RSVP: don't move people who already have a place card** |

**2. Warm tables are scarce.** The sample has 108 guests wanting 80 warm seats. A grandparent alone by the
heater, away from family, is worse than a grandparent at a mild table with family. So the scoring sends
**whole families with grandparents** to the warm tables, keeps every other grandparent out of the draught,
and **says so** on the results page instead of failing silently.

**3. Search.** First a greedy placement, hardest families first (wheelchair users, then VIP families, then
grandparents, then big families). Then **simulated annealing**: about 600,000 small moves (move a guest, swap two guests, move a
family group). Each move re-scores only the 2 tables, families and pairs it touches, so a 400-guest plan takes
about 3 seconds.

**4. Late RSVPs are a repair, not a re-solve.** The previous plan is the starting point, and every moved
guest costs points. New guests fill the gaps, and the solver only moves someone if that clearly helps.
In tests, adding the Malhotra family moves **0** existing guests.

**5. Impossible plans are explained before solving:** *"Not enough seats: guests need 412 places but tables
seat 400"*, *"A and B are asked to sit apart and together at the same time"*.

## Architecture

```
 Browser (React, hosted on AWS Amplify)
    │  POST /solve  {guests, tables, rules, previous?}
    ▼
 Lambda "shaadi-api"  (public Function URL)
    │  StartSyncExecution
    ▼
 Step Functions Express workflow "shaadi-seating"
    ├─ Validate        (Lambda)   ── impossible? → return the reasons
    ├─ SolveInParallel (Map)      ── 4 × Lambda "shaadi-solve", each with its own random seed
    ├─ PickBest        (Lambda)   ── a hard rule still broken? → loop back with 3× more search
    └─ SavePlan        (DynamoDB putItem, direct integration, no Lambda needed)
                                     │
 GET /plans/{id}  ◄──────────────────┘  shareable link: ?plan=<id>
```

| AWS service | What it does here |
|---|---|
| **AWS Amplify Hosting** | Serves the website |
| **AWS Step Functions** | Runs the workflow: validation, 4 parallel solver attempts, retry with more search, saving |
| **AWS Lambda** | Validate, solve, pick-best and the public API (one code package, four functions) |
| **Amazon DynamoDB** | Saves every plan, so `?plan=<id>` reopens it, and late-RSVP updates link to the plan they came from |
| **IAM** | Least-privilege roles: the API can only start this workflow and read plans; the workflow can only call these functions and write plans |

## Project layout

```
solver/      the seating algorithm (plain JavaScript, no dependencies) + tests
  problem.js   rules and weights        state.js     fast incremental scoring
  solve.js     greedy + annealing       validate.js  impossible-plan checks with reasons
  explain.js   results in plain words   sample.js    the 400-guest sample wedding
backend/
  steps.mjs           workflow steps (shared by Lambda and the local runner)
  handlers.mjs        Lambda entry points + the API
  workflow.asl.json   the Step Functions definition
  deploy.mjs          one-command deploy of everything
  local.mjs           run the workflow on your laptop
frontend/    React (Vite) website
```

## Run it yourself

Needs Node.js 22+.

```bash
# Tests for the solver (rules met, late RSVP moves almost nobody, impossible plans explained)
cd solver && npm test

# Run locally without AWS
cd backend && npm install && node local.mjs          # workflow on http://localhost:5050
cd frontend && npm install && npm run dev            # http://localhost:5173
# (delete frontend/public/config.json, if present, so the site uses the local runner)

# Deploy to your own AWS account (uses `aws configure` credentials, region us-east-1)
cd backend && node deploy.mjs --frontend
```

The deploy script creates or updates the DynamoDB table, IAM roles, 4 Lambda functions, the Step Functions
workflow, the API URL and the Amplify site, and prints the website URL.

## Cost

One 400-guest solve uses about 20 GB-seconds of Lambda plus one Express workflow run: a fraction of a cent.
DynamoDB is on-demand. The whole hackathon fits comfortably inside the AWS Free Tier credits.

## AI tools used

- **Claude (Anthropic), via Claude Code**: algorithm design, code, AWS deployment scripts and this README,
  pair-programmed with the author.
