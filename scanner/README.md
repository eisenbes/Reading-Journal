# Barcode reader

Reads barcodes from the camera picture on phones whose browser cannot do it by itself, such as iPhones. Nothing here is loaded until someone opens the Scan page, and phones that can read barcodes themselves never load it. Camera pictures stay on the phone.

| File | From | Licence |
| --- | --- | --- |
| `barcode-detector.js` | npm `barcode-detector` 3.2.6, `dist/iife/ponyfill.js`, unchanged | MIT, Copyright (c) Sec-ant (Ze-Zheng Wu) |
| `zxing_reader.wasm` | npm `zxing-wasm` 3.1.9, `dist/reader/zxing_reader.wasm`, unchanged | MIT, same author. Built from [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp), Apache License 2.0 |

The two versions belong together. Update both at once: `barcode-detector` names the `zxing-wasm` version it needs in its `package.json`. The full MIT licence is in `LICENSE`.
