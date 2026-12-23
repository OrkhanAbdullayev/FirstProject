import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { color } from '@/theme';
import { Button, IconButton, SignHeader, Type } from './ui';

/** Points the camera at a boarding pass. `onCode` returns whether it could use the barcode. */
export function Scanner({ onCode, onClose }: { onCode: (text: string) => boolean; onClose: () => void }) {
  const [permission, request] = useCameraPermissions();
  // The camera keeps reporting the same barcode until it unmounts.
  const finished = useRef(false);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <View style={styles.screen}>
          <SignHeader left={<IconButton name="close" label="Close scanner" onPress={onClose} />}>
            <Type as="title">Scan boarding pass</Type>
            <Type>Point the camera at the square or striped barcode.</Type>
          </SignHeader>
          {permission?.granted ? (
            <CameraView
              style={styles.camera}
              barcodeScannerSettings={{ barcodeTypes: ['pdf417', 'aztec', 'qr', 'datamatrix'] }}
              onBarcodeScanned={({ data }) => {
                if (finished.current || !onCode(data)) return;
                finished.current = true;
                onClose();
              }}
            />
          ) : (
            <View style={styles.ask}>
              <Type tint="#FFFFFF">
                {permission && !permission.canAskAgain
                  ? 'Allow Tripboard to use the camera in your phone settings, or import a screenshot instead.'
                  : 'Tripboard needs the camera to read the barcode.'}
              </Type>
              {permission?.canAskAgain && <Button label="Continue" kind="sign" onPress={() => void request()} />}
            </View>
          )}
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  camera: { flex: 1 },
  ask: { padding: 24, gap: 18 },
});
