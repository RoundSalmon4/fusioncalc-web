# PokéRogue Fusion Calculator

A web-based fusion calculator for [PokéRogue](https://github.com/pagefaultgames/pokerogue) that combines two Pokémon and shows the fused stats, typing, damage taken and a sprite preview.

Live site: <https://roundsalmon4.github.io/fusioncalc-web/>

## Features

- Select two Pokémon and fuse them: each fused stat is the average of the two, rounded up
- Fused typing: first type from Pokémon 1, extra type from the sacrifice, same as the in-game DNA Splicer
- Palette-based fused sprite preview that remaps the primary sprite colors toward the sacrifice sprite palette, with a CSS tint fallback
- Damage-taken tables for each panel and the fusion, with modeled type-based ability effects, passive (toggleable) and Tera applied
- Ability effect summaries for active and passive abilities, including notes for conditional abilities that are not modeled in the type table
- Tera Type selectors for either Pokémon and for the fusion
- Active ability and nature pickers (natures are shown for reference only, not applied to stats)
- Wonder Guard handled like in game: base HP shown as-is with a "(Max HP: 1)" note
- Flip Stat Challenge mode (HP↔Speed, Atk↔Sp.Def, Def↔Sp.Atk)
- Inverse Battle mode
- Filter Pokémon by generation, type (mono/dual/either), stats, and damage taken from a type
- Sort by ID, BST, name, or any individual stat
- Click a name in an evolution line to jump straight to that Pokémon
- Display options to hide any panel section you don't care about
- Shareable fusion links and a Copy Link button for the current setup
- Open either Pokémon in the Stats Calculator with its current nature preselected
- Interface localization for English, French, German, and Spanish

## Limitations

- Damage tables model type matchups and the ability effects implemented in `website/script.js`. Category-based reductions are approximated as general reductions, and conditional or move-dependent effects such as full-HP reductions, contact modifiers, weather, held items, and movepools are not modeled.
- Natures are displayed for reference only and are not applied to stats.
- Fused sprites approximate the in-game palette transfer using the primary sprite and the sacrifice sprite palette, with a CSS tint fallback when canvas pixel access is unavailable.
- Interface labels are localized, but Pokémon, ability, nature, and type names from the bundled data remain English.

## Usage

Visit the live site, or open `index.html` straight from the repo in a browser. No build step or server is required.

The app loads Pokémon data from `website/pokemon_data.js` and sprites from `website/images/`. Both are refreshed automatically by a daily GitHub Actions run against PokeRogue-Dex, and the source commit is recorded in `data_version.txt`.

## Development

Run the local preview with:

```bash
npx http-server
```

Run the regression and data integrity tests with:

```bash
npm test
```

## Data Source

Stats, types, abilities, passives, evolution data, and sprites come from [PokeRogue-Dex](https://github.com/Sandstormer/PokeRogue-Dex) (PokeRogue SearchDex), which is generated from the PokéRogue game source. Evolution eligibility metadata (`canEvolve`) is generated from [pagefaultgames/pokerogue](https://github.com/pagefaultgames/pokerogue) (`beta`) during the data sync. The [Stats Calculator](https://github.com/RoundSalmon4/pokestatscalc-web) mirrors these generated files from this repository's `main` branch, so both sites use the same data snapshot. See [NOTICE.md](NOTICE.md) for licensing details.

## Technologies

- HTML5
- CSS3
- JavaScript (Vanilla)

## License

The calculator code in this repository is BSD 3-Clause, see [LICENSE](LICENSE). It is based on [Scarecrow-g59/pokerogue-fusion](https://github.com/Scarecrow-g59/pokerogue-fusion).

Bundled sprites in `website/images/` come from PokéRogue via PokeRogue-Dex and are licensed CC BY-NC-SA 4.0 to the extent the assets are licensable. Generated data in `pokemon_data.csv` and `website/pokemon_data.js` derives from PokeRogue-Dex and is licensed AGPL-3.0. See [NOTICE.md](NOTICE.md) for full attribution, upstream links, and license details. The corresponding source for the generated data is this repository plus the upstream files fetched by `.github/workflows/update-data.yml`, pinned in `data_version.txt`.
