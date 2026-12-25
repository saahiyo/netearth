Official Blood packages `ui`, `abi` and `verify`, copied from https://github.com/anomalyco/blood at tag
`v0.0.23` (license: `LICENSE`). No file is modified; unused subpackages are left out.

They are workspace members because Blood 0.0.23 compiles C from fetched packages with
`-fno-gnu-inline-asm`, and `ui`'s Linux host needs inline assembly for its library records.
Paths stay under `pkg/` because the package manifests name their batches that way.
