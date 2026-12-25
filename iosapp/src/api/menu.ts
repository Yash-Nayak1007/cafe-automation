import { apiRequest } from '@/api/client';
import type { StaffApiPrefix } from '@/api/orders';
import type {
  Addon,
  AddonGroup,
  AddonGroupPayload,
  AddonGroupsListResponse,
  AddonPayload,
  CategoriesListResponse,
  Category,
  CategoryPayload,
  ItemVariant,
  MenuItem,
  MenuItemPayload,
  MenuItemsListResponse,
  MessageResponse,
  VariantPayload,
} from '@/types/api';

export function createScopedMenuApi(prefix: StaffApiPrefix) {
  return {
    // Categories
    listCategories(params: {
      is_active?: boolean;
      limit?: number;
      offset?: number;
    } = {}): Promise<CategoriesListResponse> {
      return apiRequest<CategoriesListResponse>(`${prefix}/categories`, {
        query: params,
      });
    },

    createCategory(payload: CategoryPayload): Promise<{ category: Category }> {
      return apiRequest<{ category: Category }>(`${prefix}/categories`, {
        method: 'POST',
        body: payload,
      });
    },

    updateCategory(
      categoryId: number,
      payload: Partial<CategoryPayload>,
    ): Promise<{ category: Category }> {
      return apiRequest<{ category: Category }>(
        `${prefix}/categories/${categoryId}`,
        {
          method: 'PATCH',
          body: payload,
        },
      );
    },

    reorderCategories(
      categories: Array<{ category_id: number; display_order: number }>,
    ): Promise<{ categories: Category[] }> {
      return apiRequest<{ categories: Category[] }>(
        `${prefix}/categories/reorder`,
        {
          method: 'PATCH',
          body: { categories },
        },
      );
    },

    deleteCategory(categoryId: number): Promise<MessageResponse> {
      return apiRequest<MessageResponse>(`${prefix}/categories/${categoryId}`, {
        method: 'DELETE',
      });
    },

    // Menu Items
    listMenuItems(params: {
      category_id?: number;
      is_available?: boolean;
      is_veg?: boolean;
      search?: string;
      limit?: number;
      offset?: number;
    } = {}): Promise<MenuItemsListResponse> {
      return apiRequest<MenuItemsListResponse>(`${prefix}/menu-items`, {
        query: params,
      });
    },

    getMenuItem(itemId: number): Promise<{ menu_item: MenuItem }> {
      return apiRequest<{ menu_item: MenuItem }>(
        `${prefix}/menu-items/${itemId}`,
      );
    },

    createMenuItem(payload: MenuItemPayload): Promise<{ menu_item: MenuItem }> {
      return apiRequest<{ menu_item: MenuItem }>(`${prefix}/menu-items`, {
        method: 'POST',
        body: payload,
      });
    },

    updateMenuItem(
      itemId: number,
      payload: Partial<MenuItemPayload>,
    ): Promise<{ menu_item: MenuItem }> {
      return apiRequest<{ menu_item: MenuItem }>(
        `${prefix}/menu-items/${itemId}`,
        {
          method: 'PATCH',
          body: payload,
        },
      );
    },

    toggleMenuItemAvailability(
      itemId: number,
      isAvailable: boolean,
    ): Promise<{ menu_item: MenuItem }> {
      return apiRequest<{ menu_item: MenuItem }>(
        `${prefix}/menu-items/${itemId}/availability`,
        {
          method: 'PATCH',
          body: { is_available: isAvailable },
        },
      );
    },

    deleteMenuItem(itemId: number): Promise<MessageResponse> {
      return apiRequest<MessageResponse>(`${prefix}/menu-items/${itemId}`, {
        method: 'DELETE',
      });
    },

    // Variants
    listVariants(itemId: number): Promise<{ variants: ItemVariant[] }> {
      return apiRequest<{ variants: ItemVariant[] }>(
        `${prefix}/menu-items/${itemId}/variants`,
      );
    },

    addVariant(
      itemId: number,
      payload: VariantPayload,
    ): Promise<{ variant: ItemVariant }> {
      return apiRequest<{ variant: ItemVariant }>(
        `${prefix}/menu-items/${itemId}/variants`,
        {
          method: 'POST',
          body: payload,
        },
      );
    },

    updateVariant(
      itemId: number,
      variantId: number,
      payload: Partial<VariantPayload>,
    ): Promise<{ variant: ItemVariant }> {
      return apiRequest<{ variant: ItemVariant }>(
        `${prefix}/menu-items/${itemId}/variants/${variantId}`,
        {
          method: 'PATCH',
          body: payload,
        },
      );
    },

    deleteVariant(itemId: number, variantId: number): Promise<MessageResponse> {
      return apiRequest<MessageResponse>(
        `${prefix}/menu-items/${itemId}/variants/${variantId}`,
        { method: 'DELETE' },
      );
    },

    // Add-on Groups & Add-ons
    listAddonGroups(params: {
      limit?: number;
      offset?: number;
    } = {}): Promise<AddonGroupsListResponse> {
      return apiRequest<AddonGroupsListResponse>(`${prefix}/addon-groups`, {
        query: params,
      });
    },

    createAddonGroup(
      payload: AddonGroupPayload,
    ): Promise<{ addon_group: AddonGroup }> {
      return apiRequest<{ addon_group: AddonGroup }>(`${prefix}/addon-groups`, {
        method: 'POST',
        body: payload,
      });
    },

    updateAddonGroup(
      groupId: number,
      payload: Partial<AddonGroupPayload>,
    ): Promise<{ addon_group: AddonGroup }> {
      return apiRequest<{ addon_group: AddonGroup }>(
        `${prefix}/addon-groups/${groupId}`,
        {
          method: 'PATCH',
          body: payload,
        },
      );
    },

    deleteAddonGroup(groupId: number): Promise<MessageResponse> {
      return apiRequest<MessageResponse>(`${prefix}/addon-groups/${groupId}`, {
        method: 'DELETE',
      });
    },

    addAddonToGroup(
      groupId: number,
      payload: AddonPayload,
    ): Promise<{ addon: Addon }> {
      return apiRequest<{ addon: Addon }>(
        `${prefix}/addon-groups/${groupId}/addons`,
        {
          method: 'POST',
          body: payload,
        },
      );
    },

    updateAddon(
      addonId: number,
      payload: Partial<AddonPayload>,
    ): Promise<{ addon: Addon }> {
      return apiRequest<{ addon: Addon }>(`${prefix}/addons/${addonId}`, {
        method: 'PATCH',
        body: payload,
      });
    },

    toggleAddonAvailability(
      addonId: number,
      isAvailable: boolean,
    ): Promise<{ addon: Addon }> {
      return apiRequest<{ addon: Addon }>(
        `${prefix}/addons/${addonId}/availability`,
        {
          method: 'PATCH',
          body: { is_available: isAvailable },
        },
      );
    },

    deleteAddon(addonId: number): Promise<MessageResponse> {
      return apiRequest<MessageResponse>(`${prefix}/addons/${addonId}`, {
        method: 'DELETE',
      });
    },

    attachAddonGroupsToItem(
      itemId: number,
      addonGroupIds: number[],
    ): Promise<{ menu_item: MenuItem }> {
      return apiRequest<{ menu_item: MenuItem }>(
        `${prefix}/menu-items/${itemId}/addon-groups`,
        {
          method: 'PUT',
          body: { addon_group_ids: addonGroupIds },
        },
      );
    },
  };
}

export type ScopedMenuApi = ReturnType<typeof createScopedMenuApi>;
