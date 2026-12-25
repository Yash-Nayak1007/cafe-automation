import React from 'react';

import { KitchenBoardView, ScreenContainer } from '@/components';

export default function KitchenBoardScreen() {
  return (
    <ScreenContainer
      edges={['top', 'left', 'right', 'bottom']}
      contentContainerStyle={{ paddingHorizontal: 0, paddingVertical: 0 }}>
      <KitchenBoardView headerPortal="kitchen" />
    </ScreenContainer>
  );
}
