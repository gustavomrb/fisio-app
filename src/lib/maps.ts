export function getGoogleMapsUrl(address: string): string {
  const query = encodeURIComponent(address.trim());
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function getWazeUrl(address: string): string {
  const query = encodeURIComponent(address.trim());
  return `https://waze.com/ul?q=${query}&navigate=yes`;
}
