# A1 — APK mínimo

**Estado:** Em andamento. **Checkpoint:** CPA1. **Índice:** [ANDROID](../ANDROID.md).

**Resultado:** APK de teste com o editor atual e um cliente BLE nativo, capaz de imprimir uma etiqueta 50×30 mm na B1.

**Pré-requisito:** nenhum.

## Subfases

- [x] A1.1 Projeto Capacitor 8 em `frontend/android`. (2026-12-30) Capacitor 8.7.2 e plugin BLE 8.4.0, cópia única no `npm ls`.
- [x] A1.2 Cliente BLE nativo ligado ao `printer-client.ts`, com erros em português. (2026-12-30) `tests/android-native-bluetooth.test.mjs` 5/5; `npm test` 699/699; lint, formatação e tipos sem erro. BLE real: `NOT_RUN`.
- [x] A1.3 APK de teste compilado. (2026-12-30) `npm run android:sync` em `frontend/`, depois `gradlew assembleDebug` em `frontend/android/` (JDK 21 e `ANDROID_HOME` definidos) → BUILD SUCCESSFUL, 6,4 MB.
- [ ] A1.4 App abre no emulador, o editor aparece e o botão Bluetooth fica disponível. `NOT_RUN` em 2026-12-30: emulador em uso por outra sessão.
- [ ] A1.5 Instalado no Galaxy S25 Ultra e conectado à B1.
- [ ] A1.6 Imprimir UMA etiqueta 50×30 mm, com confirmação do usuário, e conferir se saiu igual à prévia.

## Aceite (CPA1)

- Etiqueta legível no papel, confirmada pelo usuário.
- Testes do frontend passam.
- Nenhuma impressão automática.
