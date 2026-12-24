import React from 'react';

import { RoleOverviewCard } from '@/components';

export default function StallHomeScreen() {
  return (
    <RoleOverviewCard
      portal="stall"
      upcomingFeatures={[
        'Single simple screen for active stall orders (Pending / Preparing / Ready)',
        '4-digit pickup token verification & counter cash collection',
        'One-tap handover + stall Open/Closed toggle',
      ]}
    />
  );
}
