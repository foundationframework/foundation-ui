# Font sources

| File | Family | Version | License | Source |
| --- | --- | --- | --- | --- |
| `inter-latin-wght-normal.woff2`, `inter-latin-ext-wght-normal.woff2` | Inter (variable, wght 100–900) | 4.x via `@fontsource-variable/inter@5.3.0` | SIL OFL 1.1 (`LICENSE-Inter.txt`) | npm tarball sha256 `d26710dd38e7217484a1d47ee76c024977ec550548876f26d06ed1844af09a14` |
| `jetbrains-mono-latin-wght-normal.woff2`, `jetbrains-mono-latin-ext-wght-normal.woff2` | JetBrains Mono (variable, wght 100–800) | 2.x via `@fontsource-variable/jetbrains-mono@5.3.0` | SIL OFL 1.1 (`LICENSE-JetBrainsMono.txt`) | npm tarball sha256 `996fe6368a480c9ce15d4de22a2682b7c40b403718fee2b15e7272f244fd993f` |

The files are copied unmodified; they are already subset per Unicode range (Latin, Latin Extended)
and the stylesheet declares the matching `unicode-range`, so a page that only shows Latin-1 text
never downloads the extended subset. They are published under `@ottili/foundation-ui/fonts/` and declared by `@ottili/foundation-ui/fonts.css`.
