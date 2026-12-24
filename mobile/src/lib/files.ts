import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api, ApiError, fileRequest } from './api';
import type { TicketFile } from './types';

/** A file chosen on the phone and not yet uploaded. */
export interface LocalFile {
  uri: string;
  name: string;
}

const MAX_SIZE = 10 * 1024 * 1024;
const IMAGE_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  // Also turns iPhone HEIC photos into JPEG, which every phone can open.
  quality: 0.8,
};

export async function pickPhotos(): Promise<LocalFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ ...IMAGE_OPTIONS, allowsMultipleSelection: true });
  return named(result);
}

export async function takePhoto(): Promise<LocalFile[]> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) throw new Error('Allow Tripboard to use the camera in your phone settings.');
  return named(await ImagePicker.launchCameraAsync(IMAGE_OPTIONS));
}

const named = (result: ImagePicker.ImagePickerResult) =>
  (result.assets ?? []).map((asset) => ({ uri: asset.uri, name: asset.fileName ?? 'Photo.jpg' }));

export async function pickDocuments(): Promise<LocalFile[]> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], multiple: true });
  return (result.assets ?? []).map(({ uri, name }) => ({ uri, name }));
}

/** Lets someone choose a photo of a person and makes it small. */
export async function pickAvatar(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] });
  const photo = result.assets?.[0];
  if (!photo) return null;
  const context = ImageManipulator.manipulate(photo.uri);
  // Not every phone offers the square crop, so cut the middle out here too.
  const side = Math.min(photo.width, photo.height);
  context.crop({ originX: (photo.width - side) / 2, originY: (photo.height - side) / 2, width: side, height: side });
  context.resize({ width: 320, height: 320 });
  const image = await context.renderAsync();
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri;
}

export const uploadAvatar = async (personId: string, uri: string) =>
  api('PUT', `/people/${personId}/avatar`, await read({ uri, name: 'Photo' }));

async function read({ uri, name }: LocalFile): Promise<Uint8Array<ArrayBuffer>> {
  const bytes =
    Platform.OS === 'web'
      ? new Uint8Array(await (await fetch(uri)).arrayBuffer())
      : new Uint8Array(await new File(uri).arrayBuffer());
  if (bytes.length > MAX_SIZE) throw new ApiError(413, `${name} is larger than 10 MB`);
  return bytes;
}

export const uploadFile = async (tripId: string, itemId: string, file: LocalFile) =>
  api('POST', `/trips/${tripId}/items/${itemId}/files?name=${encodeURIComponent(file.name)}`, await read(file));

/** The text of the boarding pass barcodes in a photo. */
export const scanPhoto = async (file: LocalFile) =>
  (await api<{ codes: string[] }>('POST', '/scan', await read(file))).codes;

// ---- Copies on the phone, so that tickets open without a connection ----

const EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

const folder = () => new Directory(Paths.document, 'tickets');
const localCopy = (file: TicketFile) => new File(folder(), `${file.id}.${EXTENSIONS[file.type] ?? 'bin'}`);

export async function saveOffline(tripId: string, file: TicketFile) {
  if (Platform.OS === 'web') return;
  const target = localCopy(file);
  if (target.exists && target.size === file.size) return;
  folder().create({ intermediates: true, idempotent: true });
  const { url, headers } = fileRequest(`/trips/${tripId}/files/${file.id}`);
  await File.downloadFileAsync(url, target, { headers, idempotent: true });
}

export async function openFile(tripId: string, file: TicketFile) {
  if (Platform.OS === 'web') {
    const { url, headers } = fileRequest(`/trips/${tripId}/files/${file.id}`);
    const data = await (await fetch(url, { headers })).blob();
    window.open(URL.createObjectURL(data));
    return;
  }
  try {
    await saveOffline(tripId, file);
  } catch {
    throw new Error('This file is not saved on your phone yet. Open it once while connected.');
  }
  await File.preview(localCopy(file), { title: file.name, mimeType: file.type });
}

/** Removes the saved tickets of a trip that someone is no longer on. */
export function forgetFiles(files: TicketFile[]) {
  if (Platform.OS === 'web') return;
  for (const file of files) {
    const copy = localCopy(file);
    if (copy.exists) copy.delete();
  }
}

/** Removes every saved ticket, when someone signs out. */
export function clearFiles() {
  if (Platform.OS === 'web') return;
  const saved = folder();
  if (saved.exists) saved.delete();
}
