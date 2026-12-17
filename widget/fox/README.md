# Fox art

`placeholder.svg` is a simple 16×16 fox made for this repo so the guide works
before the real art is in place.

## Adding the dani567 orange fox portraits

1. Download the free pack from itch.io (on the download page you can pick
   "No thanks, just take me to the downloads").
2. Copy the portraits you want into this folder. Four are enough, one per mood:

   | Mood       | When it shows                    |
   |------------|----------------------------------|
   | `idle`     | Following the cursor, waiting    |
   | `thinking` | Waiting for the answer           |
   | `talking`  | While the answer streams in      |
   | `happy`    | While pointing at a portfolio card |

3. List the file names in `widget/config.json` under `"fox"`, for example:

   ```json
   { "api": "", "fox": { "idle": "fox-03.png", "thinking": "fox-17.png", "talking": "fox-08.png", "happy": "fox-22.png" } }
   ```

The licence notes for the pack are kept with the project files
(`mascot/LICENSE-NOTES.md`): free for commercial use, no credit required; the
CC0 wording is in an artist comment on the itch.io page, so it is worth keeping
a screenshot of that page with the repo.
