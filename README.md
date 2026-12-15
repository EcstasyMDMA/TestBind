# TestBind

Офлайн-тренажёр для тестов и карточек. Можно импортировать учебные материалы, собрать свой тест и повторять его на Android или в браузере.

## Скачать и установить

Сборки для Android и Chromium доступны в [бета-релизе v0.10.48](https://github.com/EcstasyMDMA/TestBind/releases/tag/v0.10.48). Расширение Firefox устанавливается из Mozilla Add-ons.

| Платформа | Установка |
| --- | --- |
| Android | Скачайте подписанный APK и откройте его на телефоне. Если TestBind уже установлен, обновите поверх старой версии, чтобы сохранить библиотеку. |
| Chromium на компьютере | Распакуйте ZIP в постоянную папку. В Chrome откройте `chrome://extensions` (в Edge — `edge://extensions`), включите режим разработчика и загрузите папку с `manifest.json`. |
| Firefox на компьютере | Откройте [TestBind в Mozilla Add-ons](https://addons.mozilla.org/addon/testbind/) и нажмите «Добавить в Firefox». |

## Исходный код

- [Android 0.10.47](android/)
- [Firefox 0.10.47](browser/firefox/) и [Chromium 0.10.48](browser/chromium/)
- [Сервис входа](auth-service/)

[Как собрать](BUILD.md) · [Как предложить исправление](CONTRIBUTING.md) · [Лицензия MIT](LICENSE)

## Что умеет TestBind

- Создавать тесты и наборы карточек, раскладывать их по папкам.
- Импортировать текст, JSON, поддерживаемые HTML-тренажёры, PDF, Word и изображения. Вопросы можно проверить в редакторе перед сохранением.
- Проходить тесты целиком или по блокам и искать по тексту вопросов.
- Делиться тестами в виде HTML для браузера или JSON для импорта в TestBind.

Для локальной работы аккаунт не нужен. Google Drive подключается отдельно для синхронизации библиотеки между устройствами.

[Политика конфиденциальности](https://wondrous-conkies-6ffcee.netlify.app/privacy.html) · [Сообщить о проблеме](https://github.com/EcstasyMDMA/TestBind/issues)
