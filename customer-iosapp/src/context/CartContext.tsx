import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { OrderStatus } from '@/types/api';

const CART_STORAGE_KEY = 'bitebyte_customer_cart_v1';
const PROFILE_STORAGE_KEY = 'bitebyte_customer_guest_v1';
const RECENT_ORDERS_KEY = 'bitebyte_customer_recent_orders_v1';

export type CartScopeType = 'cafe' | 'foodcourt';

export interface CartAddonSnapshot {
  addon_id: number;
  name: string;
  price: number;
}

export interface CartItem {
  key: string;
  cafeId: number;
  cafeName: string;
  itemId: number;
  itemName: string;
  variantId: number | null;
  variantLabel: string | null;
  unitPrice: number;
  addons: CartAddonSnapshot[];
  addonsTotal: number;
  quantity: number;
  notes: string | null;
  isVeg: boolean;
}

export interface CartScope {
  type: CartScopeType;
  id: number;
  name: string;
  routePrefix: 'c' | 's' | 'fc';
  currency: string;
}

export interface RecentOrderEntry {
  key: string;
  kind: 'cafe' | 'stall' | 'foodcourt';
  outletId: number;
  orderId: number;
  outletName: string;
  tokenLabel: string | null;
  pickupCode?: string | null;
  total: number;
  currency: string;
  status: OrderStatus;
  createdAt: string;
}

export interface GuestInfo {
  customerName: string;
  customerPhone: string;
}

interface PersistedCartPayload {
  scope: CartScope | null;
  items: CartItem[];
  tableNo: string;
  discountCode: string;
  stallDiscountCodes: Record<string, string>;
}

export interface CartContextValue {
  hydrated: boolean;
  scope: CartScope | null;
  items: CartItem[];
  itemCount: number;
  estimatedSubtotal: number;
  tableNo: string;
  discountCode: string;
  stallDiscountCodes: Record<string, string>;
  guestInfo: GuestInfo;
  recentOrders: RecentOrderEntry[];
  hasConflictWithScope: (targetScope: CartScope) => boolean;
  addItem: (
    targetScope: CartScope,
    item: Omit<CartItem, 'key'>,
    replaceOnConflict?: boolean,
  ) => boolean;
  updateQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  setTableNo: (tableNo: string) => void;
  setDiscountCode: (code: string) => void;
  setStallDiscountCode: (cafeId: number, code: string) => void;
  saveGuestInfo: (info: GuestInfo) => void;
  recordRecentOrder: (entry: Omit<RecentOrderEntry, 'key'>) => void;
  removeRecentOrder: (key: string) => void;
}

export const CartContext = createContext<CartContextValue | undefined>(undefined);

function buildCartItemKey(item: Omit<CartItem, 'key'>): string {
  const addonPart = [...item.addons]
    .map((a) => a.addon_id)
    .sort((a, b) => a - b)
    .join(',');
  const notePart = (item.notes ?? '').trim().toLowerCase();
  return `${item.cafeId}:${item.itemId}:${item.variantId ?? 'base'}:${addonPart}:${notePart}`;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof window !== 'undefined'
          ? window.localStorage.getItem(key)
          : null
        : await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    const serialized = JSON.stringify(value);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(key, serialized);
      }
      return;
    }
    await AsyncStorage.setItem(key, serialized);
  } catch {
    // Ignore storage persistence errors
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [scope, setScope] = useState<CartScope | null>(null);
  const [items, setItems] = useState<CartItem[]>([]);
  const [tableNo, setTableNoState] = useState('');
  const [discountCode, setDiscountCodeState] = useState('');
  const [stallDiscountCodes, setStallDiscountCodes] = useState<
    Record<string, string>
  >({});
  const [guestInfo, setGuestInfo] = useState<GuestInfo>({
    customerName: '',
    customerPhone: '',
  });
  const [recentOrders, setRecentOrders] = useState<RecentOrderEntry[]>([]);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      const [savedCart, savedProfile, savedOrders] = await Promise.all([
        readJson<PersistedCartPayload | null>(CART_STORAGE_KEY, null),
        readJson<GuestInfo | null>(PROFILE_STORAGE_KEY, null),
        readJson<RecentOrderEntry[]>(RECENT_ORDERS_KEY, []),
      ]);
      if (!active) return;

      if (savedCart) {
        setScope(savedCart.scope ?? null);
        setItems(Array.isArray(savedCart.items) ? savedCart.items : []);
        setTableNoState(savedCart.tableNo ?? '');
        setDiscountCodeState(savedCart.discountCode ?? '');
        setStallDiscountCodes(savedCart.stallDiscountCodes ?? {});
      }
      if (savedProfile) {
        setGuestInfo({
          customerName: savedProfile.customerName ?? '',
          customerPhone: savedProfile.customerPhone ?? '',
        });
      }
      if (Array.isArray(savedOrders)) {
        setRecentOrders(savedOrders.slice(0, 30));
      }
      setHydrated(true);
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void writeJson(CART_STORAGE_KEY, {
      scope,
      items,
      tableNo,
      discountCode,
      stallDiscountCodes,
    } satisfies PersistedCartPayload);
  }, [discountCode, hydrated, items, scope, stallDiscountCodes, tableNo]);

  const hasConflictWithScope = useCallback(
    (targetScope: CartScope): boolean => {
      if (!scope || items.length === 0) return false;
      return scope.type !== targetScope.type || scope.id !== targetScope.id;
    },
    [items.length, scope],
  );

  const addItem = useCallback(
    (
      targetScope: CartScope,
      incoming: Omit<CartItem, 'key'>,
      replaceOnConflict = false,
    ): boolean => {
      const conflict =
        scope !== null &&
        items.length > 0 &&
        (scope.type !== targetScope.type || scope.id !== targetScope.id);

      if (conflict && !replaceOnConflict) {
        return false;
      }

      const key = buildCartItemKey(incoming);
      const baseList = conflict ? [] : items;
      const existing = baseList.find((entry) => entry.key === key);

      const nextItems = existing
        ? baseList.map((entry) =>
            entry.key === key
              ? { ...entry, quantity: Math.min(100, entry.quantity + incoming.quantity) }
              : entry,
          )
        : [...baseList, { ...incoming, key }];

      setScope(targetScope);
      setItems(nextItems);
      if (conflict) {
        setDiscountCodeState('');
        setStallDiscountCodes({});
      }
      return true;
    },
    [items, scope],
  );

  const updateQuantity = useCallback((key: string, quantity: number) => {
    setItems((prev) => {
      const next =
        quantity <= 0
          ? prev.filter((item) => item.key !== key)
          : prev.map((item) =>
              item.key === key
                ? { ...item, quantity: Math.min(100, quantity) }
                : item,
            );
      if (next.length === 0) {
        setScope(null);
        setDiscountCodeState('');
        setStallDiscountCodes({});
      }
      return next;
    });
  }, []);

  const removeItem = useCallback(
    (key: string) => {
      updateQuantity(key, 0);
    },
    [updateQuantity],
  );

  const clearCart = useCallback(() => {
    setScope(null);
    setItems([]);
    setDiscountCodeState('');
    setStallDiscountCodes({});
  }, []);

  const setTableNo = useCallback((next: string) => {
    setTableNoState(next);
  }, []);

  const setDiscountCode = useCallback((code: string) => {
    setDiscountCodeState(code.trim().toUpperCase());
  }, []);

  const setStallDiscountCode = useCallback((cafeId: number, code: string) => {
    setStallDiscountCodes((prev) => {
      const clean = code.trim().toUpperCase();
      const next = { ...prev };
      if (!clean) {
        delete next[String(cafeId)];
      } else {
        next[String(cafeId)] = clean;
      }
      return next;
    });
  }, []);

  const saveGuestInfo = useCallback((info: GuestInfo) => {
    const clean = {
      customerName: info.customerName.trim(),
      customerPhone: info.customerPhone.trim(),
    };
    setGuestInfo(clean);
    void writeJson(PROFILE_STORAGE_KEY, clean);
  }, []);

  const recordRecentOrder = useCallback(
    (entry: Omit<RecentOrderEntry, 'key'>) => {
      const key = `${entry.kind}:${entry.outletId}:${entry.orderId}`;
      setRecentOrders((prev) => {
        const filtered = prev.filter((item) => item.key !== key);
        const next = [{ ...entry, key }, ...filtered].slice(0, 30);
        void writeJson(RECENT_ORDERS_KEY, next);
        return next;
      });
    },
    [],
  );

  const removeRecentOrder = useCallback((key: string) => {
    setRecentOrders((prev) => {
      const next = prev.filter((item) => item.key !== key);
      void writeJson(RECENT_ORDERS_KEY, next);
      return next;
    });
  }, []);

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items],
  );

  const estimatedSubtotal = useMemo(
    () =>
      items.reduce(
        (sum, item) =>
          sum + (item.unitPrice + item.addonsTotal) * item.quantity,
        0,
      ),
    [items],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      hydrated,
      scope,
      items,
      itemCount,
      estimatedSubtotal,
      tableNo,
      discountCode,
      stallDiscountCodes,
      guestInfo,
      recentOrders,
      hasConflictWithScope,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      setTableNo,
      setDiscountCode,
      setStallDiscountCode,
      saveGuestInfo,
      recordRecentOrder,
      removeRecentOrder,
    }),
    [
      addItem,
      clearCart,
      discountCode,
      estimatedSubtotal,
      guestInfo,
      hasConflictWithScope,
      hydrated,
      itemCount,
      items,
      recentOrders,
      recordRecentOrder,
      removeItem,
      removeRecentOrder,
      saveGuestInfo,
      scope,
      setDiscountCode,
      setStallDiscountCode,
      setTableNo,
      stallDiscountCodes,
      tableNo,
      updateQuantity,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
