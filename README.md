# Scout Card Builder

Build scout-team play cards from an opponent's Hudl breakdown, then print them, show them on an iPad, or turn them into a practice script.

**Open it:** https://dutch2117-sys.github.io/scout-card-builder/ (or double-click `index.html` on your computer; it works offline).

## Weekly workflow
1. **Import scout data:** export the opponent's breakdown from Hudl (Excel or CSV) and drop it in. Match any new formation or play names once; the site remembers them.
2. **Read the report:** run/pass split, YPC, success by down & distance, hash, formations.
3. **Build cards:** one click draws their top runs in the formations they actually use, with their numbers on each card. Fix anything in the **Builder**.
4. **Practice script:** pick a rep count and click *Fill script*. Reps follow how often they really run each play.
5. **Print** (one card per page, black & white) or **Present** on the iPad (arrows or swipe).

## Your data
Cards, scripts and scout data are saved **in the browser you use** (not on GitHub). To move them to another computer or share them with another coach: **Settings > Download backup**, then **Load a backup** on the other machine. Make a backup every week.

Real Hudl files are never uploaded to this site. The only sample file here (`sample-data/FAKE-hudl-sample.csv`) is made up.

## Updating the site
After changing files, bump the `?v=1` number on the script tags in `index.html` (to `?v=2`, ...) so everyone's browser loads the new version, then push to GitHub. Pages updates in about a minute.

## Turning on GitHub Pages (one time)
Repository **Settings > Pages > Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`, Save.
