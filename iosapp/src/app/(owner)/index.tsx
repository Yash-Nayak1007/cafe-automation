import React from 'react';

import { RoleOverviewCard } from '@/components';

export default function OwnerHomeScreen() {
  return (
    <RoleOverviewCard
      portal="owner"
      upcomingFeatures={[
        'Revenue reports, top-selling items & payment breakdowns',
        'Staff management (add, edit, role assignment & deactivate/remove)',
        'Remote monitoring (live queue, open/close cafe & announcements)',
      ]}
    />
  );
}
