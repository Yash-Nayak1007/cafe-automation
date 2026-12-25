import React, { useCallback, useState } from 'react';
import {
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  type BarcodeScanningResult,
  CameraView,
  useCameraPermissions,
} from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';

import {
  Button,
  Card,
  HeaderBar,
  ScreenContainer,
  TextField,
} from '@/components';
import { Radius, Spacing } from '@/constants/theme';
import { useCart } from '@/hooks/useCart';
import { useTheme } from '@/hooks/useTheme';
import { parseCustomerQrTarget } from '@/utils/qrParser';

export default function ScanQrScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { setTableNo } = useCart();

  const [permission, requestPermission] = useCameraPermissions();
  const [torchOn, setTorchOn] = useState(false);
  const [scanLocked, setScanLocked] = useState(false);
  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const [manualInput, setManualInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      setScanLocked(false);
      setErrorMsg(null);
      return () => {
        setIsScreenFocused(false);
        setTorchOn(false);
      };
    }, []),
  );

  const navigateFromQr = useCallback(
    (rawText: string) => {
      const parsed = parseCustomerQrTarget(rawText);
      if (!parsed.valid) {
        setErrorMsg(parsed.error);
        setScanLocked(false);
        return;
      }

      setErrorMsg(null);
      if (parsed.tableNo) {
        setTableNo(parsed.tableNo);
      }
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }

      if (parsed.type === 'foodcourt') {
        router.push({
          pathname: '/foodcourt/[foodCourtId]',
          params: {
            foodCourtId: String(parsed.id),
            table: parsed.tableNo || undefined,
          },
        });
      } else {
        router.push({
          pathname: '/cafe/[cafeId]',
          params: {
            cafeId: String(parsed.id),
            table: parsed.tableNo || undefined,
            routeType: parsed.type,
          },
        });
      }
    },
    [router, setTableNo],
  );

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (scanLocked || !result.data) return;
      setScanLocked(true);
      navigateFromQr(result.data);
    },
    [navigateFromQr, scanLocked],
  );

  const handleManualSubmit = () => {
    setErrorMsg(null);
    navigateFromQr(manualInput);
  };

  return (
    <ScreenContainer scroll edges={['top', 'left', 'right']}>
      <HeaderBar
        title="Scan Table or Stall QR"
        subtitle="Point your camera at any BiteByte QR code"
      />

      <Card>
        {Platform.OS === 'web' ? (
          <View style={styles.permBox}>
            <Ionicons name="qr-code-outline" size={38} color={theme.primary} />
            <Text style={[styles.permTitle, { color: theme.text }]}>
              Camera QR Scanning Runs on iPhone
            </Text>
            <Text style={[styles.permDesc, { color: theme.textSecondary }]}>
              Paste a QR link below while previewing on web, or open this app in Expo Go on your iPhone.
            </Text>
          </View>
        ) : !permission ? (
          <View style={styles.permBox}>
            <Text style={[styles.permDesc, { color: theme.textSecondary }]}>
              Checking camera permissions…
            </Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.permBox}>
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: theme.primarySoft },
              ]}>
              <Ionicons name="camera-outline" size={28} color={theme.primary} />
            </View>
            <Text style={[styles.permTitle, { color: theme.text }]}>
              Camera Access Needed
            </Text>
            <Text style={[styles.permDesc, { color: theme.textSecondary }]}>
              Allow BiteByte Customer to use your iPhone camera to scan cafe tables, stall counters, and food court QR codes.
            </Text>
            {permission.canAskAgain ? (
              <Button
                title="Allow Camera"
                onPress={() => void requestPermission()}
                fullWidth
              />
            ) : (
              <Button
                title="Open iOS Settings"
                variant="secondary"
                onPress={() => void Linking.openSettings()}
                fullWidth
              />
            )}
          </View>
        ) : (
          <View style={styles.scannerWrap}>
            <View
              style={[
                styles.cameraFrame,
                { borderColor: theme.borderStrong },
              ]}>
              {isScreenFocused ? (
                <CameraView
                  style={styles.camera}
                  facing="back"
                  enableTorch={torchOn}
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={scanLocked ? undefined : handleBarcodeScanned}
                />
              ) : null}
              <View style={styles.reticleOverlay} pointerEvents="none">
                <View
                  style={[styles.reticleBox, { borderColor: '#FFFFFF' }]}
                />
              </View>
            </View>

            <View style={styles.cameraControls}>
              <View style={styles.flex}>
                <Button
                  title={torchOn ? 'Flash On' : 'Flash Off'}
                  size="sm"
                  variant={torchOn ? 'primary' : 'outline'}
                  onPress={() => setTorchOn((prev) => !prev)}
                  leftIcon={
                    <Ionicons
                      name={torchOn ? 'flashlight' : 'flashlight-outline'}
                      size={16}
                      color={torchOn ? '#FFFFFF' : theme.primary}
                    />
                  }
                  fullWidth
                />
              </View>
              {scanLocked ? (
                <View style={styles.flex}>
                  <Button
                    title="Scan Again"
                    size="sm"
                    variant="secondary"
                    onPress={() => {
                      setScanLocked(false);
                      setErrorMsg(null);
                    }}
                    fullWidth
                  />
                </View>
              ) : null}
            </View>
          </View>
        )}
      </Card>

      {errorMsg ? (
        <View
          style={[
            styles.errBanner,
            { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
          ]}>
          <Ionicons name="alert-circle-outline" size={18} color={theme.danger} />
          <Text style={[styles.errText, { color: theme.danger }]}>
            {errorMsg}
          </Text>
        </View>
      ) : null}

      <Card>
        <Text style={[styles.manualTitle, { color: theme.text }]}>
          Or Enter QR Link Manually
        </Text>
        <TextField
          value={manualInput}
          onChangeText={setManualInput}
          placeholder="e.g. /c/1/menu?table=T4, /s/2, or /fc/1"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={handleManualSubmit}
        />
        <Button
          title="Open Menu"
          variant="secondary"
          onPress={handleManualSubmit}
          disabled={!manualInput.trim()}
          fullWidth
        />
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  permBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.md,
  },
  iconCircle: {
    width: 58,
    height: 58,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  permDesc: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 310,
  },
  scannerWrap: {
    gap: Spacing.md,
  },
  cameraFrame: {
    height: 300,
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  reticleOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticleBox: {
    width: 190,
    height: 190,
    borderWidth: 2,
    borderRadius: Radius.lg,
    backgroundColor: 'transparent',
  },
  cameraControls: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  flex: {
    flex: 1,
  },
  errBanner: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  errText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  manualTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
});
