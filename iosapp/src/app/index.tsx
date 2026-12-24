import React from 'react';
import { Redirect } from 'expo-router';

import {
  ErrorState,
  LoadingState,
  ScreenContainer,
} from '@/components';
import { getHomeHrefForPortal } from '@/constants/roles';
import { useAuth } from '@/hooks/useAuth';

export default function IndexGateScreen() {
  const {
    status,
    portal,
    serverWaking,
    bootstrapError,
    retryBootstrap,
    signOut,
  } = useAuth();

  if (status === 'bootstrapping') {
    return (
      <ScreenContainer>
        <LoadingState
          message="Verifying your BiteByte session…"
          serverWaking={serverWaking}
        />
      </ScreenContainer>
    );
  }

  if (status === 'connection_error') {
    return (
      <ScreenContainer scroll contentContainerStyle={{ justifyContent: 'center' }}>
        <ErrorState
          title="Server Unreachable"
          message={
            bootstrapError ||
            'Could not verify your saved session. Render may still be waking up.'
          }
          retryLabel="Retry Connection"
          onRetry={() => void retryBootstrap()}
          secondaryLabel="Sign Out & Switch Account"
          onSecondary={() => void signOut()}
        />
      </ScreenContainer>
    );
  }

  if (status === 'authenticated' && portal) {
    return <Redirect href={getHomeHrefForPortal(portal)} />;
  }

  return <Redirect href="/(auth)/login" />;
}
