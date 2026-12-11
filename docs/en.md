# CuboAi

Bring your **CuboAi** baby monitors into Gladys Assistant: crying, cough and temperature alerts with their photo, camera status and alerts of the day, to drive your scenes and dashboards.

> Unofficial integration: CuboAi publishes no public API. It uses the same cloud as the CuboAi mobile app, like the community Home Assistant integration it is modelled on.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **CuboAi** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration:

- **Email** and **Password**: those of your CuboAi app account. A shared (invited) account works too.
- **Two-factor code**: only if your account has two-factor sign-in. Save once: CuboAi sends you a code by SMS (or your authenticator app shows one). Enter it in this field and save again **within 3 minutes**.
- **Refresh interval**: how often the CuboAi cloud is read (60 s by default, 30 s minimum). A new alert reaches Gladys within this delay.

The **Test the connection** button signs in and tells how many cameras were found. The status at the top of the screen explains any problem (wrong password, code expected, cloud unreachable).

The session is kept in the integration's private volume, so a restart does not ask for a new code.

## Devices

Each camera of the account becomes a **CuboAi &lt;baby name&gt;** device, to add from the **Discover** tab:

| Feature                  | Content                                                                         |
| ------------------------ | ------------------------------------------------------------------------------- |
| Status                   | `online`, `offline` or `unknown`                                                |
| Last alert               | type of the latest alert: `cry`, `cough`, `temperature`... (`other` if unknown) |
| Alerts (24 h)            | number of alerts over the last 24 hours                                         |
| Temperature (last alert) | room temperature reported by the latest temperature alert (°C)                  |
| Last alert photo         | photo taken by the camera at the latest alert                                   |

## Scenes and dashboards

**Scene triggers**

- **CuboAi alert**: a baby monitor raised an alert. Filter by camera and by alert type (crying, cough, temperature, covered face, rollover, danger zone, other). The scene receives the type, the raw CuboAi type, the temperature and the time of the alert. The alerts already present when the integration starts are never replayed.
- **Baby monitor online or offline**: a camera went offline or came back. Filter by camera and by new status.

**Scene actions**

- **Refresh CuboAi**: reads the cloud right away. Returns the number of new alerts and of online cameras.
- **Read the last CuboAi alert**: for a chosen camera, returns whether there was an alert in the last 24 h, its type and how many minutes ago — for example to turn on a dim light only if the baby cried less than 5 minutes ago.

To receive the photo, use Gladys' "Send a camera image" action on the device's camera.

**Dashboard widget**

The **CuboAi baby monitor** widget shows a camera (chosen in its settings, the first one otherwise): its connection, the latest alert and how long ago, the photo of that alert, the number of alerts of the day, the temperature, the subscription, and a **Refresh** button.

## Limits

- The CuboAi cloud only gives **read** access: the night light, lullabies, live video and two-way audio use a proprietary peer-to-peer protocol the integration does not implement.
- The temperature only comes with temperature alerts (when the room leaves the range set in the app): it is not a live reading.
- Cry and cough alerts depend on the CuboAi subscription of the camera.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-cuboai/issues).
