---
name: review-video
description: Judge whether a simulation video would hold viewers on Shorts, TikTok and Reels. Use after building or changing a simulation, before showing or posting a video, when picking between seeds or settings, and to study someone else's video file.
---

# Review a video

You cannot play a video, so `npm run review` turns one into pictures and numbers you can take in. Your job is
to say what a stranger with a thumb on the screen would do, second by second, and what to change.

## 1. Make the review

```bash
npm run review -- maze-race --seed 5 --seed 9      # renders half-size drafts, then reviews them
npm run review -- out/maze-race/maze-race-seed5.mp4 # any video file, also one from somebody else
```

Results land in `out/review/<name>/`. For a new or changed simulation, review at least three seeds: one good seed
proves little, and `compare.jpg` shows whether the videos look alike.

## 2. Look before you read

Open the pictures in this order, and write a line or two after each one before opening the next.
Do this before reading `report.md` or the simulation's code. Knowing what a video is meant to show makes it look clearer than it is.

1. `1-opening.jpg`: From the first picture alone, what is this, and what would I be waiting for? By 1 s, has anything happened?
2. `2-timeline.jpg`: Cover the times. Can you tell early from late? Where would you leave? Name one second.
3. `3-moments.jpg`: Does movement look natural? What exactly happens in the zoomed rows? Anything that blinks, jumps or smears?
4. `4-charts.jpg`: Where do the lines cross, and where is everything flat? Does the sound change when the story does?
5. `report.md`: now check your impressions against the measurements, and explain every line under "Worth a closer look".

## 3. Judge

Answer each with a time and what you saw there. "Looks good" is not an answer.

| Question | What to look for |
|---|---|
| Stop | Does the first frame, silent and with the apps' buttons over it, already show a question? A still or empty first second costs viewers. |
| Follow | Can someone who knows nothing about algorithms tell what winning is, and who is winning, by 3 s? |
| Care | Is there something to root for, and can it be lost? |
| Doubt | Is the ending open until late? Big swings, comebacks, close calls and knockouts help. Lead changes only count when they are large enough to see. A winner who leads from halfway needs rivals who keep fighting back. |
| Pace | Does something that matters happen at least every 5 s? Movement alone does not count. |
| Feel | Do things move the way real things do? Is there enough movement, large enough to see on a phone? |
| Sound | Do sounds belong to what happens, and do they build? Would you mute it after 10 s? |
| Eyes | Any blinking, glare, or harsh colour, sustained rather than once at a knockout? |
| Payoff | Is the end bigger than what came before, and over quickly enough that the video starts again? |
| Next one | Seen after two others from the same simulation, is this a new video or the same one? |

The apps reward related things: how much of the video is watched on all three, and on Instagram also likes and
shares per person reached. So also ask who would send this to a friend, and with what words.

## 4. Give the verdict

- **Post**, **Fix first** or **Drop**, and how sure you are.
- The second where most people leave, and why.
- At most three changes, the most valuable first. Each names the simulation setting or code to change, and what the next review should show if it worked.
- What works and must survive the changes.

Rules that keep it honest:

- Compare, do not score. "Weaker than maze-race seed 9, because ..." means something; "7 out of 10" does not.
- You will be inclined to like what you or another Claude just built. Write the case for swiping away first, as strongly as the evidence allows.
- An empty "Worth a closer look" list means nothing was measured to be wrong. It does not mean the video is interesting.
- If the owner's opinion or the audience's numbers disagree with you, they are right. Add the miss to project memory, and add a check to `packages/review/src/report.ts` if it can be measured.
- Before posting, write down a prediction in project memory (which video of the batch does best, and the share watched) and check it when the numbers arrive.

## What you cannot judge this way

- Whether it is *satisfying* or catchy. You read a tune as notes on a chart; you do not hear it. Say so, and ask the owner to listen.
- Fine smoothness. Drafts run at 30 frames a second, the real video at 60.
- Taste in colour and small irritations. A few percent of the squares blinking softly can bother someone while every number looks low; check the zoomed rows.
- What is popular this week. Ask for a video file of a current hit and review it next to ours.
- Views. A new post's views mostly reflect how many people the app tried it on. Judge by the share watched.

## Known cases

Verdicts from people on earlier versions, to check your judgement against:

| Video | Verdict | What gives it away |
|---|---|---|
| marble-round | Boring, the same thing four times | No contest, and the marbles follow one path 4 s apart |
| marble-knockout, first version (`eff8659`) | Looked staged | Bounce spread above 0.4; real physics stays under 0.1 |
| marble-knockout, `rules=chase` | Great at first, later "never a huge competition" | Over 150 seeds the leader at halfway won 61%, and two marbles often left within seconds of each other. One video does not show this; many seeds do |
| marble-knockout, `rules=seats` | Not judged yet | The bounce spread reads 0.08 to 0.11 because the rocking floor moves, not because bounces are staged |
| maze-race, first version (four small panels) | Annoying beeps, generic look | 13 sounds a second, 8% of the sound sharp; tiny mazes in the timeline |
| territory-battle, first version (dark circle) | Too quick, hard on the eyes | Three times the change per second of the current one, and 1.2 to 1.8% of the screen blinking all the time |
| territory-battle, `paint=fade` | White tint on new squares still bothered the owner | Barely measurable. Visible only in the zoomed rows |

| territory-battle, `taken=open` | Fighters got stuck swapping two squares | The report names a spot that keeps switching colours for 5 to 9 s |
| Someone else's territory battle, a hit by its likes (64 s) | Popular; how long people watched is unknown | As calm as ours for 17 s and only one lead change. But it starts at once, each rival moves in its own way, an eraser wipes out land at 18 s and 32 s, the leader falls from 57% to 15% in four seconds, and beaten rivals grow back |

## A simulation that is missing its contest

Lead changes, waits and the winner come from the simulation's optional `standings(state)`. If a new simulation has
rivals or a goal, add it (see `docs/writing-a-simulation.md`); without it the report says there is no contest.
