import React from 'react';

import { RoleOverviewCard } from '@/components';

export default function KitchenHomeScreen() {
  return (
    <RoleOverviewCard
      portal="kitchen"
      upcomingFeatures={[
        'Live kitchen queue polling every 6 seconds',
        'One-tap Start Preparing, Mark Ready & Cancel controls',
        'Quick 86 / Out-of-Stock toggles for items & add-ons',
      ]}
    />
  );
}
