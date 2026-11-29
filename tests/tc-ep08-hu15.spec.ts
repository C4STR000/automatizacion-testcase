// ============================================================================
// TC-EP08-HU4-15: Verificar que los enlaces de las secciones principales
// redirijan correctamente en los navegadores compatibles (Firefox y Chrome).
//
// Qué hace este script, en resumen:
//   1. Inicia sesión en el portal UMSSPIRA.
//   2. Recorre las secciones en un orden fijo (ver PLAN).
//   3. En cada apartado comprueba que exista, que lleve a la URL esperada
//      y que la página cargue sin errores (404, página vacía, vuelta al login).
//   4. Muestra el resultado por terminal y una tabla resumen al final.
// ============================================================================

import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';

// --- Configuración ----------------------------------------------------------

// Datos de acceso del usuario de prueba (precondición: usuario registrado).
const EMAIL = 'titulado@umss.edu.bo';
const PASS = 'titulado1234';

// Pausas (en milisegundos) para poder ver cada pantalla durante la exposición.
const PAUSA = 3000; // tiempo que se queda en cada página visitada
const PAUSA_MENU = 1200; // tiempo que se ve abierto cada menú desplegable

// Si es true, marca "Recordar mi sesión en este equipo" al iniciar sesión.
const RECORDAR_SESION = false;

// --- Plan de navegación -----------------------------------------------------

// Un apartado a visitar: su texto exacto en el menú y (opcional) la URL esperada.
type Item = { nombre: string; url?: RegExp };

// Una sección del portal. Si tiene "trigger", sus apartados están dentro de un
// menú desplegable que hay que abrir primero. "especial" marca los casos que
// necesitan lógica propia (bandeja de mensajes y sitio web institucional).
type Grupo = { titulo: string; trigger?: RegExp; items?: Item[]; especial?: 'mensajes' | 'sitio' };

// Orden en que se revisan las secciones. Para agregar o quitar apartados,
// solo se modifica esta lista.
const PLAN: Grupo[] = [
  { titulo: 'Inicio', items: [{ nombre: 'Inicio', url: /\/portal\/?$/ }] },
  {
    titulo: 'Directorio',
    trigger: /directorio/i,
    items: [
      { nombre: 'Mi perfil profesional', url: /\/profile\/?$/ },
      { nombre: 'Mis registros', url: /\/profile\/records/ },
      { nombre: 'Completar mi perfil', url: /\/profile\/completar/ },
      { nombre: 'Mi afinidad profesional', url: /\/afinidad/ },
    ],
  },
  { titulo: 'Bolsa de trabajo', items: [{ nombre: 'Bolsa de trabajo', url: /\/job-postings/ }] },
  {
    titulo: 'Mentorías',
    trigger: /mentor/i,
    items: [
      { nombre: 'Explorar mentores', url: /\/mentorship\/?$/ },
      { nombre: 'Mi perfil', url: /\/mentorship\/profile\/?$/ },
      { nombre: 'Información', url: /\/mentorship\/profile\/information/ },
      { nombre: 'Áreas', url: /\/mentorship\/profile\/areas/ },
      { nombre: 'Intereses' },
      { nombre: 'Disponibilidad' },
      { nombre: 'Mis solicitudes' },
      { nombre: 'Solicitudes recibidas' },
    ],
  },
  { titulo: 'Eventos', items: [{ nombre: 'Eventos', url: /\/portal\/eventos/ }] },
  { titulo: 'Mensajes', especial: 'mensajes' },
  {
    titulo: 'Perfil de usuario',
    trigger: /titulado/i, // el botón del avatar muestra el nombre del usuario
    items: [
      // Ya se revisa en Directorio: el script lo detecta y lo omite.
      { nombre: 'Mi perfil profesional', url: /\/profile\/?$/ },
      { nombre: 'Mis certificados' },
      { nombre: 'Mis postulaciones', url: /\/my-applications/ },
      { nombre: 'Encuesta de empleabilidad' },
    ],
  },
  { titulo: 'Sitio web', especial: 'sitio' },
];

// Textos que indican que la página cargó con error.
const ERROR_TEXT = /\b404\b|p[aá]gina no encontrada|page not found|cannot get/i;

// Selector de los botones de la barra superior que abren menús desplegables
// (Directorio, Mentorías, mensajes, notificaciones, usuario).
const TRIG = ['header', 'nav']
  .map(r => `${r} :is(button, [role="button"], [aria-haspopup], [aria-expanded], a:not([href]), a[href="#"]):visible`)
  .join(', ');

// --- Tipos y contadores de diagnóstico --------------------------------------

// Resultado de visitar un apartado: si existe, a qué ruta llegó y qué problemas hubo.
type Res = { existe: boolean; href: string; problems: string[] };

// Una fila de la tabla resumen que se imprime al final.
type Row = { seccion: string; destino: string; existe: string; resultado: string; detalle: string };

// Sirven para diagnosticar si el portal cierra la sesión:
// recargas completas de página y respuestas 401/403 del servidor.
let cargas = 0;
let authErrors: string[] = [];

// --- Funciones auxiliares ---------------------------------------------------

// Paso previo del test case: iniciar sesión en el portal.
async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Correo electrónico *' }).fill(EMAIL);
  await page.getByRole('textbox', { name: 'Contraseña *' }).fill(PASS);
  if (RECORDAR_SESION) await page.getByLabel(/recordar mi sesi/i).check();
  await page.getByRole('button', { name: /Ingresar al Portal/i }).click();
  await expect(page).toHaveURL(/\/portal/, { timeout: 20000 });
  await page.waitForLoadState('networkidle').catch(() => {});
  // Espera a que el menú termine de dibujarse (Chrome tarda más que Firefox).
  await expect(
    page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Inicio' }),
  ).toBeVisible({ timeout: 20000 });
}

// Devuelve dónde guarda el portal la sesión (solo los nombres, no los valores).
async function estadoSesion(page: Page) {
  const ls = await page.evaluate(() => Object.keys(localStorage)).catch(() => []);
  const ss = await page.evaluate(() => Object.keys(sessionStorage)).catch(() => []);
  const ck = (await page.context().cookies()).map(c => c.name);
  return { localStorage: ls, sessionStorage: ss, cookies: ck };
}

// Error que se lanza si el portal devuelve al login. Detiene el recorrido en
// lugar de volver a iniciar sesión, para no activar el bloqueo por intentos.
const sesionPerdida = () =>
  new Error(`SESION_PERDIDA: el portal volvió a /login (recargas completas: ${cargas}; respuestas 401/403: ${authErrors.length})`);

// Cierra cualquier menú desplegable abierto para empezar cada paso desde cero.
async function cerrarMenus(page: Page) {
  for (let i = 0; i < 3; i++) {
    const abiertos = page.locator('[aria-expanded="true"]:visible');
    if ((await abiertos.count()) === 0) break;
    await abiertos.first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
  await page.keyboard.press('Escape');
  await page.mouse.move(5, 400); // saca el mouse de los menús que se abren al pasar encima
  await page.waitForTimeout(200);
}

// Se asegura de que la barra de navegación esté visible antes de cada paso.
// Si no lo está, vuelve atrás o al inicio, sin recargar ni volver a iniciar sesión.
async function asegurarBarra(page: Page) {
  const hayBarra = async () => (await page.locator('header:visible, nav:visible').count()) > 0;
  if (await hayBarra()) return;
  await page.goBack().catch(() => {});
  await page.waitForLoadState('domcontentloaded');
  if (/\/login/i.test(page.url())) throw sesionPerdida();
  if (await hayBarra()) return;
  const inicio = page.locator('a[href="/portal"]:visible').first();
  if (await inicio.isVisible().catch(() => false)) {
    await inicio.click();
    await page.waitForLoadState('domcontentloaded');
  }
  if (!(await hayBarra())) throw new Error(`barra de navegación no visible en ${page.url()}`);
}

// Escapa caracteres especiales para usar un texto dentro de una expresión regular.
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Busca un enlace (o ítem de menú) visible por su texto exacto.
function itemLocator(page: Page, nombre: string) {
  const re = new RegExp(`^\\s*${escapar(nombre)}\\s*$`, 'i');
  return page
    .getByRole('link', { name: re })
    .or(page.getByRole('menuitem', { name: re }))
    .filter({ visible: true })
    .first();
}

// Comprueba la página a la que se llegó después de hacer clic.
// Devuelve la lista de problemas encontrados (vacía = todo correcto).
async function verificar(page: Page, urlEsperada?: RegExp) {
  // La app cambia la URL unos milisegundos después del clic: se espera a que coincida.
  if (urlEsperada) await expect(page).toHaveURL(urlEsperada, { timeout: 10000 }).catch(() => {});
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle').catch(() => {});
  const url = page.url();
  if (/\/login/i.test(url)) throw sesionPerdida();
  const body = (await page.locator('body').innerText().catch(() => '')) || '';
  const problems: string[] = [];
  if (ERROR_TEXT.test(body)) problems.push('texto de error/404');
  if (body.trim().length < 20) problems.push('página vacía');
  if (urlEsperada && !urlEsperada.test(url)) problems.push(`URL final ${url}`);
  await page.waitForTimeout(PAUSA); // pausa para que se vea la página en la exposición
  return problems;
}

// Visita un apartado: abre su menú si lo tiene, hace clic y verifica el destino.
async function visitar(page: Page, g: Grupo, item: Item): Promise<Res> {
  await asegurarBarra(page);
  await cerrarMenus(page);
  if (g.trigger) {
    // Abre el menú desplegable (Directorio, Mentorías o usuario).
    const t = page.locator(TRIG).filter({ hasText: g.trigger }).first();
    if (!(await t.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false))) {
      return { existe: false, href: '-', problems: [`no existe el menú "${g.titulo}"`] };
    }
    await t.click();
    await page.waitForTimeout(PAUSA_MENU);
  }
  // Verifica que el enlace exista y esté visible.
  const link = itemLocator(page, item.nombre);
  if (!(await link.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false))) {
    return { existe: false, href: '-', problems: ['no existe o no está visible'] };
  }
  const antes = page.url();
  await link.click();
  // Espera a que la URL cambie, para no leer la de la página anterior.
  await page.waitForURL(u => u.href !== antes, { timeout: 8000 }).catch(() => {});
  const problems = await verificar(page, item.url);
  return { existe: true, href: new URL(page.url()).pathname, problems };
}

// Caso especial: la bandeja de mensajes. Abre el ícono y entra a "Ver todos los mensajes".
async function pasoMensajes(page: Page): Promise<Res> {
  await asegurarBarra(page);
  await cerrarMenus(page);
  const verTodos = page
    .getByRole('link', { name: /ver todos los mensajes/i })
    .or(page.getByRole('button', { name: /ver todos los mensajes/i }))
    .or(page.getByText(/ver todos los mensajes/i))
    .filter({ visible: true })
    .first();

  // Busca el ícono de mensajes entre los botones de la barra: primero los que
  // dicen "mensaje" en su etiqueta, luego los que solo tienen ícono.
  const n = await page.locator(TRIG).count();
  const conLabel: number[] = [];
  const soloIcono: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = page.locator(TRIG).nth(i);
    const txt = ((await t.innerText().catch(() => '')) || '').trim();
    const lbl = (await t.getAttribute('aria-label').catch(() => '')) || (await t.getAttribute('title').catch(() => '')) || '';
    if (/mensaj/i.test(lbl)) conLabel.push(i);
    else if (!txt && !/notific|campana|bell/i.test(lbl)) soloIcono.push(i);
  }

  // Prueba cada candidato hasta que aparezca "Ver todos los mensajes".
  for (const i of [...conLabel, ...soloIcono]) {
    await cerrarMenus(page);
    await page.locator(TRIG).nth(i).click().catch(() => {});
    await page.waitForTimeout(PAUSA_MENU);
    if (await verTodos.isVisible().catch(() => false)) {
      await page.waitForTimeout(PAUSA_MENU);
      await verTodos.click();
      const problems = await verificar(page, /\/portal\/mensajes/);
      return { existe: true, href: new URL(page.url()).pathname, problems };
    }
  }
  return { existe: false, href: '-', problems: ['no se encontró la bandeja con "Ver todos los mensajes"'] };
}

// Caso especial: sitio web institucional. Si no hay un enlace en pantalla,
// entra directamente por URL (se deja al final porque recarga la página).
async function pasoSitioWeb(page: Page): Promise<Res> {
  const enlace = page.locator('a[href*="institucional"]:visible').first();
  if (await enlace.isVisible().catch(() => false)) {
    await enlace.click();
  } else {
    await page.goto('/portal/institucional');
  }
  const problems = await verificar(page, /\/portal\/institucional/);
  return { existe: true, href: new URL(page.url()).pathname, problems };
}

// --- Test principal ---------------------------------------------------------

test('TC-EP08-HU4-15: verificar enlaces de secciones principales', async ({ page, browserName }) => {
  test.setTimeout(900000); // el recorrido es lento a propósito (pausas para exponer)

  // Registra errores de JavaScript de la página y los indicadores de sesión.
  const jsErrors: string[] = [];
  cargas = 0;
  authErrors = [];
  page.on('pageerror', e => jsErrors.push(e.message));
  page.on('load', () => cargas++);
  page.on('response', r => {
    if ([401, 403].includes(r.status())) authErrors.push(`${r.status()} ${r.url()}`);
  });

  // Paso previo: iniciar sesión y mostrar dónde guarda el portal la sesión.
  await login(page);
  await page.waitForTimeout(2000);
  cargas = 0;
  authErrors = [];
  console.log(`\n[${browserName}] Sesión guardada en:`, await estadoSesion(page));

  // Guarda el HTML de la barra de navegación y muestra su estructura.
  const barra = page.locator('header, nav').first();
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync(`test-results/barra-${browserName}.html`, await barra.evaluate(e => e.outerHTML).catch(() => ''));
  console.log('Barra de navegación:\n' + (await barra.ariaSnapshot().catch(() => '(sin header/nav)')));

  const rows: Row[] = []; // filas de la tabla resumen
  const visitados = new Set<string>(); // apartados ya revisados (para no repetirlos)
  let perdida = false; // true si el portal devolvió al login

  // Ejecuta un apartado, captura su resultado y lo registra en terminal y tabla.
  const correr = async (seccion: string, nombre: string, fn: () => Promise<Res>, clave?: string) => {
    const etiqueta = seccion === nombre ? seccion : `${seccion} › ${nombre}`;

    // Apartado ya revisado antes (ej. "Mi perfil profesional"): se omite.
    if (clave && visitados.has(clave)) {
      console.log(`↪ ${etiqueta}: ya revisado, se omite`);
      rows.push({ seccion: etiqueta, destino: '-', existe: 'SI', resultado: 'YA REVISADO', detalle: '' });
      return;
    }
    // Si se perdió la sesión, los apartados restantes quedan sin probar.
    if (perdida) {
      rows.push({ seccion: etiqueta, destino: '-', existe: '?', resultado: 'NO PROBADO', detalle: 'se perdió la sesión antes' });
      return;
    }

    let r: Res;
    try {
      r = await fn();
    } catch (e: any) {
      // Cualquier excepción se convierte en un problema del apartado.
      const msg = String(e.message).split('\n')[0];
      r = { existe: true, href: '-', problems: [msg] };
      if (msg.startsWith('SESION_PERDIDA')) {
        perdida = true;
        console.log('Estado al perder la sesión:', await estadoSesion(page));
        console.log('Respuestas 401/403:', authErrors);
      }
    }

    // Registra el resultado: ✅ si no hubo problemas, ❌ si los hubo.
    const ok = r.problems.length === 0;
    if (clave && r.existe) visitados.add(clave);
    console.log(`${ok ? '✅' : '❌'} ${etiqueta} -> ${r.href}${ok ? '' : '  [' + r.problems.join('; ') + ']'}`);
    rows.push({
      seccion: etiqueta,
      destino: r.href,
      existe: r.existe ? 'SI' : 'NO',
      resultado: ok ? 'OK' : 'FALLA',
      detalle: r.problems.join('; '),
    });
  };

  // Recorre el PLAN en orden: secciones normales, mensajes y sitio web.
  for (const g of PLAN) {
    if (g.especial === 'mensajes') {
      await correr(g.titulo, 'Ver todos los mensajes', () => pasoMensajes(page));
    } else if (g.especial === 'sitio') {
      await correr(g.titulo, g.titulo, () => pasoSitioWeb(page));
    } else {
      for (const it of g.items!) await correr(g.titulo, it.nombre, () => visitar(page, g, it), it.nombre);
    }
  }

  // Tabla resumen con el resultado de cada apartado.
  console.log(`\n===== RESUMEN [${browserName}] =====`);
  console.table(rows);
  if (jsErrors.length) console.log('Errores JS detectados:', jsErrors);

  // Resultado esperado final: ningún apartado con falla ni sin probar.
  const fallas = rows.filter(r => r.resultado === 'FALLA' || r.resultado === 'NO PROBADO');
  expect(fallas, `Secciones con falla:\n${fallas.map(f => `- ${f.seccion}: ${f.detalle}`).join('\n')}`).toEqual([]);
});