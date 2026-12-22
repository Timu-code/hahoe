/**
 * Files uploaded on AI sites, by paste, drop or the site's file picker. Word, Hangul and text files are
 * masked like a paste before the page gets them: the content script reads each file itself, sends only
 * its text to the extension, and builds the masked copy from what comes back. Pictures and PDFs take
 * models to read, so the extension's offscreen document reads and paints them. Other files go to the
 * site as they are, since Hahoe cannot read them.
 */
import { extensionOf, isTextFile, maskedName, maskFile, maskName, MAX_FILE_BYTES, nameText, pagesType, textFromFile, UnreadableFile, type Unreadable } from '@hahoe/files';
import { decodeParts, encodePart, partsOf } from './base64';
import { ask, type PagesStep, type Requests } from './messages';
import type { ModelState } from './panel';

type Masked = Requests['paste']['res'];

/** Whether Hahoe masks a file, told by its name and type before it is read */
export const maskable = (file: File) =>
  READABLE.has(extensionOf(file.name)) || isTextFile(file) || /^(application\/pdf|image\/(png|jpeg|webp|bmp))$/.test(file.type);
const READABLE = new Set(['docx', 'hwpx', 'pdf', 'png', 'jpg', 'jpeg', 'webp', 'bmp']);

/** A file Hahoe should have masked and could not, so the upload is stopped */
export class UploadFailed extends Error {
  constructor(
    readonly file: string,
    readonly reason: Unreadable | 'failed' | 'download',
  ) {
    super(`Could not mask ${file}`);
  }
}

export interface Upload {
  /** The files to hand to the page, in the order they came: masked where Hahoe could */
  files: File[];
  /** The masked text of each masked file, for the preview */
  shown: { name: string; text: string; marks: [number, number][] }[];
  /** Values masked over all the files */
  count: number;
  /** 'ready', or how the model was when a file was masked without it */
  model: ModelState;
  /** Names of the files that go as they are */
  kept: string[];
  /** Pictures among the files, painted where values were found. They are shown in the preview. */
  pictures: File[];
  /** Whether values were painted over in a picture or a PDF, whose text can be misread */
  painted: boolean;
  /** Images and embedded objects left as they are inside the masked files */
  images: number;
  objects: number;
}

/** Mask the files Hahoe can read. Throws UploadFailed if one of them cannot be masked. */
/** downloading: called before the models that read pictures are downloaded, which takes a while the first time */
export async function maskUpload(files: readonly File[], mask: (text: string) => Promise<Masked>, downloading?: () => void): Promise<Upload> {
  const out: Upload = { files: [], shown: [], count: 0, model: 'ready', kept: [], pictures: [], painted: false, images: 0, objects: 0 };
  for (const file of files) {
    if (!maskable(file)) {
      out.files.push(file);
      out.kept.push(file.name);
      continue;
    }
    try {
      if (file.size > MAX_FILE_BYTES) throw new UnreadableFile('too-big');
      const doc = { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) };
      const type = pagesType(doc.bytes);
      if (type) {
        await maskPages(file, doc.bytes, type, mask, out, downloading);
        continue;
      }
      const { text } = await textFromFile(doc);
      // A file with no text is still cleaned: comments, tracked changes and properties go
      const r = text.trim() ? await mask(text) : null;
      const title = await maskTitle(file.name, r, mask);
      const masked = await maskFile({ ...doc, name: title.name }, text, r?.spans ?? []);
      out.files.push(new File([masked.bytes], masked.name, { type: file.type || masked.type, lastModified: file.lastModified }));
      out.shown.push({ name: masked.name, text: r?.masked ?? text, marks: r?.marks ?? [] });
      out.count += (r?.count ?? 0) + title.count;
      if (r && r.model !== 'ready' && out.model === 'ready') out.model = r.model;
      out.images += masked.images;
      out.objects += masked.objects;
    } catch (err) {
      if (err instanceof UploadFailed) throw err;
      if (!(err instanceof UnreadableFile)) console.error(err);
      throw new UploadFailed(file.name, err instanceof UnreadableFile ? err.reason : 'failed');
    }
  }
  return out;
}

/** The file's name with what is found in it masked, and how many values it has that the text has not */
async function maskTitle(name: string, body: Masked | null, mask: (text: string) => Promise<Masked>): Promise<{ name: string; count: number }> {
  const title = nameText(name);
  if (!title.trim()) return { name, count: 0 };
  const { spans } = await mask(title);
  const known = new Set(body?.spans.map((s) => s.tag));
  return { name: maskName(name, spans), count: spans.filter((s) => !known.has(s.tag)).length };
}

/** Has the offscreen document read a picture or a PDF and paint over what `mask` finds in its text */
async function maskPages(
  file: File,
  bytes: Uint8Array,
  type: string,
  mask: (text: string) => Promise<Masked>,
  out: Upload,
  downloading?: () => void,
): Promise<void> {
  const id = crypto.randomUUID();
  const step = (step: PagesStep) => ask({ type: 'pages', id, step });
  try {
    for (let part = 0; part < partsOf(bytes); part++) await step({ do: 'put', data: encodePart(bytes, part) });
    if ((await step({ do: 'models' })).download) downloading?.();
    const { text = '', hidden = '', attached, unreadable, failed } = await step({ do: 'read', name: file.name, fileType: type });
    if (failed) throw new UploadFailed(file.name, failed);
    if (unreadable) throw new UnreadableFile(unreadable);
    const r = text.trim() ? await mask(text) : null;
    if (r && r.model !== 'ready' && out.model === 'ready') out.model = r.model;
    const title = await maskTitle(file.name, r, mask);
    let count = r?.count ?? 0;
    // A comment or the author's name shows on no page, but would go along with the file
    if (hidden) count += (await ask({ type: 'check', text: hidden })).spans?.length ?? 0;
    if (!count && !attached && type === 'pdf') {
      // As pictures its pages would only lose: nothing in it has to go
      const name = title.count ? maskedName(title.name, (s) => s) : file.name;
      out.files.push(title.count ? new File([file], name, { type: file.type, lastModified: file.lastModified }) : file);
      out.shown.push({ name, text, marks: [] });
      out.count += title.count;
      return;
    }
    count += title.count;
    const { file: saved } = await step({ do: 'save', name: title.name, spans: r?.spans ?? [] });
    const parts: string[] = [];
    for (let part = 0; part < saved!.parts; part++) parts.push((await step({ do: 'get', part })).data!);
    // With nothing to paint the picture is drawn anew all the same, which drops where and when a photo was taken
    const same = file.type === saved!.type || type === saved!.type;
    const name = count || attached ? saved!.name : same ? file.name : file.name.replace(/(\.[^.]*)?$/, `.${extensionOf(saved!.name)}`);
    const painted = new File([decodeParts(parts)], name, { type: saved!.type, lastModified: file.lastModified });
    out.files.push(painted);
    if (type !== 'pdf') out.pictures.push(painted);
    out.shown.push({ name, text: r?.masked ?? '', marks: r?.marks ?? [] });
    out.count += count;
    out.painted ||= !!r?.count;
  } finally {
    void step({ do: 'drop' }).catch(() => {});
  }
}

/** The masked text of the files as one, each under its name, with where the placeholders are */
export function shownText(upload: Upload): { text: string; marks: [number, number][] } {
  let text = '';
  const marks: [number, number][] = [];
  for (const file of upload.shown) {
    if (text) text += '\n\n';
    text += `${file.name}\n`;
    for (const [start, end] of file.marks) marks.push([text.length + start, text.length + end]);
    text += file.text;
  }
  return { text, marks };
}

/** Why a file was not uploaded, to follow its name */
const WHY: Record<UploadFailed['reason'], string> = {
  'too-big': '50MB까지, PDF는 40쪽까지 가릴 수 있습니다. 파일을 나누거나, 가리지 않아도 되면 설정에서 자동으로 가리기를 끄고 올려 주세요.',
  broken: '파일이 손상되었거나 암호가 걸려 있어 읽지 못했습니다.',
  hwp: 'HWP 파일은 읽지 못합니다. 한글에서 HWPX로 저장해 올려 주세요.',
  doc: '예전 Word 파일(DOC)은 읽지 못합니다. Word에서 DOCX로 저장해 올려 주세요.',
  pdf: 'PDF 파일을 읽지 못했습니다.',
  unknown: '이름과 달리 읽을 수 없는 파일입니다.',
  failed: '가리는 중에 문제가 생겼습니다.',
  download: '그림과 PDF의 글자를 읽는 모델을 받지 못했습니다. 인터넷 연결을 확인하고 다시 올려 주세요.',
};

export const failedNotice = (err: UploadFailed) => `파일을 가리지 못해서 올리지 않았습니다. ${WHY[err.reason]} (${err.file})`;

/** What went as it was: whole files Hahoe cannot read, and images and objects inside masked ones */
export function keptNotice(upload: Pick<Upload, 'kept' | 'images' | 'objects'> & Partial<Pick<Upload, 'painted'>>): string {
  const parts: string[] = [];
  if (upload.kept.length) parts.push(`가리지 못하는 파일은 그대로 올렸습니다: ${upload.kept.join(', ')}.`);
  const inside = [upload.images && `그림 ${upload.images}개`, upload.objects && `삽입한 개체 ${upload.objects}개`].filter(Boolean);
  if (inside.length) parts.push(`파일 속 ${inside.join('와 ')}는 가리지 못하고 그대로 올렸습니다.`);
  if (parts.length) parts.push('그 안에 개인정보가 없는지 확인하세요.');
  if (upload.painted) parts.push('그림과 PDF의 글자는 잘못 읽을 수 있으니, 올린 파일에 남은 개인정보가 없는지 확인하세요.');
  return parts.join(' ');
}

/** The files of an upload, as a paste, drop or file picker hands them over */
export function fileList(files: readonly File[]): DataTransfer {
  const data = new DataTransfer();
  for (const file of files) data.items.add(file);
  return data;
}

/** Hand masked files to the page as a paste where the original went */
export function pasteFiles(target: EventTarget, files: readonly File[]): void {
  target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: fileList(files), bubbles: true, cancelable: true, composed: true }));
}

/** Hand masked files to the page as the drop that brought the originals, at the same place */
export function dropFiles(target: EventTarget, at: DragEvent, files: readonly File[]): void {
  const { clientX, clientY, screenX, screenY } = at;
  const init = { bubbles: true, cancelable: true, composed: true, clientX, clientY, screenX, screenY, dataTransfer: fileList(files) };
  target.dispatchEvent(new DragEvent('drop', init));
}

/**
 * Tell the page a drag of files is over, when the drop that ended it was stopped and no drop goes
 * back. Sites show a "drop here" layer while files are dragged over them, and it stays until the page
 * hears the drag end: ChatGPT and Claude take it down when a drag of files leaves, Gemini at a drop
 * with nothing in it. The drag that leaves holds one empty file, as Claude heeds it only then.
 */
export function endDrag(target: EventTarget): void {
  const leaving = new DataTransfer();
  leaving.items.add(new File([], ''));
  const init = { bubbles: true, cancelable: true, composed: true };
  target.dispatchEvent(new DragEvent('dragleave', { ...init, dataTransfer: leaving }));
  target.dispatchEvent(new DragEvent('drop', { ...init, dataTransfer: new DataTransfer() }));
}

/** Put masked files into the file input the user picked the originals with, and say it changed */
export function pickFiles(input: HTMLInputElement, files: readonly File[]): void {
  input.files = fileList(files).files;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
