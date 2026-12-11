export interface AddressParts {
  detailAddress: string;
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
      detailAddress: [parts[0], parts[1]].filter(Boolean).join(' '),
      ward: parts[2] ?? '',
      province: parts.slice(3).join(', '),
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
