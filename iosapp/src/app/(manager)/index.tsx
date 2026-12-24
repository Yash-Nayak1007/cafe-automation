import React from 'react';

import { RoleOverviewCard } from '@/components';

export default function ManagerHomeScreen() {
  return (
    <RoleOverviewCard
      portal="manager"
      upcomingFeatures={[
        'Live Shift Summary dashboard (open tickets, unpaid bills, stock alerts)',
        'Searchable Orders management with status & payment controls',
        'Full Menu add, edit, delete, variants & add-ons management',
      ]}
    />
  );
}
