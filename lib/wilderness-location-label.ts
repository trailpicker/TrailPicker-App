/** Presentation only: never replace the saved location or coordinates. */
const canadianRegions = new Set([
  "british columbia", "alberta", "saskatchewan", "manitoba", "ontario",
  "quebec", "québec", "new brunswick", "nouveau-brunswick", "nova scotia",
  "nouvelle-écosse", "prince edward island", "île-du-prince-édouard",
  "newfoundland and labrador", "terre-neuve-et-labrador", "yukon", "nunavut",
  "northwest territories", "territoires du nord-ouest",
]);
const administrative = /^(?:area|electoral area|administrative area|regional district|municipal district|unorganized territory)\b|\b(?:regional district|electoral area|census division|administrative district|municipal district|regional municipality|county|borough|prefecture|arrondissement)\b/i;
const park = /\b(?:national|provincial|territorial|state|regional) park\b|\bparc (?:national|provincial)\b/i;
const postalCode = /^(?:[A-Z]\d[A-Z]\s?\d[A-Z]\d|\d[\d\s-]{3,9})$/i;

export function wildernessLocationLabel(location: string, destinationId?: string | null): string {
  if (destinationId || !location) return location;
  const parts = location.split(',').map(part => part.trim()).filter(Boolean);
  // Short, manually chosen names and normal catalog labels are already concise.
  if (parts.length < 3) return location;
  const country = parts.at(-1)!;
  const region = country.toLowerCase() === 'canada'
    ? parts.slice(1, -1).reverse().find(part => canadianRegions.has(part.toLowerCase()))
    : undefined;
  const hasAdministrativeTail = parts.slice(1).some(part => administrative.test(part));
  // Do not guess the structure of arbitrary user-authored comma-separated names.
  if (!region && !hasAdministrativeTail) return location;
  const name = administrative.test(parts[0]) || postalCode.test(parts[0])
    ? 'Pinned location' : parts[0];
  const parkName = parts.slice(1).find(part => park.test(part) && !administrative.test(part));
  const context = parkName ?? region ?? (!administrative.test(country) && !postalCode.test(country) ? country : undefined);
  return context && context.toLowerCase() !== name.toLowerCase()
    ? `${name}, ${context}` : name;
}
