MeCab and IPADIC from [mecab-wasm 1.0.3](https://github.com/itayperl/mecab-wasm).
The bundled licenses are LICENSE.mecab and LICENSE.mecab-ipadict.
Only the optional dictionary analysis worker loads these resources.

To reproduce from the npm release, run in a clean staging directory:

    npm pack mecab-wasm@1.0.3 --ignore-scripts
    tar -xzf mecab-wasm-1.0.3.tgz --strip-components 1 package/LICENSE.mecab package/LICENSE.mecab-ipadict package/lib/libmecab.data package/lib/libmecab.wasm package/lib/libmecab.js
    gzip -n -9 lib/libmecab.data lib/libmecab.wasm

Package SHA-512 (base64):
`rkRMAcC/RptH1V8YOxc5m7KKONp94mqA+1Ye8DB6cfiwrM5T7kCKwCxnM2VdgdQMia1UjGqFHcTx0VZQQUZ6Hg==`.
