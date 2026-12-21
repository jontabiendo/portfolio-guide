# Fox art

The fox is from the **orange fox pixel art portraits** pack by
[dani567](https://dani567.itch.io/orange-fox-character): 50 portraits of the same fox in
different outfits, 140×140 px, each with and without a background. These four
transparent-background ones are used, one per mood, as listed in `widget/config.json` under `"fox"`:

| File               | Pack file               | Mood       | When it shows                       |
|--------------------|-------------------------|------------|-------------------------------------|
| `fox-idle.png`     | `tansparent bg30.png`   | `idle`     | Waiting in the corner               |
| `fox-thinking.png` | `tansparent bg8.png`    | `thinking` | Waiting for the answer (glasses on) |
| `fox-talking.png`  | `tansparent bg15.png`   | `talking`  | While the answer streams in         |
| `fox-happy.png`    | `tansparent bg33.png`   | `happy`    | While highlighting a project        |

The widget shows them at 72 px (60 px on phones) with smooth scaling, since the art is drawn
at 140 px and pixel-perfect scaling would drop pixels unevenly.

`placeholder.svg` is a simple fox made for this repo. It is used for any mood that
`config.json` doesn't list.

## Swapping a portrait

1. Download the pack from itch.io (on the download page you can pick
   "No thanks, just take me to the downloads").
2. Copy a transparent-background portrait into this folder under a plain name
   (no spaces), for example `fox-happy.png`.
3. Point the mood at it in `widget/config.json`.

## License

See [`LICENSE-NOTES.md`](LICENSE-NOTES.md). The portraits are not covered by the repo's MIT
license.
