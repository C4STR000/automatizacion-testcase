# Automatización de Pruebas E2E con Playwright

Suite de pruebas automatizadas con `@playwright/test` en TypeScript para verificar los flujos y enlaces principales del portal web configurado en `playwright.config.ts`.

## Requisitos previos

- **Node.js** (versión LTS recomendada) y **npm** instalados en el sistema.
- Conexión a internet para instalar dependencias, navegadores y acceder a la URL base (`https://umsspira-sooty.vercel.app/`).

## Inicio rápido

Ejecuta los siguientes comandos desde la raíz del proyecto:

1. Instalar las dependencias de Node.js:

   ```bash
   npm install
   ```

2. Instalar los navegadores de Playwright (`chromium` y `firefox`):

   ```bash
   npx playwright install
   ```

   *(En entornos Linux/CI, usar `npx playwright install --with-deps` para incluir dependencias del sistema.)*

3. Ejecutar toda la suite de pruebas:

   ```bash
   npx playwright test
   ```

## Modos de ejecución

| Objetivo | Comando |
|---|---|
| Ejecutar el test `TC-EP08-HU4-15` (en Chrome y Firefox) | `npx playwright test tests/tc-ep08-hu15.spec.ts` |
| Ver el navegador mientras corre (modo visual) Por defecto | `npx playwright test tests/tc-ep08-hu15.spec.ts --headed` |
| Ejecutar paso a paso con interfaz interactiva | `npx playwright test tests/tc-ep08-hu15.spec.ts --ui` |
| Ejecutar solo en Chrome (`chromium`) | `npx playwright test tests/tc-ep08-hu15.spec.ts --project=chromium` |
| Ejecutar solo en Firefox (`firefox`) | `npx playwright test tests/tc-ep08-hu15.spec.ts --project=firefox` |
| Filtrar por nombre de caso de prueba | `npx playwright test -g "TC-EP08"` |
| Generar reporte HTML del test | `npx playwright test tests/tc-ep08-hu15.spec.ts --reporter=html` |
| Abrir el último reporte HTML generado | `npx playwright show-report` |

## Reporte HTML

En `playwright.config.ts` no hay un `reporter` configurado, por lo que Playwright usa `list` en consola por defecto y no crea la carpeta `playwright-report/`. Para poder usar `show-report`:

1. Ejecuta primero la prueba indicando el reporter HTML:

   ```bash
   npx playwright test tests/tc-ep08-hu15.spec.ts --reporter=html
   ```

   *(Opcional: usa `--reporter=list,html` si quieres mantener la salida en consola y generar el HTML al mismo tiempo.)*

2. Abre el reporte generado en el navegador:

   ```bash
   npx playwright show-report
   ```

## Estructura y configuración

| Archivo | Propósito |
|---|---|
| `playwright.config.ts` | Define `testDir: './tests'`, `baseURL`, trazas (`on-first-retry`) y los proyectos `chromium` y `firefox`. |
| `tests/tc-ep08-hu15.spec.ts` | Prueba principal (`TC-EP08-HU4-15`) que inicia sesión en el portal y valida sus enlaces de navegación. |
| `tests/example.spec.ts` | Archivo de prueba de ejemplo dentro del directorio configurado (`./tests`). |
| `package.json` | Declara `@playwright/test` y `@types/node` como dependencias de desarrollo. |
| `.github/workflows/playwright.yml` | Flujo de GitHub Actions que ejecuta las pruebas en cada `push` o `pull_request` hacia `main` o `master`. |

## Lista de verificación

- [ ] `npm install` finalizó sin errores y creó `node_modules`.
- [ ] `npx playwright install` descargó los navegadores requeridos.
- [ ] `npx playwright test tests/tc-ep08-hu15.spec.ts` ejecuta la prueba correctamente en Chrome (`chromium`) y Firefox (`firefox`).
