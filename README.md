# CuboAi

CuboAi baby monitors in Gladys Assistant: crying, cough and temperature alerts with their photo, camera status, scene triggers and actions, and a dashboard widget. It reads the CuboAi cloud with the account of the mobile app (unofficial API).

_Babyphones CuboAi dans Gladys Assistant : alertes pleurs, toux et température avec photo, état des caméras, déclencheurs et actions de scène, widget de tableau de bord._

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-cuboai/issues).

## Install

From Gladys: **Integrations** → external integrations store → **CuboAi** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-cuboai · Open in a codespace: https://codespaces.new/prohand/gladys-cuboai

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-cuboai:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
