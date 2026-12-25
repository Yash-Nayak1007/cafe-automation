export type ParsedQrTarget =
  | {
      valid: true;
      type: 'cafe' | 'stall' | 'foodcourt';
      id: number;
      tableNo: string;
      label: string;
    }
  | {
      valid: false;
      error: string;
    };

/**
 * Parse a QR URL or shorthand route such as:
 * - https://.../c/12/menu?table=T4
 * - https://.../s/5?table=counter
 * - https://.../fc/2?table=A1
 * - /c/12, c/12, s/5, fc/2
 */
export function parseCustomerQrTarget(rawText: string): ParsedQrTarget {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { valid: false, error: 'Empty QR code or link.' };
  }

  let pathname = '';
  let tableNo = '';

  try {
    let candidate = trimmed;
    if (candidate.startsWith('/')) {
      candidate = `https://bitebyte.local${candidate}`;
    } else if (/^(?:c|s|fc)\/\d+/i.test(candidate)) {
      candidate = `https://bitebyte.local/${candidate}`;
    } else if (!/^https?:\/\//i.test(candidate) && candidate.includes('/')) {
      candidate = `https://${candidate}`;
    }

    const parsed = new URL(candidate);
    pathname = parsed.pathname;
    tableNo =
      (
        parsed.searchParams.get('table') ||
        parsed.searchParams.get('table_no') ||
        ''
      ).trim();
  } catch {
    return {
      valid: false,
      error: 'Expected a Cafe (/c/:id), Stall (/s/:id), or Food Court (/fc/:id) QR link.',
    };
  }

  const cafeMatch = pathname.match(/^\/c\/(\d+)(?:\/menu)?\/?$/i);
  if (cafeMatch) {
    const id = Number(cafeMatch[1]);
    return {
      valid: true,
      type: 'cafe',
      id,
      tableNo,
      label: `Cafe #${id}`,
    };
  }

  const stallMatch = pathname.match(/^\/s\/(\d+)(?:\/menu)?\/?$/i);
  if (stallMatch) {
    const id = Number(stallMatch[1]);
    return {
      valid: true,
      type: 'stall',
      id,
      tableNo,
      label: `Stall #${id}`,
    };
  }

  const fcMatch = pathname.match(/^\/fc\/(\d+)(?:\/menu)?\/?$/i);
  if (fcMatch) {
    const id = Number(fcMatch[1]);
    return {
      valid: true,
      type: 'foodcourt',
      id,
      tableNo,
      label: `Food Court #${id}`,
    };
  }

  return {
    valid: false,
    error: 'Unrecognized QR route. Scan a Cafe (/c/:id), Stall (/s/:id), or Food Court (/fc/:id) code.',
  };
}
