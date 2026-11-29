import { test, expect, Page } from '@playwright/test';

// ============================================================================
// 1. Configuración, credenciales y criterios de validación
// ============================================================================
const BASE = 'https://umsspira-sooty.vercel.app';
const EMAIL = 'titulado@umss.edu.bo';
const PASS = 'titulado1234';

// Secciones obligatorias que deben estar presentes en la navegación del portal
const EXPECTED = [
  { nombre: 'Bolsa de trabajo', re: /bolsa de trabajo/i },
  { nombre: 'Eventos', re: /eventos/i },
  { nombre: 'Sitio web', re: /sitio web/i },
  { nombre: 'Mensajes', re: /mensajes/i },
];

// Patrones para omitir enlaces de cierre de sesión y detectar errores visibles en pantalla
const IGNORE = /cerrar sesi[oó]n|salir|logout/i;
const ERROR_TEXT = /\b404\b|p[aá]gina no encontrada|page not found|cannot get/i;

// Estructura de cada fila del reporte resumen que se imprime al final del test
type Row = { seccion: string; href: string; existe: string; resultado: string; detalle: string };

// ============================================================================
// 2. Inicio de sesión en el portal
// ============================================================================
async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Correo electrónico *' }).fill(EMAIL);
  await page.getByRole('textbox', { name: 'Contraseña *' }).fill(PASS);
  await page.getByRole('button', { name: /Ingresar al Portal/i }).click();

  // Confirma la redirección al portal autenticado y espera a que estabilice la red
  await expect(page).toHaveURL(/\/portal/, { timeout: 20000 });
  await page.waitForLoadState('networkidle').catch(() => {});
}

// ============================================================================
// 3. Recolección y filtrado de enlaces de navegación
// ============================================================================
async function collectLinks(page: Page) {
  // Prioriza enlaces dentro de contenedores de navegación; si no hay, toma todos los del documento
  let sel = 'nav a[href], aside a[href], header a[href]';
  if ((await page.locator(sel).count()) === 0) sel = 'a[href]';

  const raw = await page.$$eval(sel, as =>
    as.map(a => ({
      nombre: (a.textContent || a.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' '),
      href: a.getAttribute('href') || '',
      blank: a.getAttribute('target') === '_blank',
    })),
  );

  // Descarta anclas internas, protocolos no navegables, botones de salida y duplicados por href
  const seen = new Set<string>();
  return raw.filter(l => {
    if (!l.href || /^(#|mailto:|tel:|javascript:)/i.test(l.href) || IGNORE.test(l.nombre)) return false;
    const key = l.href;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ============================================================================
// 4. Validación individual de cada enlace (navegación, estado HTTP y contenido)
// ============================================================================
async function checkLink(page: Page, l: { nombre: string; href: string; blank: boolean }) {
  // Regresa al punto de partida (/portal) para probar cada enlace de forma aislada
  await page.goto('/portal');
  await page.waitForLoadState('domcontentloaded');
  const link = page.locator(`a[href="${l.href}"]`).first();
  const external = /^https?:\/\//i.test(l.href) && !l.href.startsWith(BASE);

  let target: Page = page;
  let status: number | null = null;

  // Si abre en pestaña nueva o es externo, captura el popup; si es interno, escucha la respuesta HTTP
  if (external || l.blank) {
    const popupP = page.context().waitForEvent('page', { timeout: 8000 }).catch(() => null);
    await link.click();
    const popup = await popupP;
    if (popup) target = popup;
  } else {
    const respP = page.waitForResponse(r => r.request().isNavigationRequest(), { timeout: 8000 }).catch(() => null);
    await link.click();
    const resp = await respP;
    status = resp ? resp.status() : null;
  }

  await target.waitForLoadState('domcontentloaded');
  await target.waitForLoadState('networkidle').catch(() => {});

  // Evalúa posibles fallas en la página de destino
  const url = target.url();
  const body = (await target.locator('body').innerText().catch(() => '')) || '';
  const problems: string[] = [];
  if (status && status >= 400) problems.push(`HTTP ${status}`);
  if (/\/login/i.test(url) && !/login/i.test(l.href)) problems.push('redirige a /login');
  if (ERROR_TEXT.test(body)) problems.push('texto de error/404');
  if (body.trim().length < 20) problems.push('página vacía');
  if (!external && !l.blank && !l.href.startsWith('/#')) {
    const path = l.href.startsWith('http') ? new URL(l.href).pathname : l.href.split(/[?#]/)[0];
    if (path && path !== '/' && !url.includes(path)) problems.push(`URL final ${url}`);
  }

  // Cierra la pestaña emergente si se abrió una nueva para no acumular ventanas
  if (target !== page) await target.close();
  return problems;
}

// ============================================================================
// 5. Caso de prueba principal: TC-EP08-HU4-15
// ============================================================================
test('TC-EP08-HU4-15: verificar enlaces de secciones principales', async ({ page, browserName }) => {
  // Extiende el timeout a 3 minutos porque recorre secuencialmente todos los enlaces del portal
  test.setTimeout(180000);

  // Registra errores de JavaScript no controlados ocurridos durante la ejecución
  const jsErrors: string[] = [];
  page.on('pageerror', e => jsErrors.push(e.message));

  // Paso 1: Autenticarse y obtener los enlaces visibles en el portal
  await login(page);
  const links = await collectLinks(page);
  console.log(`\n[${browserName}] Enlaces encontrados en el portal: ${links.length}`);
  expect(links.length, 'No se encontraron enlaces de navegación').toBeGreaterThan(0);

  const rows: Row[] = [];

  // Paso 2: Verificar que existan las secciones principales esperadas
  for (const exp of EXPECTED) {
    const found = links.find(l => exp.re.test(l.nombre) || exp.re.test(l.href));
    if (!found) {
      rows.push({ seccion: exp.nombre, href: '-', existe: 'NO', resultado: 'FALLA', detalle: 'No existe el enlace en el portal' });
      console.log(`❌ ${exp.nombre}: NO DISPONIBLE`);
    } else {
      console.log(`✅ ${exp.nombre}: disponible (${found.href})`);
    }
  }

  // Paso 3: Navegar y validar cada enlace recolectado uno por uno
  for (const l of links) {
    let problems: string[];
    try {
      problems = await checkLink(page, l);
    } catch (e: any) {
      problems = [`excepción: ${String(e.message).split('\n')[0]}`];
    }
    const ok = problems.length === 0;
    console.log(`${ok ? '✅' : '❌'} ${l.nombre || '(sin texto)'} -> ${l.href}${ok ? '' : '  [' + problems.join('; ') + ']'}`);
    rows.push({
      seccion: l.nombre || '(sin texto)',
      href: l.href,
      existe: 'SI',
      resultado: ok ? 'OK' : 'FALLA',
      detalle: ok ? '' : problems.join('; '),
    });
  }

  // Paso 4: Imprimir tabla resumen en consola y reportar errores JS si los hubo
  console.log(`\n===== RESUMEN [${browserName}] =====`);
  console.table(rows);
  if (jsErrors.length) console.log('Errores JS detectados:', jsErrors);

  // Paso 5: Aserción final — falla la prueba si alguna sección o enlace presentó problemas
  const fallas = rows.filter(r => r.resultado === 'FALLA');
  expect(fallas, `Secciones con falla:\n${fallas.map(f => `- ${f.seccion}: ${f.detalle}`).join('\n')}`).toEqual([]);
});
