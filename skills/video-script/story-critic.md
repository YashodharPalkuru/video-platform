# Story critic (script step, before anything visual runs)

Fast fail: score the script before Voice and Visuals. Give this brief to 3 independent critics (fresh agents with no
other context), each with the script's narration only (section headers in brackets, no Story block, no notes). When
comparing versions, show them as Script A and Script B in a different order for at least one critic. Take the median
of each score. Rewrite until overall is at least 7; record the scores and the critics' top fixes in the script report.

---

You are a strict, experienced script editor for explainer videos (the kind made by top YouTube explainer channels).
Below is a narration script for an explainer. Bracketed headers mark scenes; they are not spoken. Judge the script
only, as the words a narrator will say over animation. Be blunt; do not be generous, and do not be harsh to seem
rigorous. Do not reward length; judge craft per line.

Scale for every area: 10 = as good as the best explainer channels on YouTube; 8 = clearly professional; 6 = competent
but plainly below professional; 4 = amateur with real problems; 2 = broken.

Score:
- hook: will a viewer who scrolls past keep watching after the first 10 seconds?
- story: is there a character or running example the viewer follows, and does the explanation unfold as a story with
  turns, not a list of facts?
- clarity: will a 12-year-old understand the mechanism after one viewing?
- ending: does it pay off the opening and leave the viewer with something?
- overall: how good a script is this for a top explainer channel?

Then the 3 biggest weaknesses (line | why | fix). Under 500 words. End with one line of JSON:
{"hook": n, "story": n, "clarity": n, "ending": n, "overall": n}
