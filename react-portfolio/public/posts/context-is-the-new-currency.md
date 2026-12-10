---
title: "Context is the New Currency"
slug: "context-is-the-new-currency"
date: "2026-12-09"
tags: ["ai"]
excerpt: "Agents now write code faster than people can review it. Why your company's shared meaning deserves the same care as its infrastructure."
published: true
---

*Why your company's shared meaning deserves the same care as its infrastructure.*

**TL;DR**

- Agents now write code faster than people can review it, so quality has to be built in before the code is written. That means context.
- Context is your company's shared meaning: its definitions, its rules, and who decides. No vendor can ship it to you.
- Ungoverned agents produce plausible, wrong code and silent rework. Waiting costs you your differentiation.
- The fix is one reviewed, living context layer that every agent reads, with agent identity controlling who can read and write it.
- This is a multi-year effort, closer to a cloud migration than a tool purchase. Start with one domain.

I came back from AWS re:Invent 2026 with one slide stuck in my head. Its title was "Review became the bottleneck," and its numbers came from [Faros AI's telemetry on 22,000 developers](https://www.faros.ai/research/ai-acceleration-whiplash): output per developer up 34%, median time in code review up 441%.

Agents now write faster than anyone can read. When you can no longer inspect quality in at the end, you have to build it in at the start. For an agent, the start is what it knows about your business before it writes a line.

Most of what an agent needs now comes in the box. Models are good and getting cheaper. Engineering best practices are built into the tools. What does not come in the box is what your business means: what counts as an order, which discount applies when, who is allowed to approve what.

That is context, and I call it currency on purpose. Like money, it is scarce, it compounds when you invest it, and it can be debased: every stale rule and duplicate definition makes the rest worth less.

## Two ways to lose

**The first is to let agents run at scale with no governance and no shared standards.** Every team wires up its own agents, its own prompts, its own private version of the truth. The output is enormous, and much of it compiles, passes a glance, and is subtly wrong about the business. No human team can review that volume.

The tempting fix is to put more agents on review. Here is how that goes, in a scenario adapted from an example I heard at re:Invent. An agent ships a pricing change that applies a promotion to every order. A reviewer agent, working from the same prompts and the same gaps, approves it. A test agent writes tests that lock the mistake in. A week later a person notices, and all three agents redo the work, spending tokens on every pass.

Nothing failed loudly. I call this a silent code burn cycle: spend that never shows up as an incident, only as a bill and a slower team. The pattern is already visible in the data. The same Faros report found [code churn up roughly tenfold](https://www.faros.ai/research/ai-acceleration-whiplash) as AI adoption deepened, and [31% more pull requests merging with no review at all](https://faros.ai/blog/key-takeaways-from-the-dora-report-2025).

**The second way to lose is to do nothing.** Waiting feels safe, but competitors who get this right will ship faster, at lower cost, with fewer mistakes. Standing still gives away the differentiation you were trying to protect.

So the answer is neither "let it rip" nor "hold off." It is an assembly line: every input, whether a requirement, a ticket or a change request, runs through one agreed, shared body of company knowledge before an agent acts on it.

## Agents fail for lack of meaning

The line from the data and AI keynote that stayed with me: agents don't fail for lack of data, they fail for lack of meaning.

Go back to that promotion. Why did three agents miss it? Because nothing in the code or the data said it was wrong. The rule that promotions do not apply to orders over $500 lived in one analyst's head, and it reached the team as a message in a Slack thread, after the fact.

Even that correction is fragile. She may be right. She may be remembering last quarter's policy. The rule may have changed last week without her knowing. A message written from memory is not a source of truth, and no agent can consult it anyway.

A context layer fixes this at the root. The rule is written down once, reviewed, approved and kept current. Every agent reads the same version, and when the policy changes upstream, the change lands in the layer, not in someone's memory.

The early evidence is promising, with the caveat that it comes from a vendor's stage. At re:Invent, BBVA [reported agent accuracy rising from 54% to 89%](https://itwire.com/business-it-news/data/aws-re-invent-2026-matt-garmans-keynote-takes-on-trust-cost-and-security-to-get-ai-agents-out-of-the-pilot-phase) with AWS Context, and to 97% once people corrected the remaining errors. Those were data agents, not coding agents, but the mechanism is the same: the gain came from giving agents meaning and letting people correct it.

## One layer, one factory

What does a real context layer look like? Four properties matter:

- **Built from every source.** Documents, data definitions, runbooks, and the tribal knowledge that has never been written down.
- **Deduplicated.** One definition per meaning. Where finance and operations count an "order" differently for good reasons, keep both, named and scoped, so nobody mistakes one for the other.
- **Reviewed and agreed.** Where sources conflict or wording is vague, people resolve it explicitly. For rules that move money, apply dual control, as you would for a production change.
- **Alive.** Upstream changes flow into it, with a history of what changed, when, and who approved it.

Underneath, this is a graph with an ontology: a formal statement of what each thing is and how it relates to everything else, so that "order," "promotion" and "customer" mean one thing to every agent.

[AWS Context](https://www.aboutamazon.com/news/aws/aws-re-invent-2026-ai-news-updates), now generally available, is one implementation of this idea. The idea itself is bigger than any product.

The structure that puts the layer to work is the software factory: a system of agents that builds, ships and maintains software from one shared context. You can roll it out one team at a time. What you cannot do is give each team its own layer, because siloed layers rebuild the original problem with better tooling. Ownership can be spread out, with each domain owning its definitions. The layer stays one.

This is also how people get above the loop, to borrow Marc Brooker's framing from the developer keynote. People cannot stop approving every action until the knowledge they were supplying by hand is in the system. Centralize the meaning first; then people can move up to setting intent and rules.

## Haven't we tried this before?

A fair objection: this sounds like master data management, and many of those programs stalled. Three things are different now, and one risk is new.

- **The reader is an agent, at run time.** A data dictionary nobody opens has no payoff. A context layer is read on every task, so its value, and its errors, show up immediately in accuracy, rework and cost.
- **People review; they don't author.** Models can now draft definitions and rules from your documents and from how work is really done. The human job shrinks to settling conflicts and approving.
- **Corrections compound.** A fix made once is picked up by every agent, not by one team's prompt.

The new risk is the other side of that last point: one wrong definition in a central layer reaches every agent at once. That is why review, dual control, history and rollback are part of the design, not extras. And if you run this as a documentation project with no owner, it will stall the way the old programs did.

## A migration, with guardrails

I won't pretend this is easy. For a large enterprise, building the context layer is an effort on the scale of moving from on-premises to the cloud.

The analogy is useful, up to a point. Nobody got the elasticity and economics of the cloud for free. You inventoried your servers, untangled dependencies, re-platformed applications and lived through an awkward hybrid period, and the companies that started early compounded the advantage for years. Context is the same trade: real pain upfront, in exchange for agents that are right more often, cost less to run and need less review. Where the analogy breaks is the finish line. A migration ends. A context layer is never done, because the business keeps changing, so plan for an owner and a budget, not a project.

It is also far cheaper to build before thousands of agents are making decisions without it than to retrofit afterwards.

The guardrail matters as much as the layer. The more an agent can see, the fewer mistakes it makes for lack of knowledge, but the more a mistaken or misused agent can reach. This is already happening. In [one 2026 survey](https://techinformed.com/ema-finds-65-report-ai-agents-acting-outside-scope/), 65% of respondents said an agent had acted outside its intended scope, and [another](https://www.helpnetsecurity.com/2026/07/29/1password-ai-agent-governance/) found agents touching about twice as much data as anyone had approved.

So treat agents the way Matt Garman's keynote did, [as the cloud's main users](https://singjupost.com/transcript-aws-reinvent-2026-ceo-keynote-ft-matt-garman-sam-altman/), and give each one an identity. Let agents read the layer broadly and write to it narrowly. Keep a trail of everything they touch. Run evals and gates that are allowed to fail a release. Context tells an agent what is true; identity decides what it may do with that.

## Where to start

1. **Pick one domain** where agents already act and mistakes cost money: pricing, refunds, onboarding.
2. **Harvest what exists.** Documents, data definitions, and the corrections people have made to agent output in reviews and chat threads over the last few months. Those corrections are your unwritten rules.
3. **Settle the conflicts.** Resolve each disagreement explicitly, name an owner for every definition, and require two approvers for rules that move money.
4. **Wire agents to it.** Every agent in that domain reads the layer before it acts, under its own identity, with everything logged.
5. **Measure, then expand.** Track clarification rounds, rework, review time and cost per accepted change. When they move, take the next domain.

## Whoever cracks context first

The direction re:Invent 2026 pointed in is clear: organizations are moving toward running their own agentic software factories. The models will be available to everyone, and so will the tooling. The meaning of your organization will not be, and the companies that capture it first will keep the lead.

At YottaFlex.ai, this is what we are building with YottaBuilder: a software factory in which requirements become context before they become stories, tests or code. We want to work with organizations on the hard part, the meaning layer underneath their agents, and build it with them.

A currency only has value when everyone agrees on what it is worth. For context, that agreement is the work.

*Rohan Pradyumna is an AI product manager at YottaFlex.ai.*
