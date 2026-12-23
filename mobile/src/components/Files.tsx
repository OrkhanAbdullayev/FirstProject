import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { messageOf } from '@/lib/api';
import { openFile, pickDocuments, pickPhotos, takePhoto, type LocalFile } from '@/lib/files';
import type { TicketFile } from '@/lib/types';
import { color } from '@/theme';
import { Button, ErrorNote, Icon, IconButton, Labelled, Type } from './ui';

export function FileRow({ tripId, file, onRemove }: { tripId: string; file: TicketFile; onRemove?: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const open = () => {
    setError(null);
    openFile(tripId, file).catch((e) => setError(messageOf(e)));
  };
  return (
    <View>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${file.name}`} onPress={open} style={styles.open}>
          <Icon name={file.type === 'application/pdf' ? 'file-pdf-box' : 'image-outline'} tint={color.muted} />
          <Type as="strong" numberOfLines={1} style={styles.flex}>
            {file.name}
          </Type>
          {!onRemove && <Icon name="open-in-new" size={18} tint={color.muted} />}
        </Pressable>
        {onRemove && <IconButton name="close" label={`Remove ${file.name}`} onPress={onRemove} />}
      </View>
      <ErrorNote message={error} />
    </View>
  );
}

/** Attach tickets as photos or PDFs. New files upload when the form is saved. */
export function FilesField({
  tripId,
  saved,
  onRemoveSaved,
  added,
  onAdded,
}: {
  tripId: string;
  saved: TicketFile[];
  onRemoveSaved: (id: string) => void;
  added: LocalFile[];
  onAdded: (files: LocalFile[]) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const add = (pick: () => Promise<LocalFile[]>) => async () => {
    setError(null);
    try {
      onAdded([...added, ...(await pick())]);
    } catch (e) {
      setError(messageOf(e));
    }
  };
  return (
    <Labelled label="Tickets and files">
      {saved.map((file) => (
        <FileRow key={file.id} tripId={tripId} file={file} onRemove={() => onRemoveSaved(file.id)} />
      ))}
      {added.map((file) => (
        <View key={file.uri} style={styles.row}>
          <View style={styles.open}>
            <Icon name="paperclip" tint={color.muted} />
            <Type as="strong" numberOfLines={1} style={styles.flex}>
              {file.name}
            </Type>
          </View>
          <IconButton name="close" label={`Remove ${file.name}`} onPress={() => onAdded(added.filter((f) => f !== file))} />
        </View>
      ))}
      <View style={styles.buttons}>
        <Button label="Photo" icon="image-plus" kind="plain" onPress={add(pickPhotos)} style={styles.button} />
        {Platform.OS !== 'web' && <Button label="Camera" icon="camera" kind="plain" onPress={add(takePhoto)} style={styles.button} />}
        <Button label="PDF" icon="file-plus-outline" kind="plain" onPress={add(pickDocuments)} style={styles.button} />
      </View>
      <ErrorNote message={error} />
    </Labelled>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 6, backgroundColor: color.card },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14 },
  buttons: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, paddingHorizontal: 8 },
});
