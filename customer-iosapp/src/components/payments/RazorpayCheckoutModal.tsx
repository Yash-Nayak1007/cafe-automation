import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { Button } from '@/components/ui/Button';
import { SheetModal } from '@/components/ui/SheetModal';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { RazorpayPaymentData } from '@/types/api';

export interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutModalProps {
  visible: boolean;
  payment: RazorpayPaymentData | null;
  merchantName: string;
  description: string;
  prefill?: {
    name?: string;
    contact?: string;
  };
  onVerify: (response: RazorpaySuccessResponse) => Promise<void>;
  onFailure: (reason: string) => Promise<void>;
  onDismiss: () => void;
}

function safeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function buildRazorpayCheckoutHtml(params: {
  payment: RazorpayPaymentData;
  merchantName: string;
  description: string;
  prefill?: { name?: string; contact?: string };
}): string {
  const optionsJson = safeJsonForHtmlScript({
    key: params.payment.razorpay_key_id,
    amount: params.payment.amount,
    currency: params.payment.currency || 'INR',
    name: params.merchantName,
    description: params.description,
    order_id: params.payment.razorpay_order_id,
    prefill: {
      name: params.prefill?.name || undefined,
      contact: params.prefill?.contact || undefined,
    },
    theme: {
      color: '#9C4A11',
    },
  });

  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 0; background: #FCF9F4; color: #27160C; display: flex; align-items: center; justify-content: center; min-height: 100vh; text-align: center; padding: 24px; }
    .box { max-width: 320px; }
    h3 { margin: 0 0 8px; }
    p { margin: 0; color: #6D472C; font-size: 14px; line-height: 1.4; }
  </style>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body>
  <div class="box">
    <h3>Opening Secure Checkout…</h3>
    <p>Please wait while Razorpay loads your payment sheet.</p>
  </div>
  <script>
    (function () {
      var settled = false;
      var lastFailureReason = '';
      function post(msg) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(msg));
        }
      }
      function start() {
        if (typeof window.Razorpay !== 'function') {
          post({ type: 'sdk_error', reason: 'Unable to load Razorpay Checkout script.' });
          return;
        }
        var base = ${optionsJson};
        base.handler = function (response) {
          settled = true;
          post({ type: 'success', payload: response });
        };
        base.modal = {
          ondismiss: function () {
            if (settled) return;
            settled = true;
            if (lastFailureReason) {
              post({ type: 'failed', reason: lastFailureReason });
            } else {
              post({ type: 'dismissed' });
            }
          }
        };
        try {
          var rzp = new window.Razorpay(base);
          rzp.on('payment.failed', function (failure) {
            lastFailureReason =
              (failure && failure.error && (failure.error.description || failure.error.reason)) ||
              'Razorpay payment failed.';
          });
          rzp.open();
        } catch (err) {
          post({ type: 'sdk_error', reason: (err && err.message) || 'Failed to launch checkout.' });
        }
      }
      window.addEventListener('load', start);
    })();
  </script>
</body>
</html>`;
}

export function RazorpayCheckoutModal({
  visible,
  payment,
  merchantName,
  description,
  prefill,
  onVerify,
  onFailure,
  onDismiss,
}: RazorpayCheckoutModalProps) {
  const theme = useTheme();
  const [verifying, setVerifying] = useState(false);
  const [sdkError, setSdkError] = useState<string | null>(null);
  const handledRef = useRef(false);

  const html = useMemo(() => {
    if (!payment) return '';
    handledRef.current = false;
    return buildRazorpayCheckoutHtml({
      payment,
      merchantName,
      description,
      prefill,
    });
  }, [description, merchantName, payment, prefill]);

  const handleMessage = async (event: WebViewMessageEvent) => {
    if (handledRef.current) return;
    let msg: {
      type?: string;
      payload?: RazorpaySuccessResponse;
      reason?: string;
    };
    try {
      msg = JSON.parse(event.nativeEvent.data) as typeof msg;
    } catch {
      return;
    }

    if (msg.type === 'success' && msg.payload) {
      handledRef.current = true;
      setVerifying(true);
      try {
        await onVerify(msg.payload);
      } finally {
        setVerifying(false);
      }
      return;
    }

    if (msg.type === 'failed') {
      handledRef.current = true;
      await onFailure(msg.reason || 'Razorpay payment failed.');
      return;
    }

    if (msg.type === 'dismissed') {
      handledRef.current = true;
      onDismiss();
      return;
    }

    if (msg.type === 'sdk_error') {
      handledRef.current = true;
      setSdkError(msg.reason || 'Could not load Razorpay Checkout.');
    }
  };

  return (
    <SheetModal
      visible={visible && Boolean(payment)}
      onClose={onDismiss}
      title="Razorpay Checkout"
      subtitle={merchantName}
      scrollable={false}>
      {verifying ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[styles.statusText, { color: theme.text }]}>
            Verifying your payment…
          </Text>
        </View>
      ) : sdkError ? (
        <View style={styles.center}>
          <Text style={[styles.statusText, { color: theme.danger }]}>
            {sdkError}
          </Text>
          <Button title="Close" onPress={onDismiss} variant="outline" />
        </View>
      ) : Platform.OS === 'web' ? (
        <View style={styles.center}>
          <Text style={[styles.statusText, { color: theme.textSecondary }]}>
            Razorpay WebView Checkout is enabled on iOS devices. Use Counter Pay or test on an iPhone.
          </Text>
          <Button title="Close" onPress={onDismiss} variant="outline" />
        </View>
      ) : html ? (
        <WebView
          style={styles.webview}
          source={{ html, baseUrl: 'https://checkout.razorpay.com' }}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={['*']}
          startInLoadingState
          onMessage={(e) => {
            void handleMessage(e);
          }}
        />
      ) : null}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  webview: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  statusText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
});
