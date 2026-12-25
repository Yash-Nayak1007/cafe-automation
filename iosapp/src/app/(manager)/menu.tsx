import React from 'react';

import { MenuManagementView } from '@/components';

export default function ManagerMenuScreen() {
  return <MenuManagementView headerPortal="manager" apiPrefix="/manager" />;
}
