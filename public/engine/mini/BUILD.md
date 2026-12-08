# Floodgate mini WASM build (2026-12-08)

The corresponding source is ../source.zip (YaneuraOu master c1b80eaa09fe13d5f12b1599d1ae4d53c224de30
with the local edits listed in MICRO-WASM-BUILD.md inside it). No further source changes.
Toolchain: official Emscripten SDK 4.0.23; MSYS2 GNU make; emsdk Python.

```sh
cd source
make -j4 normal COMPILER=em++ PYTHON=python YANEURAOU_EDITION=YANEURAOU_ENGINE_SFNN_ka2_4096_8_64_progress8 TARGET_CPU=WASM EVAL_EMBEDDING=OFF
```

Outputs: source/yaneuraou.js and source/yaneuraou.wasm (copied here).
Evaluation: nn.bin from つようら王11mini (MIT); progress.bin is shared with micro (../progress.bin).
Engine options are the same as micro: EvalDir=/eval, FV_SCALE=24, USI_Hash=16, MultiPV=3, BookFile=no_book.
