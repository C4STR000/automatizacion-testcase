# Automatización TC-EP08-HU4-15: redirección de enlaces del portal UMSSPIRA

Prueba automatizada con Playwright que verifica que los enlaces de las secciones principales del portal existan y redirijan a su destino, sin errores de navegación, en **Mozilla Firefox** y **Google Chrome (Chromium)**.

- Frontend: https://umsspira-sooty.vercel.app/
- Backend: https://umsspira-api-py5b.onrender.com
- Usuario de prueba: `titulado@umss.edu.bo` / `titulado1234`

## Requisitos

- Node.js 20 o superior (incluye `npm`)
- Conexión a internet
- Windows 11, como indican las precondiciones del test case

## Instalación (una sola vez)

Desde la carpeta del proyecto:

```bash
npm install
npx playwright install firefox chromium
```

## Ejecución

Ejecuta Firefox y luego Chrome, uno tras otro, con la ventana visible:

```bash
npx playwright test tests/tc-ep08-hu15.spec.ts
```

Solo un navegador:

```bash
npx playwright test tests/tc-ep08-hu15.spec.ts --project=firefox
npx playwright test tests/tc-ep08-hu15.spec.ts --project=chromium
```

Cada navegador tarda cerca de 3 minutos, porque el script hace pausas para que se vea cada sección.

> No uses `npx playwright test` sin indicar el archivo: también ejecuta `tests/example.spec.ts`, que es un ejemplo de Playwright y no pertenece a este test case. Puedes borrarlo.

## Qué verifica

El script inicia sesión una sola vez por navegador y recorre las secciones en este orden:

| # | Sección | Apartados |
|---|---|---|
| 1 | Inicio | Inicio |
| 2 | Directorio | Mi perfil profesional, Mis registros, Completar mi perfil, Mi afinidad profesional |
| 3 | Bolsa de trabajo | Bolsa de trabajo |
| 4 | Mentorías | Explorar mentores, Mi perfil, Información, Áreas, Intereses, Disponibilidad, Mis solicitudes, Solicitudes recibidas |
| 5 | Eventos | Eventos |
| 6 | Mensajes | Ícono de mensajes, "Ver todos los mensajes" |
| 7 | Menú del usuario | Mis certificados, Mis postulaciones, Encuesta de empleabilidad (Mi perfil profesional ya se revisó en Directorio y se omite) |
| 8 | Sitio web | `/portal/institucional` |

Para cada apartado comprueba que:

1. El enlace existe y es visible.
2. La URL final corresponde al destino esperado (cuando se conoce).
3. No se redirige a `/login`.
4. La página no muestra errores 404 y no está vacía.

Nunca hace clic en "Cerrar sesión".

## Cómo leer el resultado

En la terminal, cada apartado aparece así:

```
✅ Directorio › Mis registros -> /profile/records
❌ Mentorías › Áreas -> -  [no existe o no está visible]
↪ Perfil de usuario › Mi perfil profesional: ya revisado, se omite
```

Al final se imprime una tabla resumen con las columnas `seccion`, `destino`, `existe`, `resultado` (`OK`, `FALLA`, `NO PROBADO` o `YA REVISADO`) y `detalle`. El test pasa solo si no hay `FALLA` ni `NO PROBADO`.

Si el portal devuelve al login, el script se detiene y marca las secciones restantes como `NO PROBADO`. No vuelve a iniciar sesión, para no activar el bloqueo por demasiados intentos.

Al iniciar, el script también imprime dónde guarda el portal la sesión y la estructura de la barra de navegación. El HTML de la barra queda en `test-results/barra-firefox.html` y `test-results/barra-chromium.html`.

## Archivos

```
playwright.config.ts          Configuración: Firefox primero, luego Chrome, 1 worker, ventana visible
tests/tc-ep08-hu15.spec.ts    El test case automatizado
tests/example.spec.ts         Ejemplo de Playwright (se puede borrar)
```

## Cómo ajustarlo

Todo está en `tests/tc-ep08-hu15.spec.ts`, al inicio del archivo:

| Qué cambiar | Dónde |
|---|---|
| Secciones y apartados a revisar, y su orden | Lista `PLAN` |
| Credenciales | `EMAIL` y `PASS` |
| Tiempo que se queda en cada pantalla | `PAUSA` (milisegundos) |
| Tiempo que se ve abierto cada menú | `PAUSA_MENU` (milisegundos) |
| Marcar "Recordar mi sesión" al iniciar | `RECORDAR_SESION = true` |

En `playwright.config.ts`, `slowMo: 700` frena cada clic y cada escritura (milisegundos). Súbelo para ir más lento, bájalo para ir más rápido.

Para agregar un apartado nuevo, añade un elemento en `items` del grupo correspondiente:

```ts
{ nombre: 'Texto exacto del enlace', url: /\/ruta-esperada/ }
```

El campo `url` es opcional. Si no lo pones, solo se verifica que la página cargue sin errores.

## Problemas frecuentes

**"Demasiados intentos. Inténtalo nuevamente más tarde"**
El portal bloqueó el login por varios intentos seguidos. Espera unos minutos y vuelve a ejecutar.

**`no existe o no está visible` en un apartado que sí existe**
El texto del enlace cambió o el portal tardó en cargar. Revisa que el nombre en `PLAN` coincida exactamente con el del menú.

**`no se encontró la bandeja con "Ver todos los mensajes"`**
Cambió el ícono o el texto de la bandeja de mensajes. Revisa `pasoMensajes` en el test.

**Error al abrir el navegador**
Ejecuta de nuevo `npx playwright install firefox chromium`.

**Quieres ver el detalle de una falla**
Playwright guarda un contexto del error en `test-results/`. Para ver el recorrido paso a paso:

```bash
npx playwright test tests/tc-ep08-hu15.spec.ts --project=firefox --trace on
npx playwright show-trace test-results/<carpeta>/trace.zip
```