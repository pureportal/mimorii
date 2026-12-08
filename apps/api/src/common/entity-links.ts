import { publicBaseUrl } from "./public-url.js";

export function entityLinks(type: string, id: string): { uri: string; webUrl: string } {
  return { uri: `mimorii://${type}/${id}`, webUrl: `${publicBaseUrl()}/open/${type}/${id}` };
}

export function isoTimestamp(value: string | Date): string {
  return new Date(value).toISOString();
}

export function isoTimestampOrNull(value: string | Date | null): string | null {
  return value === null ? null : isoTimestamp(value);
}
