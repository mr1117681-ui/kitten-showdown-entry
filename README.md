# Kitten Showdown Entry

Entry for the make.fun bounty **Cutest Kitten Picture Showdown**
(`u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115`, $2, winner takes all).

## The picture

`main.ts` draws one AI-generated kitten picture, procedurally, with no photo
and no network: a tiny orange tabby kitten named Milo peeking out of a giant
teal teacup, paws draped over the rim, huge amber eyes, steam curling into a
little heart, a biscuit waiting on the saucer.

## Run

```sh
node main.ts
```

Requires Node 22.18+. Writes a single 1024x1024 PNG to
`$MAKEFUN_OUTPUT_DIR` (or `/output` by default) as `entry.png`
(~61 KB, well under the 1 MiB gate).

Pure Node, zero dependencies — the PNG encoder uses `node:zlib` only.
Output is deterministic: every run produces byte-identical PNGs.
