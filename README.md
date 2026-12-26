# Pay, prove or cut?

**[Open the site](https://amanahmed1917.github.io/cbam-pay-prove-cut/)** | [try your own figures](https://amanahmed1917.github.io/cbam-pay-prove-cut/#tool) | [read the 12-page report](https://amanahmed1917.github.io/cbam-pay-prove-cut/report.pdf)

**Europe now charges for the carbon in imported steel. An Indian mill should prove its emissions first, if it sells enough steel to Europe. Then it should cut.**

The EU buyer pays the charge, but the mill's choice sets the amount. The mill can pay on the EU's default figure for India, prove its real emissions through an accredited verifier, or cut them. This project works out which comes first, and gives a mill a tool to check its own case.

![The opening page: the charge on a tonne of hot-rolled steel in 2026 and 2034, on the default and once proved](figures/home.png)

## What it found

These figures use the latest certificate price published when this was made, in December 2026: EUR 82.32, for the third quarter of 2026.

- **Doing nothing is expensive.** On the default, the charge on hot-rolled steel is EUR 278 a tonne, about half the average price at the EU border.
- **It gets worse.** At the same certificate price, the default charge reaches EUR 458 a tonne in 2034. Every result from 2027 on is provisional, because new EU figures were still due in December 2026.
- **Proving helps the example mill.** Its charge falls to EUR 70 to 113 a tonne, plus EUR 15 for the verifier on 10,000 tonnes a year.
- **The limit is tonnage.** At a fee of EUR 150,000 a year, eleven of the twelve plants need 857 to 1,570 tonnes to be sure of covering it. One needs 4,040.
- **A cut saves nothing on the charge until the mill proves.** The default is one figure for every Indian mill, so a mill's own cut is not in it.
- **Costly cuts need large sales to Europe.** At the Ministry of Steel's base cost, carbon capture needs at least 73% of output to go there. In the weaker 2026 case, no share is enough. At the best-case cost it needs 30 to 45%.
- **Check the quota too.** Beyond it, a 50% duty adds about EUR 279 a tonne on hot-rolled steel.

## The pieces

| Piece | What it is for |
|---|---|
| [The tool](https://amanahmed1917.github.io/cbam-pay-prove-cut/#tool) | Pick a plant or type your own figure. It gives a decision, the cost of each choice, and what would change the answer. It says "too close to call" when it can't tell. Nothing you type leaves the page |
| [The story](https://amanahmed1917.github.io/cbam-pay-prove-cut/#pay) | Ten short screens: pay, prove, cut, act, and the method |
| [`report/pay-prove-or-cut.pdf`](report/pay-prove-or-cut.pdf) | The argument in 12 pages, to read alone or show as slides |
| [The data](https://amanahmed1917.github.io/cbam-pay-prove-cut/data.html) | Every file to download, with its source and how it was checked |
| [`data/SOURCES.md`](data/SOURCES.md) | Link, date and checksum for every source |

## How it works

`charge per tonne = (emissions less free allowance) x certificate price`

1. `calc/cbam.py` holds the calculation. `tool/calc.js` is the same calculation for the browser. The two agree on 6,019 cases.
2. The EU's own worked example gives 3,690 certificates for 10,000 tonnes of rails. So does this calculation.
3. The site and the report take every number from `data/` through that calculation. The report stops building if a new price makes one of its titles untrue.
4. Before publishing, an automated check tried the site in Chrome: every plant, random and impossible inputs, the keyboard, touch, and widths from 320 to 2560 pixels.

## Rebuild it

You need Python 3.12 or newer (I used 3.14), [Quarto](https://quarto.org) to run the scripts, and Google Chrome.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
PYTHON=.venv/bin/python bash scripts/rebuild.sh
```

This starts from the clean tables in `data/clean/`, runs the tests, prints the report and writes the site to `_site/`. Open `_site/index.html` with a double click. If Chrome isn't in the usual place on a Mac, set `CHROME` to its path.

**A new certificate price is one new row** in `data/clean/certificate_price.csv`. Then run the same command.

The source documents are linked in `data/SOURCES.md`, not included. The clean tables hold what I took from them.

## Limits

- **The plant figures are stand-ins.** They come from India's plant list of June 2026, still a draft in December 2026. India counts electricity and some supply chain emissions. The EU counts direct emissions plus inputs. I use India's figure times 0.88 to 1.04.
- **Results from 2027 on can change.** In December 2026, new EU benchmarks and default values were still due, and later certificate prices are unknown.
- **The verifier's fee is a vendor estimate.** Ask two verifiers for a price.
- **By December 2026, I found no published figure for what each plant sells to Europe,** or for how mills and buyers share the saving. The 10,000 tonnes are an example.
- **The costs of cutting are national averages,** never a named plant's.
- **A mill that mixes steel routes gets a weighted allowance.** That is my reading, because the EU does not spell it out.
- **This is an estimate, not a filing.** It covers ordinary carbon steel only.

## Credits

By Aman Ahmed. An independent project from public sources, with no company involved. The font is IBM Plex Sans, under the SIL Open Font License.
