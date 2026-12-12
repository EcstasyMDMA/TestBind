# Зависимости и лицензии TestBind 0.10.47

Проверенные файлы указаны относительно `extension/` (Firefox) и `assets/` (Android). TestBind распространяет собственный код под MIT; отдельные лицензии ниже сохраняются. Этот список не является заключением об отсутствии уязвимостей.

| Компонент | Источник и версия | Как получены файлы и где искать уведомления |
|---|---|---|
| Tesseract.js | [v6.0.1, исходники](https://github.com/naptha/tesseract.js/tree/v6.0.1), [точный npm tarball](https://registry.npmjs.org/tesseract.js/-/tesseract.js-6.0.1.tgz) | `vendor/tesseract.min.js` и `vendor/worker.min.js` в точности соответствуют `package/dist` (побайтовая сверка SHA-256). Apache-2.0 в `vendor/Tesseract-LICENSE`; оригинальные два файла `*.LICENSE.txt` включены, в том числе MIT-уведомление о regenerator-runtime. |
| Tesseract.js Core | [v6.0.0, исходники](https://github.com/naptha/tesseract.js-core/tree/v6.0.0), [точный npm tarball](https://registry.npmjs.org/tesseract.js-core/-/tesseract.js-core-6.0.0.tgz) | `vendor/tesseract-core-lstm.wasm.js` в точности соответствует файлу `package/tesseract-core-lstm.wasm.js`, включая встроенный WebAssembly. Apache-2.0 в `vendor/Tesseract-Core-LICENSE`. |
| OCR, английский и русский | [eng@1.0.0](https://registry.npmjs.org/@tesseract.js-data/eng/-/eng-1.0.0.tgz) и [rus@1.0.0](https://registry.npmjs.org/@tesseract.js-data/rus/-/rus-1.0.0.tgz), [исходный tessdata_best](https://github.com/tesseract-ocr/tessdata_best) | `vendor/lang/{eng,rus}.traineddata` совпадают с распакованными файлами `package/4.0.0_best_int/*.traineddata.gz`. Apache-2.0 в `vendor/lang/LICENSE-Apache-2.0`. |
| PDF.js | [v4.10.38, исходники](https://github.com/mozilla/pdf.js/tree/v4.10.38), [точный npm tarball](https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-4.10.38.tgz) | Два модуля `vendor/pdf/legacy/build/*.min.mjs` совпадают с оригиналом в `package/legacy/build/`; поставляемые карты символов находятся в `vendor/pdf/cmaps`. Apache-2.0 `vendor/pdf/LICENSE`, отдельная лицензия карт в `vendor/pdf/cmaps/LICENSE`. |
| Hasklig | [v1.2, оригинальный дистрибутив](https://github.com/i-tu/Hasklig/releases/tag/v1.2) | Оригинальные Regular/Bold OTF, без патчей и дополнительных Nerd Fonts. Лицензия OFL 1.1 `fonts/Hasklig-OFL.md`, архив и контрольная сумма в `fonts/SOURCE.md`. |
| Спецификация MyTestX 10.2 | [исходный проект автора](https://github.com/iamschmuck/MyTestStudentX-.MTF-Decoder), [снимок, просмотренный при аудите](https://github.com/iamschmuck/MyTestStudentX-.MTF-Decoder/tree/f86984416e977c8fe13531543ac46c762c34c32f) | `mytest-mtf-v125.js` — читаемый код TestBind, использующий спецификацию; это не скомпилированный upstream-файл. Точный исходный снимок, по которому разработана адаптация, не зафиксирован. Сохранено MIT-уведомление в `vendor/MYTEST-MTF-LICENSE.txt`. Защищённые файлы не поддерживаются. |

В Android Gradle на момент выпуска кандидата явно закреплены: `com.android.application` 8.10.1 (инструмент сборки), `androidx.credentials:credentials` и `androidx.credentials:credentials-play-services-auth` 1.6.0, `com.google.android.gms:play-services-auth` 21.1.1, `com.google.android.libraries.identity.googleid:googleid` 1.2.1. Точные версии см. в `google-build/build.gradle`; транзитивные зависимости сверить по Gradle `releaseRuntimeClasspath` в AAB-кандидате.

## Контрольные суммы

SHA-256 из рабочих файлов обоих клиентов. Проверить архивы после сборки; при изменении версий повторить исходную сверку:

```text
10fff78484067759c43028a02a72d76d0b90eb17302bb23b58a9ec5410bc928b  vendor/tesseract.min.js
38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842  vendor/worker.min.js
775a35df6f2ae100e02609443e6bd5cafcd07983dd6175454ca4a432a7730687  vendor/tesseract-core-lstm.wasm.js
cdf963ced7d25a0f98901a547647b4d6e2dbe0197fd78c87a059a87b0e542fe2  vendor/tesseract.min.js.LICENSE.txt
45f54171aeaa1d10c0c1a66f374b7bba1f02472b1487fbe892eec04f840002ac  vendor/worker.min.js.LICENSE.txt
5dc5d8d640a212c9d6184921ba103b186f50e0fed9ee716c53e6b312b400d747  vendor/lang/eng.traineddata
eb9be824435f6bb0f993925acb85fd842c8418d6db7613c818e749e619a1ad6d  vendor/lang/rus.traineddata
44ec6f011027ee77791386b66c14876a5fc29e20bf0433c07c6726fff7212b72  vendor/pdf/legacy/build/pdf.min.mjs
bd88805178a26c729db8c0107a5b630cb900ec070f4d8c7529a3e45530afd41d  vendor/pdf/legacy/build/pdf.worker.min.mjs
775ac6cf0a15322d4c825346771e91634f5e9e2b462a71430d1e7485f7b145ec  fonts/Hasklig-Regular.otf
97252353be9996e75bb58f29607a81f9a7f30bd571e9e0e84ebb0e11121a5694  fonts/Hasklig-Bold.otf
```
