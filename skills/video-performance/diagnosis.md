# Diagnosis rules

Read the metrics in this order. Stop at the first failing stage; fix that before the later stages.

| # | Stage | Metric | Signal of a problem | Likely cause | Fix goes to |
|---|---|---|---|---|---|
| 1 | Reach | Impressions (first 7 days) | < own median x 0.5 | Topic has no demand; or title/metadata don't match search | topic skill |
| 2 | Packaging | Impressions CTR | < own median - 1.5 pts, or < 3% with > 1,000 impressions | Thumbnail unclear at small size; title and thumbnail say the same thing; no curiosity gap | thumbnail skill (+ title) |
| 3 | Hook | Retention at 0:30 | < 50% (YouTube's "typical intro" line) | Slow cold open; promise missing; mismatch with thumbnail | script skill (hook rules) |
| 4 | Body | Dips on retention curve | Any drop > 5 pts in 15 s after 0:30; slope steeper than own typical | Explanation ran > 90 s without a turn; jargon; dead visual | script skill (pacing) + storyboard |
| 5 | Ending | Drop in last 10% | > 50% of remaining viewers leave before end screen | Recap too long; ending signalled early | script skill (close) |
| 6 | Value | Avg % viewed, relativeRetentionPerformance | Below 0.5 relative performance | Overall: mismatch between length and topic depth | script length / topic |
| 7 | Conversion | Subs per 1,000 views | < own median | No series promise; topic off-niche | topic skill |

## Spikes are lessons too
A rewatch spike or flat section marks something that worked. Record the scene id and what was on screen.

## Mapping a dip to the script
1. Convert dip time (s) to scene with the storyboard `duration_s` (or `manifest.json` timings).
2. Quote the narration of that scene and the one before.
3. Name the rule from the script skill that the scene broke, or say "no rule; new lesson".

## Confidence
| Views | Confidence | Allowed action |
|---|---|---|
| < 500 | Low | Log only. No rule change. |
| 500 - 5,000 | Medium | Log; a lesson becomes a rule after it repeats in 3 videos. |
| > 5,000 | High | A single clear finding can become a rule. |

Thresholds above are starting assumptions. Replace them with the channel's own medians after 10 videos.
