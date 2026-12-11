# YouTube publish-pack policy (faceless, AI-assisted, educational)

YouTube rules apply worldwide. Rows were checked from the US; for another `channel.yaml` `audience.country`, re-check local rules (paid-promotion disclosure, made-for-kids law) before the first upload and note them in the channel's `playbook/publish.md`.
Checked 2026-12-10. Help Center pages show no "last updated" date unless noted. Y = read on the page; unsure = not confirmed there.

## 1. Altered/synthetic (AI) disclosure
| Rule | Detail | Source | Verified |
|---|---|---|---|
| When required | Only for realistic content: a real person saying/doing something they didn't, altered real events/places, a realistic scene that never happened, or AI music as the focus | https://support.google.com/youtube/answer/14328491 | Y |
| Not required | Unrealistic or animated content; AI help with the script, outline, title, thumbnail or infographic; captions; idea generation; beauty, colour or lighting filters; cloning your own voice for voiceover | same | Y |
| Generic TTS narrator | Not named on the page. No real person is imitated, so it falls outside the realistic test. A "Yes" answer gives an expanded-description label for "non-music AI-generated audio" | same | unsure (medium) |
| Where | YouTube Studio upload > Attributes > **AI use** Yes/No. Data API field: `status.containsSyntheticMedia` | same; https://developers.google.com/youtube/data/reference/rest/v3/videos (updated 2026-12-03) | Y |
| Label | Photorealistic content: label below the player, above the description (an overlay on Shorts). Animated or unrealistic content: in the expanded description. A label does not change reach or monetization | https://blog.youtube/news-and-events/improving-ai-labels-viewers-creators/ (2026-05-27) | Y |
| Auto-labels | Applied for YouTube GenAI tools (Veo, Dream Screen), C2PA metadata, or internal detection (from May 2026). Can be changed unless the content came from a YouTube AI tool, has C2PA metadata, or was reviewed manually | 14328491; blog above | Y |
| Not disclosing | A label may be added manually; possible removal or YPP suspension | 14328491 | Y |
| Recommendation | Answer **No** for original Remotion animation with TTS narration and no real people | inference | unsure (medium-high) |

## 2. Monetization: inauthentic content
| Rule | Detail | Source | Verified |
|---|---|---|---|
| Rename | "Repetitious" became "inauthentic content" on 2025-07-15 | https://support.google.com/youtube/answer/1311392 | Y |
| Not allowed | Content that looks made with a template; AI content from generic templates that suggests mass production; slideshows or scrolling text with minimal narrative or educational value | same | Y |
| Allowed | Using AI tools is fine if "the final product must still demonstrate your creative vision and provide educational or entertainment value"; same intro/outro is fine if the body varies | same | Y |
| AI personas | AI personas giving sensitive information (for example an AI "doctor") cannot monetize | same | Y |
| TTS | Not mentioned. Reused content bars readings of material you did not write | same | Y |

## 3. Description, hashtags, links
| Rule | Detail | Source | Verified |
|---|---|---|---|
| Length | Description max 5,000 characters; title max 100; no `<` or `>` | https://support.google.com/youtube/answer/57404 ; API ref | Y |
| Above the fold | The first lines show before "Show more", so put the summary and keywords first. The ~100-150 character figure is not stated | https://support.google.com/youtube/answer/12948449 | Y / count unsure |
| Hashtags | Up to 3 shown by the title; over 60 hashtags and all are ignored; no spaces; no misleading tags | https://support.google.com/youtube/answer/6390658 | Y |
| Links | No links to violating content (malware, phishing, porn etc.). Covers descriptions, comments, pinned comments, and URLs shown or spoken in video. Some links may be made non-clickable | https://support.google.com/youtube/answer/9054257 | Y |
| Corrections | A "Correction:" line goes after the chapters | 57404 | Y |

## 4. Chapters
| Rule | Detail | Source | Verified |
|---|---|---|---|
| Format | Timestamp + title lines in the description; the first is 0:00; at least 3; each at least 10 s; in ascending order | https://support.google.com/youtube/answer/9884579 | Y |

## 5. Tags
| Rule | Detail | Source | Verified |
|---|---|---|---|
| Limit | 500 characters total. Separators count; a tag with spaces counts +2 (quoted); tags over 100 characters are dropped. Comma handling is not stated | API ref | Y |
| Weight | "Tags play a minimal role in your video's discovery"; mainly useful for misspellings | https://support.google.com/youtube/answer/146402 | Y |

## 6. End screens and cards
| Rule | Detail | Source | Verified |
|---|---|---|---|
| End screen | Last 5-20 s; video at least 25 s; up to 4 elements (16:9): video, playlist, subscribe, channel, link (link needs YPP). Not available on made-for-kids videos | https://support.google.com/youtube/answer/6388789 | Y |
| Cards | Max 5: video, playlist, channel, link (link needs YPP). Not on made-for-kids videos | https://support.google.com/youtube/answer/6140493 | Y |

## 7. Upload form fields to set
| Field | Value for this channel | Source | Verified |
|---|---|---|---|
| Audience (COPPA) | Must choose. Adult or general education is usually "No, not made for kids"; animation alone does not make it for kids, but kid-appeal factors count | https://support.google.com/youtube/answer/9528076 | Y |
| Paid promotion | "Yes, my video includes branded content" only if sponsored (API `paidProductPlacementDetails`) | https://support.google.com/youtube/answer/154235 | Y |
| AI use (altered content) | See section 1 | 14328491 | Y |
| Other fields | Title, description, thumbnail, playlist, age restriction, chapters (auto checkbox), tags, language plus caption certification (for content never aired on US TV: "None"), recording date, license (Standard YouTube or CC), embedding, notify subscribers, category (Education adds type/level fields), comments, visibility, subtitles | 57404; API ref | Y (caption cert value unsure) |
| Pinned comment | No pinning rules found beyond the external links policy | 9054257 | unsure |

## 8. Science and health sources
| Rule | Detail | Source | Verified |
|---|---|---|---|
| Health panels | Health source panels and shelves are for accredited sources; individuals must apply. No rule to cite sources | https://support.google.com/youtube/answer/9795167 | Y |
| Misinformation | Health claims must not contradict health authorities | https://support.google.com/youtube/answer/13813322 | unsure (page not fetched) |
| Best practice | List sources in the description; corrections via the "Correction:" line | inference | unsure |
