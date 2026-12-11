# CuboAi

Integre sus vigilabebés **CuboAi** en Gladys Assistant: alertas de llanto, tos y temperatura con su foto, estado de las cámaras y alertas del día, para sus escenas y paneles.

> Integración no oficial: CuboAi no publica una API pública. Usa la misma nube que la aplicación móvil CuboAi, como la integración comunitaria de Home Assistant en la que se inspira.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **CuboAi** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración:

- **Correo electrónico** y **Contraseña**: los de su cuenta de la aplicación CuboAi. Una cuenta compartida (invitada) también funciona.
- **Código de dos pasos**: solo si su cuenta tiene el inicio de sesión en dos pasos. Guarde una vez: CuboAi le envía un código por SMS (o su aplicación de autenticación muestra uno). Introdúzcalo en este campo y guarde de nuevo **en menos de 3 minutos**.
- **Intervalo de actualización**: frecuencia de lectura de la nube CuboAi (60 s por defecto, 30 s como mínimo). Una alerta nueva llega a Gladys en ese plazo.

El botón **Probar la conexión** inicia sesión e indica cuántas cámaras se encontraron. El estado en la parte superior de la pantalla explica cualquier problema (contraseña rechazada, código esperado, nube inaccesible).

La sesión se guarda en el volumen privado de la integración: un reinicio no vuelve a pedir un código.

## Dispositivos

Cada cámara de la cuenta se convierte en un dispositivo **CuboAi &lt;nombre del bebé&gt;**, que se añade desde la pestaña **Descubrir**:

| Funcionalidad            | Contenido                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------- |
| Status                   | `online` (conectada), `offline` (desconectada) o `unknown` (desconocido)                |
| Last alert               | tipo de la última alerta: `cry` (llanto), `cough` (tos), `temperature`… (`other` si no) |
| Alerts (24 h)            | número de alertas en las últimas 24 horas                                               |
| Temperature (last alert) | temperatura de la habitación según la última alerta de temperatura (°C)                 |
| Last alert photo         | foto tomada por la cámara en la última alerta                                           |

## Escenas y paneles

**Disparadores de escena**

- **Alerta CuboAi**: un vigilabebés emitió una alerta. Filtre por cámara y por tipo de alerta (llanto, tos, temperatura, cara cubierta, volteo, zona de peligro, otra). La escena recibe el tipo, el tipo CuboAi original, la temperatura y la hora de la alerta. Las alertas ya presentes al arrancar la integración nunca se vuelven a emitir.
- **Vigilabebés conectado o desconectado**: una cámara se desconectó o volvió. Filtre por cámara y por nuevo estado.

**Acciones de escena**

- **Actualizar CuboAi**: lee la nube de inmediato. Devuelve el número de alertas nuevas y de cámaras conectadas.
- **Leer la última alerta CuboAi**: para una cámara elegida, indica si hubo una alerta en las últimas 24 h, su tipo y hace cuántos minutos — por ejemplo, para encender una luz tenue solo si el bebé lloró hace menos de 5 minutos.

Para recibir la foto, use la acción de Gladys «Enviar una imagen de cámara» con la cámara del dispositivo.

**Widget del panel**

El widget **Vigilabebés CuboAi** muestra una cámara (elegida en sus ajustes, si no la primera): su conexión, la última alerta y hace cuánto, la foto de esa alerta, el número de alertas del día, la temperatura, la suscripción y un botón **Actualizar**.

## Límites

- La nube CuboAi solo da acceso de **lectura**: la luz nocturna, las canciones de cuna, el vídeo en directo y el audio bidireccional usan un protocolo entre pares propietario que la integración no implementa.
- La temperatura solo llega con las alertas de temperatura (cuando la habitación sale del rango ajustado en la aplicación): no es una medida continua.
- Las alertas de llanto y tos dependen de la suscripción CuboAi de la cámara.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-cuboai/issues).
