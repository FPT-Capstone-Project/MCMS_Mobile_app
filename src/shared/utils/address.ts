export interface AddressParts {
  detailAddress: string;
  wardId?: number;
  provinceId?: number;
  ward: string;
  province: string;
}

export function emptyAddressParts(): AddressParts {
  return { detailAddress: '', ward: '', province: '' };
}

export function parseAddress(address: string | null | undefined): AddressParts {
  const parts = (address ?? '').split(',').map((part) => part.trim());
  if (parts.length >= 4) {
    return {
      detailAddress: parts.slice(0, -2).filter(Boolean).join(', '),
      ward: parts[parts.length - 2],
      province: parts[parts.length - 1],
    };
  }

  const [detailAddress = '', ward = '', ...provinceParts] = parts;
  return {
    detailAddress,
    ward,
    province: provinceParts.join(', '),
  };
}

export function formatAddress(address: AddressParts): string {
  return [address.detailAddress, address.ward, address.province]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
}

export function isAddressComplete(address: AddressParts): boolean {
  return Boolean(address.detailAddress.trim() && address.ward.trim() && address.province.trim());
}

export interface DeliveryAddress {
  provinceId: number;
  wardId: number;
  addressLine: string;
}

export interface SavedDeliveryAddress extends DeliveryAddress {
  provinceName: string;
  wardName: string;
  fullAddress: string;
}

export function addressPartsFrom(details?: SavedDeliveryAddress | null, legacy?: string | null): AddressParts {
  return details ? { provinceId: details.provinceId, wardId: details.wardId, province: details.provinceName,
    ward: details.wardName, detailAddress: details.addressLine } : parseAddress(legacy);
}

export function deliveryAddressInput(parts: AddressParts): DeliveryAddress | undefined {
  if (!parts.provinceId || !parts.wardId || !parts.detailAddress.trim()) return undefined;
  return { provinceId: parts.provinceId, wardId: parts.wardId, addressLine: parts.detailAddress.trim() };
}
