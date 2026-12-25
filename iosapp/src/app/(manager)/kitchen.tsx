import React from 'react';

import { KitchenBoardView, ScreenContainer } from '@/components';

export default function ManagerKitchenScreen() {
  return (
    <ScreenContainer
      edges={['top', 'left', 'right']}
      contentContainerStyle={{ paddingHorizontal: 0, paddingVertical: 0 }}>
      <KitchenBoardView headerPortal="manager" />
    </ScreenContainer>
  );
}
