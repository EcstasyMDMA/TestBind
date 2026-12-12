# Вход в Google в Android-версии TestBind

Обычная сборка `./build.sh` работает как раньше и не показывает кнопку Google. Вариант с Google собирается отдельно, потому что AndroidX и провайдер Google Play используют AAR с манифестами и ресурсами. Даже в AndroidX-сборке без конфигурации кнопки нет.

## Конфигурация проекта

В [Google Auth Platform](https://console.cloud.google.com/auth/overview) настрой название приложения и аудиторию. Если приложение в режиме Testing, добавь нужные аккаунты в список тестировщиков. В одном проекте создай:

1. **Android OAuth client**: пакет `app.cardstest.offline`, SHA-1 **сертификата того APK, который будет установлен**.
2. **Web application OAuth client**: публичный идентификатор вида `123…-….apps.googleusercontent.com`. Он нужен Android Credential Manager как `serverClientId`. Ни клиентский секрет, ни JSON с секретом не копируй в исходники, APK или чат. Для этого локального сценария не настраивается WebView-редирект.

SHA-1 можно проверить на готовом APK через `apksigner verify --print-certs path/to/TestBind.apk`. Google Play App Signing, самоподписанная сборка и debug-ключ могут иметь разные SHA-1. Для обновления уже установленного APK одинаковы и имя пакета, и сертификат.

## Сборка

Требуются Android SDK Platform 36, Android Build Tools, JDK 17+, Gradle 8.11.1 и доступ к Google Maven / Maven Central. Запуск:

```sh
export ANDROID_HOME=/your/android/sdk
export TESTBIND_GOOGLE_WEB_CLIENT_ID='PUBLIC_WEB_CLIENT_ID.apps.googleusercontent.com'
export SIGNING_KEYSTORE=/your/private/release.keystore
export SIGNING_PASSWORD_FILE=/your/private/keystore-password-file
export SIGNING_ALIAS=cards
OUT=TestBind-Google.apk ./build-google.sh
```

В Android-сборке с настройкой появится кнопка «Аккаунт Google». Системный Credential Manager и сервисы Google Play открывают выбор аккаунта. После выбора TestBind сохраняет в приватных SharedPreferences только имя и адрес, если Google их предоставил. Они отображаются текстом во внутреннем окне TestBind; импортированные HTML-тесты этого окна и моста не получают. Приложение не извлекает, не сохраняет и не передаёт в WebView или на сервер ID-токен. Выход удаляет локальный профиль и просит системного провайдера очистить состояние входа.

Обычный вход не даёт доступа к Drive. В 0.10.36 ручное объединение через Google Drive отдельно запрашивает `drive.appdata` с помощью Android `AuthorizationClient`. Включи Drive API и настрой этот scope в том же Google Cloud проекте. Краткоживущий токен Drive нужен только для текущего действия в доверенном интерфейсе приложения и не сохраняется. Синхронизация только добавляет данные; удаления не переносятся. Для Firefox на Linux предназначен отдельный помощник с Desktop OAuth из того же проекта.

Документация: [Credential Manager и Google](https://developer.android.com/identity/sign-in/credential-manager-siwg-implementation), [пререквизиты](https://developer.android.com/identity/sign-in/credential-manager-siwg), [отдельная авторизация данных](https://developers.google.com/identity/authorization/android).
