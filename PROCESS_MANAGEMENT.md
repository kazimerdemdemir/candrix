# Process management: requirements, decisions and verification

Candrix began with a verbal trading rule. The project makes its conditions, exceptions and execution assumptions explicit enough to discuss, implement and verify. The contribution relevant to process work is the definition and maintenance of those rules, supported by an AI-assisted prototype.

## Scope and ownership

Kazım Erdem Demir initiated the project, defined and refined the trading requirements, worked through local setup and recorded the walkthrough. AI assistance was used extensively for implementation, debugging, test development and documentation. This is an individual project; it does not claim delivery by a cross-functional team or use in a production business.

The current scope is chart analysis and simulated trades. Broker order execution, a public production service and a connected OANDA adapter are outside the completed scope.

## Entry lifecycle

```mermaid
stateDiagram-v2
    [*] --> Scanning
    Scanning --> AwaitingRetest: Eligible opposite body break
    AwaitingRetest --> AwaitingRetest: No confirming retest yet
    AwaitingRetest --> Scanning: Opposite completed close
    AwaitingRetest --> SimulatedPosition: EMA 50 touch and confirming close
    SimulatedPosition --> Scanning: Later stop or target exit
```

An eligible break requires the EMA 20/50/200 order at the preceding completed 15-minute close. That snapshot is frozen. Entry uses the later confirming close as a reference, adjusted for modelled costs. Only one simulated position can be open. The detailed calculation rules are in [STRATEGY.md](STRATEGY.md).

## Acceptance criteria and evidence

| ID | Requirement | Acceptance evidence |
| --- | --- | --- |
| R1 | Classify the pre-existing trend before the breakout; require EMA 200 history. | Strategy tests reject mixed ordering, insufficient history and breaks in the original trend direction. |
| R2 | Freeze the prior trend so a reversal cannot rewrite its own context. | A regression test changes the EMA order at breakout while preserving the original trend snapshot. |
| R3 | Require an opposite body break, then an actual later EMA 50 touch and a close on the breakout side. | Long/short, wick-only, delayed-retest and neutral-second-candle cases. |
| R4 | Cancel a pending setup on an intervening opposite close. | The delayed-retest/cancellation test covers both outcomes. |
| R5 | Make the stop reference explicit and calculate the gross target at 3R. | Separate tests cover both stop references, invalid distances and a later 3R target hit. |
| R6 | Use completed candles and exclude pre-entry wicks from stop/target evaluation. | Unfinished-candle and entry-candle timing regression tests. |
| R7 | Keep failures visible and sample data explicitly labelled. | API error tests and browser outage, stale-data and sample-mode scenarios. |
| R8 | Preserve a reproducible repository, including runtime assets and tests. | The repository-layout check validates required files and local documentation links before CI tests run. |

Evidence: [strategy tests](../tests/strategy.test.js), [API tests](../tests/test_server.py), [browser scenarios](../tests/browser_smoke.py), [repository check](../scripts/check_repository.py) and [validation record](VALIDATION.md).

## Clarified decisions

| Ambiguity | Current decision | Where it is maintained |
| --- | --- | --- |
| Does any EMA 50 cross qualify? | Only a break opposite the prior strict EMA order qualifies. | Strategy specification, UI trend rule, strategy tests. |
| Must the second candle confirm? | No; a later qualifying EMA 50 retest may confirm. | Specification and delayed-retest tests. |
| Does an EMA 20 touch invalidate confirmation? | No. EMA 50 still has to be tested. | Specification and separate contact tests. |
| Which candle anchors the stop? | Default: breakout plus retest extreme; first-breakout-only is a visible alternative. | Stop selector, specification and both-reference tests. |
| Does a close signal guarantee a live closing-price fill? | No; this is a documented simulation approximation. | Execution assumptions and timing tests. |

## Review and next work

For a rule change: update the requirement, specify its edge cases, adjust the pure strategy logic, run the relevant checks and update the documentation together. A local pass and a GitHub-hosted pass are recorded separately.

The next research task is a longer, versioned dataset with separate development and evaluation periods. Drawing tools and alerts are later product features. OANDA integration remains conditional on verified API eligibility. Production hosting is a separate work package.

This document records project requirements and verification. It does not claim a certified process framework, strategy profitability or organisational process improvements measured in a real company.
