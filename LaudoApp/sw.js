/* Service worker do app Laudo.
 * Guarda os arquivos no aparelho para o app abrir e gerar PDF sem internet.
 *
 * ATUALIZANDO O APP: se trocar qualquer arquivo (menos o index.html), aumente o número
 * abaixo (laudo-v2, laudo-v3...) antes de publicar de novo. O index.html se atualiza sozinho:
 * o app abre na hora com o que tem salvo e baixa a versão nova em segundo plano
 * (aparece na abertura seguinte).
 */
const VERSAO = 'laudo-v1';

const ARQUIVOS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'html2pdf.bundle.min.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png'
];

const INDEX = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSAO);
    // cache: 'reload' = pega do servidor, nunca de uma cópia velha do navegador
    await cache.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter((n) => n.startsWith('laudo-') && n !== VERSAO).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(abrirPagina(e));
  } else {
    e.respondWith(arquivoDoCache(req));
  }
});

// Página: responde na hora com a cópia salva e atualiza em segundo plano
async function abrirPagina(e) {
  const cache = await caches.open(VERSAO);
  const salva = await cache.match(INDEX);

  const rede = fetch(INDEX, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok && res.type === 'basic') {
      const texto = await res.clone().text();
      // só guarda se for mesmo o laudo (evita guardar página de login de wi-fi, por exemplo)
      if (texto.indexOf('id="report"') !== -1) await cache.put(INDEX, res.clone());
    }
    return res;
  }).catch(() => null);

  if (salva) {
    e.waitUntil(rede);
    return salva;
  }
  const res = await rede;
  return res || new Response(
    'Sem conexão e o app ainda não foi salvo neste aparelho. Abra uma vez com internet.',
    { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
  );
}

// Demais arquivos: do cache; se não tiver, busca na rede e guarda
async function arquivoDoCache(req) {
  const cache = await caches.open(VERSAO);
  const salvo = await cache.match(req, { ignoreSearch: true });
  if (salvo) return salvo;
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (_) {
    return new Response('', { status: 503 });
  }
}
