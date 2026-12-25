import React from 'react';

import { MenuManagementView } from '@/components';

export default function OwnerMenuScreen() {
  return <MenuManagementView headerPortal="owner" apiPrefix="/owner" />;
}
