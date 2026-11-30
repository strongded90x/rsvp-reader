import * as FileSystem from 'expo-file-system/legacy';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import { textToWords } from './utils';

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  isArray: (name) => ['item', 'itemref', 'rootfile'].includes(name),
});

function stripHtml(html) {
  // Убираем <script>, <style> и <head> целиком
  let s = html
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');
  // Блочные теги → двойной перенос (абзац)
  s = s.replace(/<\/(p|div|h[1-6]|li|section|article|blockquote|br\s*\/?)>/gi, '\n\n');
  s = s.replace(/<br\s*\/?>/gi, '\n\n');
  // Все остальные теги удаляем
  s = s.replace(/<[^>]+>/g, '');
  // Декодируем базовые сущности
  s = s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&hellip;/g, '…')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
  return s;
}

export async function parseEpub(path) {
  const base64 = await FileSystem.readAsStringAsync(path, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const zip = await JSZip.loadAsync(base64, { base64: true });

  // 1. META-INF/container.xml → путь к .opf
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) throw new Error('EPUB: нет META-INF/container.xml');
  const containerXml = await containerFile.async('string');
  const containerDoc = xml.parse(containerXml);
  const rootfiles = containerDoc?.container?.rootfiles?.rootfile || [];
  const opfPath = rootfiles[0]?.['@_full-path'];
  if (!opfPath) throw new Error('EPUB: не найден путь к OPF');

  // 2. Читаем OPF
  const opfFile = zip.file(opfPath);
  if (!opfFile) throw new Error(`EPUB: нет ${opfPath}`);
  const opfXml = await opfFile.async('string');
  const opfDoc = xml.parse(opfXml);

  const pkg = opfDoc.package || opfDoc['opf:package'];
  if (!pkg) throw new Error('EPUB: нет тега package');

  // Метаданные
  const metadata = pkg.metadata || {};
  const title =
    (typeof metadata['dc:title'] === 'object'
      ? metadata['dc:title']['#text']
      : metadata['dc:title']) || null;
  const authorField = metadata['dc:creator'];
  const author =
    (typeof authorField === 'object' ? authorField['#text'] : authorField) || null;

  // manifest: id → href
  const manifestItems = pkg.manifest?.item || [];
  const idToHref = {};
  for (const it of manifestItems) {
    idToHref[it['@_id']] = it['@_href'];
  }

  // spine: порядок чтения
  const spine = pkg.spine?.itemref || [];

  // Базовый путь для относительных ссылок
  const opfDir = opfPath.includes('/')
    ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1)
    : '';

  // 3. Собираем текст в нужном порядке
  let fullText = '';
  for (const item of spine) {
    const idref = item['@_idref'];
    const href = idToHref[idref];
    if (!href) continue;
    const fullPath = opfDir + href;
    const entry = zip.file(fullPath);
    if (!entry) continue;
    try {
      const html = await entry.async('string');
      fullText += stripHtml(html) + '\n\n';
    } catch (e) {
      console.warn('EPUB: не удалось прочитать', fullPath, e);
    }
  }

  const { words, paragraphBreaks } = textToWords(fullText);

  return {
    title: title?.toString().trim() || null,
    author: author?.toString().trim() || null,
    words,
    paragraphBreaks,
  };
}
